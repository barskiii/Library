import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';
import { AppRole, AuthUser, UserApprovalStatus } from '../../types/library';
import { StoredAppUser, SupabaseService } from '../supabase/supabase.service';

interface AppUserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: AppRole;
  student_id: string | null;
  student_code: string | null;
  email_verified: boolean;
  email_verification_code_hash: string | null;
  email_verification_expires_at: string | null;
  email_verification_attempts: number;
  status: UserApprovalStatus;
  created_at: string;
}

interface TokenPayload {
  sub: string;
  role: AppRole;
  exp: number;
}

export interface RegisterDto {
  name?: string;
  email?: string;
  password?: string;
  role?: string;
  studentCode?: string;
}

export interface LoginDto {
  email?: string;
  password?: string;
}

export interface VerifyEmailDto {
  email?: string;
  code?: string;
}

export interface ResendVerificationDto {
  email?: string;
}

export interface ForgotPasswordDto {
  email?: string;
}

export interface ResetPasswordDto {
  email?: string;
  code?: string;
  newPassword?: string;
}

export interface UpdateUserRoleDto {
  role?: string;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const EMAIL_CODE_TTL_MS = 1000 * 60 * 15; // 15 minutes
const MAX_VERIFICATION_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 1000 * 30; // 30 seconds
const USER_SELECT_COLS =
  'id, name, email, password_hash, role, student_id, student_code, email_verified, email_verification_code_hash, email_verification_expires_at, email_verification_attempts, status, created_at';

function toPublicUser(user: StoredAppUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    studentId: user.studentId,
    studentCode: user.studentCode,
    emailVerified: user.emailVerified,
    status: user.status,
    createdAt: user.createdAt,
  };
}

function mapAppUserRow(row: AppUserRow): StoredAppUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    studentId: row.student_id ?? undefined,
    studentCode: row.student_code ?? undefined,
    emailVerified: Boolean(row.email_verified),
    emailVerificationCodeHash: row.email_verification_code_hash,
    emailVerificationExpiresAt: row.email_verification_expires_at,
    emailVerificationAttempts: row.email_verification_attempts ?? 0,
    status: row.status,
    createdAt: row.created_at,
  };
}

@Injectable()
export class AuthService {
  private readonly sessionSecret: string;
  private seedPromise: Promise<void> | null = null;
  private readonly resetFallbackMap = new Map<
    string,
    { hash: string; expiresAt: string; attempts: number }
  >();

  constructor(
    @Inject(SupabaseService) private readonly supabaseService: SupabaseService
  ) {
    this.sessionSecret =
      process.env.SESSION_SECRET?.trim() || randomBytes(32).toString('hex');
  }

