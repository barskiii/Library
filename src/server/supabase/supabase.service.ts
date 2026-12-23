import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  INITIAL_ACTIVE_LOANS,
  INITIAL_BOOKS,
  INITIAL_HISTORY,
  INITIAL_PENDING_REQUESTS,
  INITIAL_STUDENTS,
} from '../../data/seedData';
import {
  ActiveLoan,
  AppRole,
  Book,
  HistoryRecord,
  PendingRequest,
  Student,
  UserApprovalStatus,
  WaitlistEntry,
} from '../../types/library';

export interface StoredAppUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: AppRole;
  studentId?: string;
  studentCode?: string;
  emailVerified: boolean;
  emailVerificationCodeHash?: string | null;
  emailVerificationExpiresAt?: string | null;
  emailVerificationAttempts?: number;
  passwordResetCodeHash?: string | null;
  passwordResetExpiresAt?: string | null;
  passwordResetAttempts?: number;
  status: UserApprovalStatus;
  createdAt: string;
}

export interface MemoryStore {
  students: Student[];
  appUsers: StoredAppUser[];
  books: Book[];
  pendingRequests: PendingRequest[];
  activeLoans: ActiveLoan[];
  waitlistHolds: WaitlistEntry[];
  historyRecords: HistoryRecord[];
}

@Injectable()
export class SupabaseService {
  private readonly client: SupabaseClient | null;
  private readonly keyMisconfiguration: string | null;
  private memoryStore: MemoryStore;

  constructor() {
    const supabaseUrl = process.env.SUPABASE_URL?.trim();
    const secretKey =
      process.env.SUPABASE_SECRET_KEY?.trim() ||
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (secretKey?.startsWith('sb_publishable_')) {
      this.keyMisconfiguration =
        'SUPABASE_SECRET_KEY is set to a Publishable key (sb_publishable_...). Please replace it with your Supabase Secret key (sb_secret_...).';
      console.warn(this.keyMisconfiguration);
      this.client = null;
    } else if (supabaseUrl && secretKey) {
      this.keyMisconfiguration = null;
      this.client = createClient(supabaseUrl, secretKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } else {
      this.keyMisconfiguration = null;
      this.client = null;
    }

    this.memoryStore = this.createSeedStore();
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  getMisconfigurationMessage(): string | null {
    return this.keyMisconfiguration;
  }

  getClient(): SupabaseClient {
    if (!this.client) {
      throw new Error('Supabase client is not configured.');
    }
    return this.client;
  }

  getMemoryStore(): MemoryStore {
    return this.memoryStore;
  }

  resetMemoryStore(): MemoryStore {
    const existingUsers = this.memoryStore.appUsers;
    this.memoryStore = this.createSeedStore();
    this.memoryStore.appUsers = existingUsers;
    return this.memoryStore;
  }

  private createSeedStore(): MemoryStore {
    return {
      students: INITIAL_STUDENTS.map((s) => ({ ...s })),
      appUsers: [],
      books: INITIAL_BOOKS.map((b) => ({ ...b })),
      pendingRequests: INITIAL_PENDING_REQUESTS.map((r) => ({ ...r })),
      activeLoans: INITIAL_ACTIVE_LOANS.map((l) => ({ ...l, renewCount: l.renewCount ?? 0 })),
      waitlistHolds: [],
      historyRecords: INITIAL_HISTORY.map((h) => ({ ...h })),
    };
  }
}