  private hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    try {
      const expected = Buffer.from(keyHex, 'hex');
      const actual = scryptSync(password, salt, 64);
      if (expected.length !== actual.length) return false;
      return timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  private signToken(user: StoredAppUser): string {
    const payload: TokenPayload = {
      sub: user.id,
      role: user.role,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.sessionSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifySignedToken(token: string): TokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    try {
      const expectedSig = createHmac('sha256', this.sessionSecret)
        .update(encoded)
        .digest('base64url');
      const a = Buffer.from(sig, 'utf8');
      const b = Buffer.from(expectedSig, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return null;
      }
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as TokenPayload;
      if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number') {
        return null;
      }
      if (Date.now() > parsed.exp) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private hashVerificationCode(userId: string, email: string, code: string): string {
    return createHmac('sha256', this.sessionSecret)
      .update(`${userId}:${email.toLowerCase()}:${code}`)
      .digest('hex');
  }

  private verifyVerificationCode(
    userId: string,
    email: string,
    code: string,
    storedDigest: string
  ): boolean {
    try {
      const actual = Buffer.from(this.hashVerificationCode(userId, email, code), 'hex');
      const expected = Buffer.from(storedDigest, 'hex');
      if (actual.length !== expected.length) return false;
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  private async sendTransactionalEmail(params: {
    email: string;
    subject: string;
    text: string;
    previewLabel: string;
    previewCode?: string;
    allowNoResendInProd?: boolean;
  }): Promise<{ deliveryMode: 'email' | 'preview'; previewCode?: string }> {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const mailFrom =
      process.env.MAIL_FROM?.trim() || 'Athenaeum Library <onboarding@resend.dev>';

    if (resendKey) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: mailFrom,
          to: [params.email],
          subject: params.subject,
          text: params.text,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        console.error('Resend email delivery failed:', response.status, errBody);
        if (process.env.NODE_ENV === 'production' && !params.allowNoResendInProd) {
          throw new ServiceUnavailableException(
            'Unable to send email right now. Please try again shortly.'
          );
        }
        if (params.previewCode) {
          console.info(
            `[Preview Email Fallback] ${params.previewLabel} for ${params.email}: ${params.previewCode}`
          );
          return { deliveryMode: 'preview', previewCode: params.previewCode };
        }
        return { deliveryMode: 'preview' };
      }

      return { deliveryMode: 'email' };
    }

    if (process.env.NODE_ENV === 'production' && !params.allowNoResendInProd) {
      throw new ServiceUnavailableException(
        'Email service is not configured. Please add RESEND_API_KEY in server secrets.'
      );
    }

    if (params.previewCode) {
      console.info(
        `[Preview Email] ${params.previewLabel} for ${params.email}: ${params.previewCode}`
      );
      return { deliveryMode: 'preview', previewCode: params.previewCode };
    }

    console.info(`[Preview Email] ${params.previewLabel} queued for ${params.email}`);
    return { deliveryMode: 'preview' };
  }

  private async sendVerificationEmail(
    email: string,
    name: string,
    code: string
  ): Promise<{ deliveryMode: 'email' | 'preview'; previewCode?: string }> {
    return this.sendTransactionalEmail({
      email,
      subject: 'Verify your Athenaeum University Library email',
      text: [
        `Hello ${name},`,
        '',
        `Your Athenaeum University Library verification code is: ${code}`,
        '',
        'This code expires in 15 minutes. After verifying your email, a library administrator will review your registration.',
      ].join('\n'),
      previewLabel: 'Verification code',
      previewCode: code,
    });
  }

  async sendDueReminderEmail(params: {
    email: string;
    studentName: string;
    bookTitle: string;
    dueDate: string;
    overdueDays: number;
  }): Promise<'email' | 'preview'> {
    const isOverdue = params.overdueDays > 0;
    const res = await this.sendTransactionalEmail({
      email: params.email,
      subject: isOverdue
        ? `Overdue Library Notice: "${params.bookTitle}"`
        : `Library Due Date Reminder: "${params.bookTitle}"`,
      text: [
        `Hello ${params.studentName},`,
        '',
        isOverdue
          ? `Your borrowed book "${params.bookTitle}" was due on ${params.dueDate} (${params.overdueDays} day(s) overdue). Please return it to the circulation desk so your borrowing privileges remain active.`
          : `Reminder: Your borrowed book "${params.bookTitle}" is due on ${params.dueDate}. You can renew it once from My Rentals if no other student is waiting.`,
      ].join('\n'),
      previewLabel: isOverdue ? 'Overdue notice' : 'Due reminder',
      allowNoResendInProd: true,
    });
    return res.deliveryMode;
  }

  private buildSeedUsers(): StoredAppUser[] {
    const demoPassword = process.env.SEED_DEMO_PASSWORD?.trim() || 'Athenaeum2026!';
    const now = new Date().toISOString();
    return [
      {
        id: 'usr-stu-1',
        name: 'Maya Lin',
        email: 'maya.lin@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'student',
        studentId: 'stu-1',
        studentCode: 'STU-2026-4109',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'usr-stu-2',
        name: 'Jordan Alvarez',
        email: 'jordan.alvarez@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'student',
        studentId: 'stu-2',
        studentCode: 'STU-2026-3842',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'usr-stu-3',
        name: 'Priya Nair',
        email: 'priya.nair@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'student',
        studentId: 'stu-3',
        studentCode: 'STU-2026-5014',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'usr-lib-1',
        name: 'Elena Rostova',
        email: 'librarian@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'librarian',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'usr-adm-1',
        name: 'Arthur Pendelton',
        email: 'admin@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'admin',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'usr-pen-1',
        name: 'Noah Sterling',
        email: 'noah.sterling@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'student',
        studentCode: 'STU-2026-6120',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'pending',
        createdAt: now,
      },
      {
        id: 'usr-pen-2',
        name: 'Clara Vance',
        email: 'clara.vance@athenaeum.edu',
        passwordHash: this.hashPassword(demoPassword),
        role: 'librarian',
        emailVerified: true,
        emailVerificationAttempts: 0,
        status: 'pending',
        createdAt: now,
      },
    ];
  }

  async ensureSeeded(): Promise<void> {
    const misconfig = this.supabaseService.getMisconfigurationMessage();
    if (misconfig) {
      throw new InternalServerErrorException(misconfig);
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      if (store.appUsers.length === 0) {
        store.appUsers = this.buildSeedUsers();
      }
      return;
    }

    if (!this.seedPromise) {
      this.seedPromise = (async () => {
        const db = this.supabaseService.getClient();
        const { count, error: countErr } = await db
          .from('app_users')
          .select('id', { count: 'exact', head: true });

        if (countErr) {
          this.seedPromise = null;
          console.error('Supabase app_users check failed:', countErr);
          const errCode = (countErr as { code?: string }).code ?? '';
          const errMsg = (countErr as { message?: string }).message ?? '';
          const errHint = (countErr as { hint?: string }).hint ?? '';
          const combined = `${errCode} ${errMsg} ${errHint}`.toLowerCase();

          if (
            errCode === '42501' ||
            errCode === '42P01' ||
            errCode === 'PGRST205' ||
            combined.includes('does not exist') ||
            combined.includes('permission denied')
          ) {
            throw new InternalServerErrorException(
              'Please run the updated supabase/schema.sql in your Supabase SQL Editor to create app_users and grant table permissions.'
            );
          }

          if (
            errCode === 'PGRST301' ||
            combined.includes('invalid api key') ||
            combined.includes('jwt') ||
            combined.includes('unauthorized') ||
            combined.includes('invalid signature') ||
            combined.includes('forbidden')
          ) {
            throw new InternalServerErrorException(
              'Supabase rejected the API key. Verify SUPABASE_SECRET_KEY (sb_secret_... or service_role key) matches this SUPABASE_URL project.'
            );
          }

          if (
            combined.includes('fetch failed') ||
            combined.includes('enotfound') ||
            combined.includes('econnrefused') ||
            combined.includes('etimedout') ||
            combined.includes('timeout') ||
            combined.includes('network')
          ) {
            throw new ServiceUnavailableException(
              'Unable to reach your Supabase database. Check that your Supabase project is active (not paused) and that SUPABASE_URL is correct.'
            );
          }

          const detail = errCode ? ` (code: ${errCode})` : '';
          throw new InternalServerErrorException(
            `Failed to initialize user directory.${detail}`
          );
        }

        const seedUsers = this.buildSeedUsers();
        if ((count ?? 0) === 0) {
          const seedRows = seedUsers.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            password_hash: u.passwordHash,
            role: u.role,
            student_id: u.studentId ?? null,
            student_code: u.studentCode ?? null,
            email_verified: u.emailVerified,
            email_verification_attempts: 0,
            status: u.status,
          }));

          const { error: insertErr } = await db
            .from('app_users')
            .upsert(seedRows, { onConflict: 'id', ignoreDuplicates: true });

          if (insertErr) {
            this.seedPromise = null;
            console.error('Supabase app_users seed failed:', insertErr);
            if (
              insertErr.code === '42501' ||
              insertErr.code === '42P01' ||
              insertErr.code === 'PGRST205' ||
              insertErr.code === '23503'
            ) {
              throw new InternalServerErrorException(
                'Database setup incomplete. Please run the full supabase/schema.sql (including grants and seed rows) in your Supabase SQL Editor.'
              );
            }
            throw new InternalServerErrorException('Failed to seed initial accounts.');
          }
        } else {
          const { error: backfillErr } = await db
            .from('app_users')
            .update({ email_verified: true })
            .in(
              'id',
              seedUsers.map((u) => u.id)
            )
            .eq('email_verified', false);

          if (backfillErr) {
            this.seedPromise = null;
            console.error('Supabase seeded user verification backfill failed:', backfillErr);
          }
        }
      })();
    }

    await this.seedPromise;
  }

  private async findByEmail(email: string): Promise<StoredAppUser | null> {
    await this.ensureSeeded();
    const normalized = email.trim().toLowerCase();

    if (!this.supabaseService.isConfigured) {
      const found = this.supabaseService
        .getMemoryStore()
        .appUsers.find((u) => u.email.toLowerCase() === normalized);
      return found ?? null;
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .select(USER_SELECT_COLS)
      .eq('email', normalized)
      .maybeSingle();

    if (error) {
      console.error('Supabase user lookup failed:', error);
      throw new InternalServerErrorException('Failed to look up user account.');
    }

    return data ? mapAppUserRow(data as AppUserRow) : null;
  }

  async findById(id: string): Promise<StoredAppUser | null> {
    await this.ensureSeeded();

    if (!this.supabaseService.isConfigured) {
      const found = this.supabaseService
        .getMemoryStore()
        .appUsers.find((u) => u.id === id);
      return found ?? null;
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .select(USER_SELECT_COLS)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('Supabase user ID lookup failed:', error);
      throw new InternalServerErrorException('Failed to verify session user.');
    }

    return data ? mapAppUserRow(data as AppUserRow) : null;
  }

  async login(dto: LoginDto): Promise<{ token: string; user: AuthUser }> {
    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    const password = typeof dto.password === 'string' ? dto.password : '';

    if (!email || !password) {
      throw new BadRequestException('Email and password are required.');
    }

    const user = await this.findByEmail(email);
    if (!user || !this.verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException(
        'Please verify your email address before signing in.'
      );
    }

    if (user.status === 'pending') {
      throw new ForbiddenException(
        'Your registration is pending administrator approval.'
      );
    }

    if (user.status === 'rejected') {
      throw new ForbiddenException(
        'Your registration request was declined by an administrator.'
      );
    }

    if (user.status === 'suspended') {
      throw new ForbiddenException(
        'Your account has been suspended by an administrator.'
      );
    }

    const token = this.signToken(user);
    return { token, user: toPublicUser(user) };
  }

  async register(dto: RegisterDto): Promise<{
    message: string;
    requiresEmailVerification: boolean;
    email: string;
    deliveryMode: 'email' | 'preview';
    previewCode?: string;
    user: AuthUser;
  }> {
    await this.ensureSeeded();

    const name = typeof dto.name === 'string' ? dto.name.trim() : '';
    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    const password = typeof dto.password === 'string' ? dto.password : '';
    const requestedRole = dto.role === 'librarian' ? 'librarian' : 'student';
    const rawStudentCode =
      typeof dto.studentCode === 'string' ? dto.studentCode.trim().toUpperCase() : '';

    if (name.length < 2 || name.length > 100) {
      throw new BadRequestException('Full name must be between 2 and 100 characters.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
      throw new BadRequestException('Please enter a valid university email address.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be between 8 and 128 characters.');
    }

    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException('An account with this email already exists.');
    }

    const studentCode =
      requestedRole === 'student'
        ? rawStudentCode || `STU-2026-${Math.floor(1000 + Math.random() * 9000)}`
        : undefined;

    const userId = `usr-${Date.now()}`;
    const code = String(randomInt(100000, 1000000));
    const codeHash = this.hashVerificationCode(userId, email, code);
    const expiresAt = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();

    const newUser: StoredAppUser = {
      id: userId,
      name,
      email,
      passwordHash: this.hashPassword(password),
      role: requestedRole,
      studentCode,
      emailVerified: false,
      emailVerificationCodeHash: codeHash,
      emailVerificationExpiresAt: expiresAt,
      emailVerificationAttempts: 0,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    if (!this.supabaseService.isConfigured) {
      try {
        const delivery = await this.sendVerificationEmail(email, name, code);
        this.supabaseService.getMemoryStore().appUsers.unshift(newUser);
        return {
          message:
            delivery.deliveryMode === 'email'
              ? `Verification code sent to ${email}. Enter the 6-digit code to confirm your email.`
              : `Enter the 6-digit verification code below to confirm ${email}.`,
          requiresEmailVerification: true,
          email: newUser.email,
          deliveryMode: delivery.deliveryMode,
          ...(delivery.previewCode ? { previewCode: delivery.previewCode } : {}),
          user: toPublicUser(newUser),
        };
      } catch (err) {
        throw err;
      }
    }

    const db = this.supabaseService.getClient();
    const { data, error } = await db
      .from('app_users')
      .insert({
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        password_hash: newUser.passwordHash,
        role: newUser.role,
        student_id: null,
        student_code: newUser.studentCode ?? null,
        email_verified: false,
        email_verification_code_hash: codeHash,
        email_verification_expires_at: expiresAt,
        email_verification_attempts: 0,
        status: 'pending',
      })
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase user registration failed:', error);
      if (error.code === '23505') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw new InternalServerErrorException('Failed to submit registration.');
    }

    let delivery: { deliveryMode: 'email' | 'preview'; previewCode?: string };
    try {
      delivery = await this.sendVerificationEmail(email, name, code);
    } catch (err) {
      await db.from('app_users').delete().eq('id', newUser.id);
      throw err;
    }

    return {
      message:
        delivery.deliveryMode === 'email'
          ? `Verification code sent to ${email}. Enter the 6-digit code to confirm your email.`
          : `Enter the 6-digit verification code below to confirm ${email}.`,
      requiresEmailVerification: true,
      email: newUser.email,
      deliveryMode: delivery.deliveryMode,
      ...(delivery.previewCode ? { previewCode: delivery.previewCode } : {}),
      user: toPublicUser(mapAppUserRow(data as AppUserRow)),
    };
  }

  async verifyEmail(
    dto: VerifyEmailDto
  ): Promise<{ message: string; alreadyVerified?: boolean; user?: AuthUser }> {
    await this.ensureSeeded();

    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    const code = typeof dto.code === 'string' ? dto.code.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid university email address.');
    }
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Verification code must be a 6-digit number.');
    }

    const user = await this.findByEmail(email);
    if (!user) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    if (user.emailVerified) {
      return {
        message:
          'Your email is already verified. An administrator will review your account shortly.',
        alreadyVerified: true,
        user: toPublicUser(user),
      };
    }

    const attempts = user.emailVerificationAttempts ?? 0;
    if (attempts >= MAX_VERIFICATION_ATTEMPTS) {
      throw new BadRequestException(
        'Too many invalid attempts. Please request a new verification code.'
      );
    }

    if (
      !user.emailVerificationCodeHash ||
      !user.emailVerificationExpiresAt ||
      Date.now() > Date.parse(user.emailVerificationExpiresAt)
    ) {
      throw new BadRequestException(
        'Verification code has expired. Please request a new verification code.'
      );
    }

    const matches = this.verifyVerificationCode(
      user.id,
      user.email,
      code,
      user.emailVerificationCodeHash
    );

    if (!matches) {
      const nextAttempts = attempts + 1;
      if (!this.supabaseService.isConfigured) {
        const store = this.supabaseService.getMemoryStore();
        store.appUsers = store.appUsers.map((u) =>
          u.id === user.id ? { ...u, emailVerificationAttempts: nextAttempts } : u
        );
      } else {
        await this.supabaseService
          .getClient()
          .from('app_users')
          .update({ email_verification_attempts: nextAttempts })
          .eq('id', user.id);
      }
      throw new BadRequestException('Invalid verification code.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === user.id
          ? {
              ...u,
              emailVerified: true,
              emailVerificationCodeHash: null,
              emailVerificationExpiresAt: null,
              emailVerificationAttempts: 0,
            }
          : u
      );
      const updated = store.appUsers.find((u) => u.id === user.id)!;
      return {
        message:
          'Email verified successfully. Your registration is now awaiting administrator approval.',
        user: toPublicUser(updated),
      };
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .update({
        email_verified: true,
        email_verification_code_hash: null,
        email_verification_expires_at: null,
        email_verification_attempts: 0,
      })
      .eq('id', user.id)
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase verify email failed:', error);
      throw new InternalServerErrorException('Failed to confirm email verification.');
    }

    return {
      message:
        'Email verified successfully. Your registration is now awaiting administrator approval.',
      user: toPublicUser(mapAppUserRow(data as AppUserRow)),
    };
  }

  async resendVerification(dto: ResendVerificationDto): Promise<{
    message: string;
    deliveryMode: 'email' | 'preview';
    previewCode?: string;
  }> {
    await this.ensureSeeded();

    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid university email address.');
    }

    const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
    const user = await this.findByEmail(email);

    if (!user || user.emailVerified) {
      return {
        message:
          'If an unverified registration exists for this email, a new verification code has been issued.',
        deliveryMode: hasResend ? 'email' : 'preview',
      };
    }

    if (user.emailVerificationExpiresAt) {
      const issuedAt = Date.parse(user.emailVerificationExpiresAt) - EMAIL_CODE_TTL_MS;
      if (!Number.isNaN(issuedAt) && Date.now() - issuedAt < RESEND_COOLDOWN_MS) {
        throw new BadRequestException(
          'Please wait 30 seconds before requesting another verification code.'
        );
      }
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = this.hashVerificationCode(user.id, user.email, code);
    const expiresAt = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === user.id
          ? {
              ...u,
              emailVerificationCodeHash: codeHash,
              emailVerificationExpiresAt: expiresAt,
              emailVerificationAttempts: 0,
            }
          : u
      );
    } else {
      const { error } = await this.supabaseService
        .getClient()
        .from('app_users')
        .update({
          email_verification_code_hash: codeHash,
          email_verification_expires_at: expiresAt,
          email_verification_attempts: 0,
        })
        .eq('id', user.id);

      if (error) {
        console.error('Supabase resend verification update failed:', error);
        throw new InternalServerErrorException('Failed to issue a new verification code.');
      }
    }

    const delivery = await this.sendVerificationEmail(user.email, user.name, code);
    return {
      message:
        delivery.deliveryMode === 'email'
          ? `A new verification code was sent to ${user.email}.`
          : `A new 6-digit verification code was generated for ${user.email}.`,
      deliveryMode: delivery.deliveryMode,
      ...(delivery.previewCode ? { previewCode: delivery.previewCode } : {}),
    };
  }

  async authenticateBearer(authHeader?: string): Promise<AuthUser> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication required.');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = this.verifySignedToken(token);
    if (!payload) {
      throw new UnauthorizedException('Session expired or invalid. Please sign in again.');
    }

    const user = await this.findById(payload.sub);
    if (!user || !user.emailVerified || user.status !== 'approved') {
      throw new UnauthorizedException('Account is not active.');
    }
    return toPublicUser(user);
  }

  async listAllUsers(): Promise<AuthUser[]> {
    await this.ensureSeeded();

    if (!this.supabaseService.isConfigured) {
      return this.supabaseService.getMemoryStore().appUsers.map(toPublicUser);
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .select(USER_SELECT_COLS)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Supabase list users failed:', error);
      throw new InternalServerErrorException('Failed to load user registrations.');
    }

    return (data as AppUserRow[]).map((row) => toPublicUser(mapAppUserRow(row)));
  }

  async approveUser(userId: string): Promise<{ message: string; user: AuthUser }> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User registration not found.');
    }

    if (!user.emailVerified) {
      throw new BadRequestException(
        'Cannot approve registration until the applicant verifies their email address.'
      );
    }

    let linkedStudentId = user.studentId;
    const studentCode =
      user.role === 'student'
        ? user.studentCode || `STU-2026-${Math.floor(1000 + Math.random() * 9000)}`
        : user.studentCode;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      if (user.role === 'student' && !linkedStudentId) {
        linkedStudentId = `stu-${Date.now()}`;
        store.students.push({
          id: linkedStudentId,
          name: user.name,
          studentCode: studentCode!,
        });
      }
      store.appUsers = store.appUsers.map((u) =>
        u.id === userId
          ? {
              ...u,
              status: 'approved',
              studentId: linkedStudentId,
              studentCode,
            }
          : u
      );
      const updated = store.appUsers.find((u) => u.id === userId)!;
      return {
        message: `Approved ${updated.name} (${updated.role}).`,
        user: toPublicUser(updated),
      };
    }

    const db = this.supabaseService.getClient();

    if (user.role === 'student' && !linkedStudentId) {
      const { data: existingStu } = await db
        .from('students')
        .select('id')
        .eq('student_code', studentCode!)
        .maybeSingle();

      if (existingStu) {
        linkedStudentId = (existingStu as { id: string }).id;
      } else {
        linkedStudentId = `stu-${Date.now()}`;
        const { error: stuErr } = await db.from('students').insert({
          id: linkedStudentId,
          name: user.name,
          student_code: studentCode!,
        });
        if (stuErr) {
          console.error('Supabase create student on approval failed:', stuErr);
          throw new InternalServerErrorException('Failed to create linked student record.');
        }
      }
    }

    const { data, error } = await db
      .from('app_users')
      .update({
        status: 'approved',
        student_id: linkedStudentId ?? null,
        student_code: studentCode ?? null,
      })
      .eq('id', userId)
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase approve user failed:', error);
      throw new InternalServerErrorException('Failed to approve registration.');
    }

    const updated = toPublicUser(mapAppUserRow(data as AppUserRow));
    return {
      message: `Approved ${updated.name} (${updated.role}).`,
      user: updated,
    };
  }

  async rejectUser(userId: string): Promise<{ message: string; user: AuthUser }> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User registration not found.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === userId ? { ...u, status: 'rejected' } : u
      );
      const updated = store.appUsers.find((u) => u.id === userId)!;
      return {
        message: `Declined registration for ${updated.name}.`,
        user: toPublicUser(updated),
      };
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .update({ status: 'rejected' })
      .eq('id', userId)
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase reject user failed:', error);
      throw new InternalServerErrorException('Failed to decline registration.');
    }

    const updated = toPublicUser(mapAppUserRow(data as AppUserRow));
    return {
      message: `Declined registration for ${updated.name}.`,
      user: updated,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{
    message: string;
    deliveryMode: 'email' | 'preview';
    previewCode?: string;
  }> {
    await this.ensureSeeded();
    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid university email address.');
    }

    const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
    const user = await this.findByEmail(email);

    if (!user || user.status === 'rejected' || user.status === 'suspended') {
      return {
        message:
          'If an eligible account exists for this email, a password reset code has been sent.',
        deliveryMode: hasResend ? 'email' : 'preview',
      };
    }

    let existingExpiresAt = user.passwordResetExpiresAt ?? null;
    if (this.supabaseService.isConfigured) {
      const { data: resetRow, error: resetReadErr } = await this.supabaseService
        .getClient()
        .from('app_users')
        .select('password_reset_expires_at')
        .eq('id', user.id)
        .maybeSingle();
      if (!resetReadErr && resetRow) {
        existingExpiresAt =
          (resetRow as { password_reset_expires_at: string | null })
            .password_reset_expires_at ?? null;
      } else if (
        resetReadErr &&
        (resetReadErr.code === '42703' || resetReadErr.code === 'PGRST204')
      ) {
        existingExpiresAt = this.resetFallbackMap.get(user.id)?.expiresAt ?? null;
      }
    }

    if (existingExpiresAt) {
      const issuedAt = Date.parse(existingExpiresAt) - EMAIL_CODE_TTL_MS;
      if (!Number.isNaN(issuedAt) && Date.now() - issuedAt < RESEND_COOLDOWN_MS) {
        throw new BadRequestException(
          'Please wait 30 seconds before requesting another password reset code.'
        );
      }
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = this.hashVerificationCode(user.id, user.email, `reset:${code}`);
    const expiresAt = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === user.id
          ? {
              ...u,
              passwordResetCodeHash: codeHash,
              passwordResetExpiresAt: expiresAt,
              passwordResetAttempts: 0,
            }
          : u
      );
    } else {
      const { error } = await this.supabaseService
        .getClient()
        .from('app_users')
        .update({
          password_reset_code_hash: codeHash,
          password_reset_expires_at: expiresAt,
          password_reset_attempts: 0,
        })
        .eq('id', user.id);

      if (error) {
        if (error.code === '42703' || error.code === 'PGRST204') {
          this.resetFallbackMap.set(user.id, { hash: codeHash, expiresAt, attempts: 0 });
        } else {
          console.error('Supabase forgot password update failed:', error);
          throw new InternalServerErrorException('Failed to initiate password reset.');
        }
      }
    }

    const delivery = await this.sendTransactionalEmail({
      email: user.email,
      subject: 'Reset your Athenaeum University Library password',
      text: [
        `Hello ${user.name},`,
        '',
        `Your password reset code is: ${code}`,
        '',
        'This code expires in 15 minutes. If you did not request a password reset, you can ignore this message.',
      ].join('\n'),
      previewLabel: 'Password reset code',
      previewCode: code,
    });

    return {
      message:
        delivery.deliveryMode === 'email'
          ? `Password reset code sent to ${user.email}.`
          : `Enter the 6-digit password reset code below for ${user.email}.`,
      deliveryMode: delivery.deliveryMode,
      ...(delivery.previewCode ? { previewCode: delivery.previewCode } : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    await this.ensureSeeded();
    const email = typeof dto.email === 'string' ? dto.email.trim().toLowerCase() : '';
    const code = typeof dto.code === 'string' ? dto.code.trim() : '';
    const newPassword = typeof dto.newPassword === 'string' ? dto.newPassword : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid university email address.');
    }
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Reset code must be a 6-digit number.');
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new BadRequestException('New password must be between 8 and 128 characters.');
    }

    const user = await this.findByEmail(email);
    if (!user) {
      throw new BadRequestException('Invalid or expired password reset code.');
    }

    let storedHash: string | null = user.passwordResetCodeHash ?? null;
    let expiresAt: string | null = user.passwordResetExpiresAt ?? null;
    let attempts = user.passwordResetAttempts ?? 0;
    let usingFallback = false;

    if (this.supabaseService.isConfigured) {
      const { data: resetRow, error: resetReadErr } = await this.supabaseService
        .getClient()
        .from('app_users')
        .select('password_reset_code_hash, password_reset_expires_at, password_reset_attempts')
        .eq('id', user.id)
        .maybeSingle();

      if (resetReadErr && (resetReadErr.code === '42703' || resetReadErr.code === 'PGRST204')) {
        usingFallback = true;
        const fb = this.resetFallbackMap.get(user.id);
        storedHash = fb?.hash ?? null;
        expiresAt = fb?.expiresAt ?? null;
        attempts = fb?.attempts ?? 0;
      } else if (resetReadErr) {
        console.error('Supabase reset lookup failed:', resetReadErr);
        throw new InternalServerErrorException('Failed to verify password reset code.');
      } else if (resetRow) {
        const typed = resetRow as {
          password_reset_code_hash: string | null;
          password_reset_expires_at: string | null;
          password_reset_attempts: number | null;
        };
        storedHash = typed.password_reset_code_hash;
        expiresAt = typed.password_reset_expires_at;
        attempts = typed.password_reset_attempts ?? 0;
      }
    }

    if (attempts >= MAX_VERIFICATION_ATTEMPTS) {
      throw new BadRequestException(
        'Too many invalid attempts. Please request a new password reset code.'
      );
    }

    if (!storedHash || !expiresAt || Date.now() > Date.parse(expiresAt)) {
      throw new BadRequestException(
        'Password reset code has expired. Please request a new code.'
      );
    }

    const matches = this.verifyVerificationCode(
      user.id,
      user.email,
      `reset:${code}`,
      storedHash
    );

    if (!matches) {
      const nextAttempts = attempts + 1;
      if (!this.supabaseService.isConfigured) {
        const store = this.supabaseService.getMemoryStore();
        store.appUsers = store.appUsers.map((u) =>
          u.id === user.id ? { ...u, passwordResetAttempts: nextAttempts } : u
        );
      } else if (usingFallback) {
        const fb = this.resetFallbackMap.get(user.id);
        if (fb) this.resetFallbackMap.set(user.id, { ...fb, attempts: nextAttempts });
      } else {
        await this.supabaseService
          .getClient()
          .from('app_users')
          .update({ password_reset_attempts: nextAttempts })
          .eq('id', user.id);
      }
      throw new BadRequestException('Invalid password reset code.');
    }

    const newHash = this.hashPassword(newPassword);

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === user.id
          ? {
              ...u,
              passwordHash: newHash,
              passwordResetCodeHash: null,
              passwordResetExpiresAt: null,
              passwordResetAttempts: 0,
            }
          : u
      );
      return { message: 'Password updated successfully. You can now sign in.' };
    }

    const updatePayload: Record<string, unknown> = { password_hash: newHash };
    if (!usingFallback) {
      updatePayload.password_reset_code_hash = null;
      updatePayload.password_reset_expires_at = null;
      updatePayload.password_reset_attempts = 0;
    } else {
      this.resetFallbackMap.delete(user.id);
    }

    const { error: updateErr } = await this.supabaseService
      .getClient()
      .from('app_users')
      .update(updatePayload)
      .eq('id', user.id);

    if (updateErr) {
      console.error('Supabase password reset update failed:', updateErr);
      throw new InternalServerErrorException('Failed to update password.');
    }

    return { message: 'Password updated successfully. You can now sign in.' };
  }

  async suspendUser(
    userId: string,
    actorUserId: string
  ): Promise<{ message: string; user: AuthUser }> {
    if (userId === actorUserId) {
      throw new BadRequestException('You cannot suspend your own administrator account.');
    }
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.appUsers = store.appUsers.map((u) =>
        u.id === userId ? { ...u, status: 'suspended' } : u
      );
      const updated = store.appUsers.find((u) => u.id === userId)!;
      return {
        message: `Suspended account for ${updated.name}.`,
        user: toPublicUser(updated),
      };
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('app_users')
      .update({ status: 'suspended' })
      .eq('id', userId)
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase suspend user failed:', error);
      throw new InternalServerErrorException('Failed to suspend user account.');
    }

    const updated = toPublicUser(mapAppUserRow(data as AppUserRow));
    return {
      message: `Suspended account for ${updated.name}.`,
      user: updated,
    };
  }

  async reactivateUser(userId: string): Promise<{ message: string; user: AuthUser }> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User account not found.');
    }
    if (!user.emailVerified) {
      throw new BadRequestException('User must verify their email before activation.');
    }
    return this.approveUser(userId);
  }

  async updateUserRole(
    userId: string,
    roleInput: string,
    actorUserId: string
  ): Promise<{ message: string; user: AuthUser }> {
    if (userId === actorUserId) {
      throw new BadRequestException('You cannot change your own role while signed in.');
    }
    if (roleInput !== 'student' && roleInput !== 'librarian' && roleInput !== 'admin') {
      throw new BadRequestException('Invalid role specified.');
    }
    const nextRole = roleInput as AppRole;

    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User account not found.');
    }

    let linkedStudentId = user.studentId;
    let studentCode = user.studentCode;
    if (nextRole === 'student' && !studentCode) {
      studentCode = `STU-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      if (nextRole === 'student' && !linkedStudentId) {
        linkedStudentId = `stu-${Date.now()}`;
        store.students.push({
          id: linkedStudentId,
          name: user.name,
          studentCode: studentCode!,
        });
      }
      store.appUsers = store.appUsers.map((u) =>
        u.id === userId
          ? { ...u, role: nextRole, studentId: linkedStudentId, studentCode }
          : u
      );
      const updated = store.appUsers.find((u) => u.id === userId)!;
      return {
        message: `Updated ${updated.name} to ${nextRole}.`,
        user: toPublicUser(updated),
      };
    }

    const db = this.supabaseService.getClient();
    if (nextRole === 'student' && !linkedStudentId && studentCode) {
      const { data: existingStu } = await db
        .from('students')
        .select('id')
        .eq('student_code', studentCode)
        .maybeSingle();

      if (existingStu) {
        linkedStudentId = (existingStu as { id: string }).id;
      } else {
        linkedStudentId = `stu-${Date.now()}`;
        await db.from('students').insert({
          id: linkedStudentId,
          name: user.name,
          student_code: studentCode,
        });
      }
    }

    const { data, error } = await db
      .from('app_users')
      .update({
        role: nextRole,
        student_id: linkedStudentId ?? null,
        student_code: studentCode ?? null,
      })
      .eq('id', userId)
      .select(USER_SELECT_COLS)
      .single();

    if (error) {
      console.error('Supabase role update failed:', error);
      throw new InternalServerErrorException('Failed to update user role.');
    }

    const updated = toPublicUser(mapAppUserRow(data as AppUserRow));
    return {
      message: `Updated ${updated.name} to ${nextRole}.`,
      user: updated,
    };
  }
}
