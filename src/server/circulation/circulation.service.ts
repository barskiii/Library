import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  INITIAL_ACTIVE_LOANS,
  INITIAL_BOOKS,
  INITIAL_HISTORY,
  INITIAL_PENDING_REQUESTS,
  INITIAL_STUDENTS,
  MAX_CONCURRENT_LOANS,
  MAX_LOAN_RENEWALS,
} from '../../data/seedData';
import {
  ActiveLoan,
  AuthUser,
  Book,
  BookStatus,
  HistoryRecord,
  HistoryStatus,
  PaginatedResponse,
  PendingRequest,
  Student,
  WaitlistEntry,
} from '../../types/library';
import { AuthService } from '../auth/auth.service';
import { mapBookRow } from '../books/books.service';
import { SupabaseService } from '../supabase/supabase.service';

export interface PortalStateResponse {
  students: Student[];
  books: Book[];
  pendingRequests: PendingRequest[];
  activeLoans: ActiveLoan[];
  waitlist: WaitlistEntry[];
  historyRecords: HistoryRecord[];
}

export interface HistoryQueryDto {
  search?: string;
  status?: string;
  page?: string;
  limit?: string;
}

interface StudentRow {
  id: string;
  name: string;
  student_code: string;
}

interface PendingRequestRow {
  id: string;
  student_id: string;
  student_name: string;
  student_code: string;
  book_id: string;
  book_title: string;
  isbn: string;
  request_date: string;
}

interface ActiveLoanRow {
  id: string;
  student_id: string;
  student_name: string;
  student_code: string;
  book_id: string;
  book_title: string;
  author: string;
  isbn: string;
  borrowed_date: string;
  due_date: string;
  overdue_days: number;
  renew_count?: number | null;
  cover: string | null;
}

interface WaitlistRow {
  id: string;
  student_id: string;
  student_name: string;
  student_code: string;
  book_id: string;
  book_title: string;
  isbn: string;
  created_at: string;
}

interface HistoryRow {
  id: string;
  student_id: string;
  student_name: string;
  student_code: string;
  book_id: string;
  book_title: string;
  isbn: string;
  borrowed_date: string;
  return_date: string;
  status: HistoryStatus;
}

const LOAN_TERM_DAYS = 14;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

function deriveBookStatus(available: number): BookStatus {
  if (available <= 0) return 'Checked Out';
  if (available === 1) return 'Low Stock';
  return 'Available';
}

function formatLibraryDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

function formatShortDueDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
  });
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

function parseLibraryDate(dateStr: string): Date {
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function computeOverdueDays(dueDateStr: string, fallback = 0): number {
  const due = new Date(dueDateStr);
  if (Number.isNaN(due.getTime())) return fallback;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  return Math.max(0, Math.floor((todayUtc - dueUtc) / MS_PER_DAY));
}

function daysUntilDue(dueDateStr: string): number {
  const due = new Date(dueDateStr);
  if (Number.isNaN(due.getTime())) return 999;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  return Math.floor((dueUtc - todayUtc) / MS_PER_DAY);
}

function isMissingColumnOrRelation(err: { code?: string } | null | undefined): boolean {
  return Boolean(
    err &&
      (err.code === '42703' ||
        err.code === 'PGRST204' ||
        err.code === '42P01' ||
        err.code === 'PGRST205' ||
        err.code === '42883' ||
        err.code === 'PGRST202')
  );
}

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class CirculationService {
  private readonly renewCountFallback = new Map<string, number>();

  constructor(
    @Inject(SupabaseService) private readonly supabaseService: SupabaseService,
    @Inject(AuthService) private readonly authService: AuthService
  ) {}

  async getState(): Promise<PortalStateResponse> {
    const misconfig = this.supabaseService.getMisconfigurationMessage();
    if (misconfig) {
      throw new InternalServerErrorException(misconfig);
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      const liveLoans = store.activeLoans.map((l) => ({
        ...l,
        overdueDays: computeOverdueDays(l.dueDate, l.overdueDays),
        renewCount: l.renewCount ?? 0,
      }));
      return {
        students: store.students,
        books: store.books,
        pendingRequests: store.pendingRequests,
        activeLoans: liveLoans,
        waitlist: store.waitlistHolds,
        historyRecords: store.historyRecords,
      };
    }

    const db = this.supabaseService.getClient();
    const loansPromise = db
      .from('active_loans')
      .select(
        'id, student_id, student_name, student_code, book_id, book_title, author, isbn, borrowed_date, due_date, overdue_days, renew_count, cover'
      )
      .order('created_at', { ascending: false });

    const waitlistPromise = db
      .from('waitlist_holds')
      .select('id, student_id, student_name, student_code, book_id, book_title, isbn, created_at')
      .order('created_at', { ascending: true });

    const [studentsRes, booksRes, pendingRes, loansResInitial, waitlistRes, historyRes] =
      await Promise.all([
        db.from('students').select('id, name, student_code').order('id', { ascending: true }),
        db
          .from('books')
          .select('id, title, author, isbn, subject, available, total, status, due_note, cover, copy_code')
          .order('created_at', { ascending: false }),
        db
          .from('pending_requests')
          .select('id, student_id, student_name, student_code, book_id, book_title, isbn, request_date')
          .order('created_at', { ascending: false }),
        loansPromise,
        waitlistPromise,
        db
          .from('history_records')
          .select('id, student_id, student_name, student_code, book_id, book_title, isbn, borrowed_date, return_date, status')
          .order('created_at', { ascending: false }),
      ]);

    let loansRes = loansResInitial;
    if (loansRes.error && isMissingColumnOrRelation(loansRes.error)) {
      loansRes = (await db
        .from('active_loans')
        .select(
          'id, student_id, student_name, student_code, book_id, book_title, author, isbn, borrowed_date, due_date, overdue_days, cover'
        )
        .order('created_at', { ascending: false })) as typeof loansResInitial;
    }

    const firstError =
      studentsRes.error ||
      booksRes.error ||
      pendingRes.error ||
      loansRes.error ||
      historyRes.error;

    if (firstError) {
      console.error('Supabase state query failed:', {
        students: studentsRes.error,
        books: booksRes.error,
        pending: pendingRes.error,
        loans: loansRes.error,
        history: historyRes.error,
      });

      if (firstError.code === '42501') {
        throw new InternalServerErrorException(
          'Database permission denied. Re-run supabase/schema.sql (including the GRANT statements) and verify SUPABASE_SECRET_KEY uses your Secret key (sb_secret_...).'
        );
      }
      throw new InternalServerErrorException('Failed to fetch library circulation data.');
    }

    const waitlistRows: WaitlistRow[] =
      waitlistRes.error && isMissingColumnOrRelation(waitlistRes.error)
        ? []
        : ((waitlistRes.data ?? []) as WaitlistRow[]);

    const liveLoans = (loansRes.data as ActiveLoanRow[]).map((l) => ({
      id: l.id,
      studentId: l.student_id,
      studentName: l.student_name,
      studentCode: l.student_code,
      bookId: l.book_id,
      bookTitle: l.book_title,
      author: l.author,
      isbn: l.isbn,
      borrowedDate: l.borrowed_date,
      dueDate: l.due_date,
      overdueDays: computeOverdueDays(l.due_date, l.overdue_days),
      renewCount: l.renew_count ?? this.renewCountFallback.get(l.id) ?? 0,
      cover: l.cover ?? undefined,
    }));

    return {
      students: (studentsRes.data as StudentRow[]).map((s) => ({
        id: s.id,
        name: s.name,
        studentCode: s.student_code,
      })),
      books: booksRes.data.map(mapBookRow),
      pendingRequests: (pendingRes.data as PendingRequestRow[]).map((r) => ({
        id: r.id,
        studentId: r.student_id,
        studentName: r.student_name,
        studentCode: r.student_code,
        bookId: r.book_id,
        bookTitle: r.book_title,
        isbn: r.isbn,
        requestDate: r.request_date,
      })),
      activeLoans: liveLoans,
      waitlist: waitlistRows.map((w) => ({
        id: w.id,
        studentId: w.student_id,
        studentName: w.student_name,
        studentCode: w.student_code,
        bookId: w.book_id,
        bookTitle: w.book_title,
        isbn: w.isbn,
        createdAt: w.created_at,
      })),
      historyRecords: (historyRes.data as HistoryRow[]).map((h) => ({
        id: h.id,
        studentId: h.student_id,
        studentName: h.student_name,
        studentCode: h.student_code,
        bookId: h.book_id,
        bookTitle: h.book_title,
        isbn: h.isbn,
        borrowedDate: h.borrowed_date,
        returnDate: h.return_date,
        status: h.status,
      })),
    };
  }

  async getStateForUser(user: AuthUser): Promise<PortalStateResponse> {
    const full = await this.getState();
    if (user.role !== 'student') {
      return full;
    }

    const sid = user.studentId ?? '';
    return {
      students: full.students.filter((s) => s.id === sid),
      books: full.books,
      pendingRequests: full.pendingRequests.filter((r) => r.studentId === sid),
      activeLoans: full.activeLoans.filter((l) => l.studentId === sid),
      waitlist: full.waitlist.filter((w) => w.studentId === sid),
      historyRecords: full.historyRecords.filter((h) => h.studentId === sid),
    };
  }

  async getPaginatedHistory(
    user: AuthUser,
    query: HistoryQueryDto
  ): Promise<PaginatedResponse<HistoryRecord>> {
    const state = await this.getStateForUser(user);
    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit ?? '15', 10) || 15));
    const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
    const status = typeof query.status === 'string' ? query.status.trim() : '';

    const filtered = state.historyRecords.filter((rec) => {
      const matchStatus = !status || status === 'all' || rec.status === status;
      const matchSearch =
        !search ||
        rec.studentName.toLowerCase().includes(search) ||
        rec.studentCode.toLowerCase().includes(search) ||
        rec.bookTitle.toLowerCase().includes(search) ||
        rec.isbn.toLowerCase().includes(search);
      return matchStatus && matchSearch;
    });

    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  async exportHistoryCsv(): Promise<string> {
    const state = await this.getState();
    const header = [
      'Record ID',
      'Student Name',
      'Student ID',
      'Book Title',
      'ISBN',
      'Borrowed Date',
      'Return / Due Date',
      'Status',
    ]
      .map(csvCell)
      .join(',');

    const rows = state.historyRecords.map((rec) =>
      [
        rec.id,
        rec.studentName,
        rec.studentCode,
        rec.bookTitle,
        rec.isbn,
        rec.borrowedDate,
        rec.returnDate,
        rec.status,
      ]
        .map(csvCell)
        .join(',')
    );

    return [header, ...rows].join('\r\n');
  }

  private assertNoOverdueLoans(state: PortalStateResponse, studentId: string, name: string) {
    const hasOverdue = state.activeLoans.some(
      (l) => l.studentId === studentId && l.overdueDays > 0
    );
    if (hasOverdue) {
      throw new ConflictException(
        `${name} has overdue book(s). Return overdue items before requesting or issuing new rentals.`
      );
    }
  }

  async requestRent(studentId: string, bookId: string): Promise<{ message: string }> {
    if (!studentId || !bookId || typeof studentId !== 'string' || typeof bookId !== 'string') {
      throw new BadRequestException('Valid studentId and bookId are required.');
    }

    const state = await this.getState();
    const student = state.students.find((s) => s.id === studentId);
    const book = state.books.find((b) => b.id === bookId);

    if (!student || !book) {
      throw new NotFoundException('Book or student record could not be found.');
    }

    this.assertNoOverdueLoans(state, student.id, student.name);

    if (book.available <= 0 || book.status === 'Checked Out') {
      throw new ConflictException('All copies of this book are currently checked out.');
    }

    const alreadyHolding =
      state.activeLoans.some((l) => l.studentId === student.id && l.bookId === book.id) ||
      state.pendingRequests.some((r) => r.studentId === student.id && r.bookId === book.id);
    if (alreadyHolding) {
      throw new ConflictException('This book is already in your active rentals or requests.');
    }

    const holdCount =
      state.activeLoans.filter((l) => l.studentId === student.id).length +
      state.pendingRequests.filter((r) => r.studentId === student.id).length;
    if (holdCount >= MAX_CONCURRENT_LOANS) {
      throw new ConflictException('2-book maximum reached. Return a book to request another.');
    }

    const todayStr = formatLibraryDate(new Date());
    const reqId = `req-${Date.now()}`;
    const histId = `hist-${Date.now()}`;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.pendingRequests.unshift({
        id: reqId,
        studentId: student.id,
        studentName: student.name,
        studentCode: student.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        isbn: book.isbn,
        requestDate: todayStr,
      });
      store.waitlistHolds = store.waitlistHolds.filter(
        (w) => !(w.studentId === student.id && w.bookId === book.id)
      );
      store.historyRecords.unshift({
        id: histId,
        studentId: student.id,
        studentName: student.name,
        studentCode: student.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        isbn: book.isbn,
        borrowedDate: todayStr,
        returnDate: 'Pending Pickup',
        status: 'Pending',
      });
      return { message: `Rent request submitted for "${book.title}".` };
    }

    const db = this.supabaseService.getClient();
    const { error: reqErr } = await db.from('pending_requests').insert({
      id: reqId,
      student_id: student.id,
      student_name: student.name,
      student_code: student.studentCode,
      book_id: book.id,
      book_title: book.title,
      isbn: book.isbn,
      request_date: todayStr,
    });

    if (reqErr) {
      console.error('Supabase pending request insert failed:', reqErr);
      throw new InternalServerErrorException('Failed to submit rent request.');
    }

    await db
      .from('waitlist_holds')
      .delete()
      .eq('student_id', student.id)
      .eq('book_id', book.id)
      .then(() => undefined, () => undefined);

    await db.from('history_records').insert({
      id: histId,
      student_id: student.id,
      student_name: student.name,
      student_code: student.studentCode,
      book_id: book.id,
      book_title: book.title,
      isbn: book.isbn,
      borrowed_date: todayStr,
      return_date: 'Pending Pickup',
      status: 'Pending',
    });

    return { message: `Rent request submitted for "${book.title}".` };
  }

  async returnStudentItem(
    itemId: string,
    type: 'active' | 'pending',
    ownerStudentId?: string
  ): Promise<{ message: string }> {
    if (!itemId || (type !== 'active' && type !== 'pending')) {
      throw new BadRequestException('Invalid return payload.');
    }

    if (ownerStudentId) {
      const state = await this.getState();
      if (type === 'pending') {
        const req = state.pendingRequests.find((r) => r.id === itemId);
        if (!req || req.studentId !== ownerStudentId) {
          throw new NotFoundException('Pending request not found.');
        }
      } else {
        const loan = state.activeLoans.find((l) => l.id === itemId);
        if (!loan || loan.studentId !== ownerStudentId) {
          throw new NotFoundException('Loan record not found.');
        }
      }
    }

    if (type === 'pending') {
      if (!this.supabaseService.isConfigured) {
        const store = this.supabaseService.getMemoryStore();
        const req = store.pendingRequests.find((r) => r.id === itemId);
        if (!req) throw new NotFoundException('Pending request not found.');
        store.pendingRequests = store.pendingRequests.filter((r) => r.id !== itemId);
        return { message: `Cancelled request for "${req.bookTitle}".` };
      }

      const db = this.supabaseService.getClient();
      const { data: req, error } = await db
        .from('pending_requests')
        .delete()
        .eq('id', itemId)
        .select('book_title')
        .maybeSingle();

      if (error) {
        console.error('Supabase cancel request failed:', error);
        throw new InternalServerErrorException('Failed to cancel rent request.');
      }
      if (!req) {
        throw new NotFoundException('Pending request not found.');
      }
      return {
        message: `Cancelled request for "${(req as { book_title: string }).book_title}".`,
      };
    }

    return this.confirmLoanReturn(itemId);
  }

  async renewLoan(loanId: string, ownerStudentId?: string): Promise<{ message: string }> {
    if (!loanId) {
      throw new BadRequestException('Invalid loan ID.');
    }
    const state = await this.getState();
    const loan = state.activeLoans.find((l) => l.id === loanId);
    if (!loan || (ownerStudentId && loan.studentId !== ownerStudentId)) {
      throw new NotFoundException('Active loan record not found.');
    }

    if (loan.overdueDays > 0) {
      throw new ConflictException(
        'Overdue loans cannot be renewed. Please return the book.'
      );
    }

    const usedRenewals = loan.renewCount ?? 0;
    if (usedRenewals >= MAX_LOAN_RENEWALS) {
      throw new ConflictException(
        'This loan has already used its maximum 14-day renewal.'
      );
    }

    const waitingOther = state.waitlist.some(
      (w) => w.bookId === loan.bookId && w.studentId !== loan.studentId
    );
    if (waitingOther) {
      throw new ConflictException(
        'Cannot renew because another student is waiting in the hold queue for this book.'
      );
    }

    const nextDue = addDays(parseLibraryDate(loan.dueDate), LOAN_TERM_DAYS);
    const nextDueStr = formatLibraryDate(nextDue);
    const nextRenewCount = usedRenewals + 1;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.activeLoans = store.activeLoans.map((l) =>
        l.id === loanId
          ? { ...l, dueDate: nextDueStr, renewCount: nextRenewCount }
          : l
      );
      store.historyRecords = store.historyRecords.map((h) =>
        h.studentId === loan.studentId &&
        h.bookId === loan.bookId &&
        h.status === 'Active'
          ? { ...h, returnDate: `Due ${nextDueStr}` }
          : h
      );
      return {
        message: `Renewed "${loan.bookTitle}" — new due date is ${nextDueStr}.`,
      };
    }

    const db = this.supabaseService.getClient();
    const { error: updErr } = await db
      .from('active_loans')
      .update({ due_date: nextDueStr, renew_count: nextRenewCount })
      .eq('id', loanId);

    if (updErr) {
      if (isMissingColumnOrRelation(updErr)) {
        const { error: fallbackErr } = await db
          .from('active_loans')
          .update({ due_date: nextDueStr })
          .eq('id', loanId);
        if (fallbackErr) {
          throw new InternalServerErrorException('Failed to renew loan.');
        }
        this.renewCountFallback.set(loanId, nextRenewCount);
      } else {
        console.error('Supabase renew loan failed:', updErr);
        throw new InternalServerErrorException('Failed to renew loan.');
      }
    }

    await db
      .from('history_records')
      .update({ return_date: `Due ${nextDueStr}` })
      .eq('student_id', loan.studentId)
      .eq('book_id', loan.bookId)
      .eq('status', 'Active');

    return {
      message: `Renewed "${loan.bookTitle}" — new due date is ${nextDueStr}.`,
    };
  }

  async joinWaitlist(studentId: string, bookId: string): Promise<{ message: string }> {
    if (!studentId || !bookId) {
      throw new BadRequestException('Valid studentId and bookId are required.');
    }

    const state = await this.getState();
    const student = state.students.find((s) => s.id === studentId);
    const book = state.books.find((b) => b.id === bookId);
    if (!student || !book) {
      throw new NotFoundException('Book or student record could not be found.');
    }

    this.assertNoOverdueLoans(state, student.id, student.name);

    if (book.available > 0 && book.status !== 'Checked Out') {
      throw new ConflictException(
        'Copies are available now — request a standard rent instead of joining the waitlist.'
      );
    }

    const alreadyHolding =
      state.activeLoans.some((l) => l.studentId === student.id && l.bookId === book.id) ||
      state.pendingRequests.some((r) => r.studentId === student.id && r.bookId === book.id) ||
      state.waitlist.some((w) => w.studentId === student.id && w.bookId === book.id);

    if (alreadyHolding) {
      throw new ConflictException(
        'You already have an active loan, pending request, or waitlist hold for this book.'
      );
    }

    const entry: WaitlistEntry = {
      id: `wait-${Date.now()}`,
      studentId: student.id,
      studentName: student.name,
      studentCode: student.studentCode,
      bookId: book.id,
      bookTitle: book.title,
      isbn: book.isbn,
      createdAt: new Date().toISOString(),
    };

    if (!this.supabaseService.isConfigured) {
      this.supabaseService.getMemoryStore().waitlistHolds.push(entry);
      return { message: `Added to waitlist for "${book.title}".` };
    }

    const { error } = await this.supabaseService.getClient().from('waitlist_holds').insert({
      id: entry.id,
      student_id: entry.studentId,
      student_name: entry.studentName,
      student_code: entry.studentCode,
      book_id: entry.bookId,
      book_title: entry.bookTitle,
      isbn: entry.isbn,
    });

    if (error) {
      if (isMissingColumnOrRelation(error)) {
        throw new InternalServerErrorException(
          'Waitlist table is not initialized yet. Please run the updated supabase/schema.sql.'
        );
      }
      console.error('Supabase waitlist insert failed:', error);
      throw new InternalServerErrorException('Failed to join waitlist.');
    }

    return { message: `Added to waitlist for "${book.title}".` };
  }

  async leaveWaitlist(entryId: string, ownerStudentId?: string): Promise<{ message: string }> {
    if (!entryId) {
      throw new BadRequestException('Invalid waitlist entry ID.');
    }

    const state = await this.getState();
    const entry = state.waitlist.find((w) => w.id === entryId);
    if (!entry || (ownerStudentId && entry.studentId !== ownerStudentId)) {
      throw new NotFoundException('Waitlist hold not found.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.waitlistHolds = store.waitlistHolds.filter((w) => w.id !== entryId);
      return { message: `Removed waitlist hold for "${entry.bookTitle}".` };
    }

    const { error } = await this.supabaseService
      .getClient()
      .from('waitlist_holds')
      .delete()
      .eq('id', entryId);

    if (error) {
      console.error('Supabase leave waitlist failed:', error);
      throw new InternalServerErrorException('Failed to remove waitlist hold.');
    }

    return { message: `Removed waitlist hold for "${entry.bookTitle}".` };
  }

  async approveRequest(requestId: string): Promise<{ message: string }> {
    const state = await this.getState();
    const req = state.pendingRequests.find((r) => r.id === requestId);
    if (!req) {
      throw new NotFoundException('Request not found.');
    }

    this.assertNoOverdueLoans(state, req.studentId, req.studentName);

    const activeCount = state.activeLoans.filter((l) => l.studentId === req.studentId).length;
    if (activeCount >= MAX_CONCURRENT_LOANS) {
      throw new ConflictException(`${req.studentName} has reached the 2-book maximum.`);
    }

    const book = state.books.find((b) => b.id === req.bookId);
    if (!book || book.available <= 0) {
      throw new ConflictException(`No available copies of "${req.bookTitle}" remain.`);
    }

    const now = new Date();
    const due = addDays(now, LOAN_TERM_DAYS);
    const borrowedStr = formatLibraryDate(now);
    const dueStr = formatLibraryDate(due);
    const dueShort = formatShortDueDate(due);

    const nextAvailable = Math.max(0, book.available - 1);
    const nextStatus = deriveBookStatus(nextAvailable);
    const loanId = `act-${Date.now()}`;
    const histId = `hist-${Date.now()}`;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.pendingRequests = store.pendingRequests.filter((r) => r.id !== requestId);
      store.activeLoans.unshift({
        id: loanId,
        studentId: req.studentId,
        studentName: req.studentName,
        studentCode: req.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        author: book.author,
        isbn: book.isbn,
        borrowedDate: borrowedStr,
        dueDate: dueStr,
        overdueDays: 0,
        renewCount: 0,
        cover: book.cover,
      });
      store.books = store.books.map((b) =>
        b.id === book.id
          ? {
              ...b,
              available: nextAvailable,
              status: nextStatus,
              dueNote: nextAvailable === 0 ? `Due ${dueShort}` : undefined,
            }
          : b
      );
      store.historyRecords.unshift({
        id: histId,
        studentId: req.studentId,
        studentName: req.studentName,
        studentCode: req.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        isbn: book.isbn,
        borrowedDate: borrowedStr,
        returnDate: `Due ${dueStr}`,
        status: 'Active',
      });
      return { message: `Approved "${book.title}" for ${req.studentName}.` };
    }

    const db = this.supabaseService.getClient();

    // Try atomic RPC first; fall back cleanly if SQL function hasn't been deployed yet
    const { error: rpcErr } = await db.rpc('approve_rental_request', {
      p_request_id: requestId,
      p_loan_id: loanId,
      p_hist_id: histId,
      p_borrowed_date: borrowedStr,
      p_due_date: dueStr,
      p_due_short: dueShort,
    });

    if (!rpcErr) {
      return { message: `Approved "${book.title}" for ${req.studentName}.` };
    }

    if (!isMissingColumnOrRelation(rpcErr)) {
      console.error('Supabase atomic approve RPC failed:', rpcErr);
      throw new ConflictException(rpcErr.message || 'Unable to approve request.');
    }

    const { error: delErr } = await db.from('pending_requests').delete().eq('id', requestId);
    if (delErr) {
      console.error('Supabase delete request failed:', delErr);
      throw new InternalServerErrorException('Failed to approve request.');
    }

    const { data: updatedBook, error: stockErr } = await db
      .from('books')
      .update({
        available: nextAvailable,
        status: nextStatus,
        due_note: nextAvailable === 0 ? `Due ${dueShort}` : null,
      })
      .eq('id', book.id)
      .gte('available', 1)
      .select('id')
      .maybeSingle();

    if (stockErr || !updatedBook) {
      throw new ConflictException(`No available copies of "${book.title}" remain.`);
    }

    const { error: loanErr } = await db.from('active_loans').insert({
      id: loanId,
      student_id: req.studentId,
      student_name: req.studentName,
      student_code: req.studentCode,
      book_id: book.id,
      book_title: book.title,
      author: book.author,
      isbn: book.isbn,
      borrowed_date: borrowedStr,
      due_date: dueStr,
      overdue_days: 0,
      cover: book.cover ?? null,
    });
    if (loanErr) {
      console.error('Supabase insert loan failed:', loanErr);
      throw new InternalServerErrorException('Failed to create active loan.');
    }

    await db.from('history_records').insert({
      id: histId,
      student_id: req.studentId,
      student_name: req.studentName,
      student_code: req.studentCode,
      book_id: book.id,
      book_title: book.title,
      isbn: book.isbn,
      borrowed_date: borrowedStr,
      return_date: `Due ${dueStr}`,
      status: 'Active',
    });

    return { message: `Approved "${book.title}" for ${req.studentName}.` };
  }

  async declineRequest(requestId: string): Promise<{ message: string }> {
    if (!requestId) {
      throw new BadRequestException('Invalid request ID.');
    }

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      const req = store.pendingRequests.find((r) => r.id === requestId);
      if (!req) throw new NotFoundException('Request not found.');
      store.pendingRequests = store.pendingRequests.filter((r) => r.id !== requestId);
      return { message: `Declined request from ${req.studentName}.` };
    }

    const { data, error } = await this.supabaseService
      .getClient()
      .from('pending_requests')
      .delete()
      .eq('id', requestId)
      .select('student_name')
      .maybeSingle();

    if (error) {
      console.error('Supabase decline request failed:', error);
      throw new InternalServerErrorException('Failed to decline request.');
    }
    if (!data) {
      throw new NotFoundException('Request not found.');
    }

    return {
      message: `Declined request from ${(data as { student_name: string }).student_name}.`,
    };
  }

  async confirmLoanReturn(loanId: string): Promise<{ message: string }> {
    const state = await this.getState();
    const loan = state.activeLoans.find((l) => l.id === loanId);
    if (!loan) {
      throw new NotFoundException('Loan record not found.');
    }

    const book = state.books.find((b) => b.id === loan.bookId);
    const nextWaiting = state.waitlist.find((w) => w.bookId === loan.bookId);
    const todayStr = formatLibraryDate(new Date());
    const histId = `hist-${Date.now()}`;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.activeLoans = store.activeLoans.filter((l) => l.id !== loanId);
      store.books = store.books.map((b) => {
        if (b.id !== loan.bookId) return b;
        const nextAvail = Math.min(b.total, b.available + 1);
        return {
          ...b,
          available: nextAvail,
          status: deriveBookStatus(nextAvail),
          dueNote: undefined,
        };
      });
      store.historyRecords.unshift({
        id: histId,
        studentId: loan.studentId,
        studentName: loan.studentName,
        studentCode: loan.studentCode,
        bookId: loan.bookId,
        bookTitle: loan.bookTitle,
        isbn: loan.isbn,
        borrowedDate: loan.borrowedDate,
        returnDate: todayStr,
        status: 'Returned',
      });
      return {
        message: nextWaiting
          ? `Confirmed return of "${loan.bookTitle}" from ${loan.studentName}. Waitlist alert: ${nextWaiting.studentName} is next in queue.`
          : `Confirmed return of "${loan.bookTitle}" from ${loan.studentName}.`,
      };
    }

    const db = this.supabaseService.getClient();
    const { error: rpcErr } = await db.rpc('confirm_loan_return', {
      p_loan_id: loanId,
      p_hist_id: histId,
      p_return_date: todayStr,
    });

    if (rpcErr) {
      if (!isMissingColumnOrRelation(rpcErr)) {
        console.error('Supabase confirm return RPC failed:', rpcErr);
        throw new InternalServerErrorException('Failed to confirm return.');
      }

      const { error: delErr } = await db.from('active_loans').delete().eq('id', loanId);
      if (delErr) {
        console.error('Supabase delete loan failed:', delErr);
        throw new InternalServerErrorException('Failed to confirm return.');
      }

      if (book) {
        const nextAvail = Math.min(book.total, book.available + 1);
        await db
          .from('books')
          .update({
            available: nextAvail,
            status: deriveBookStatus(nextAvail),
            due_note: null,
          })
          .eq('id', book.id);
      }

      await db.from('history_records').insert({
        id: histId,
        student_id: loan.studentId,
        student_name: loan.studentName,
        student_code: loan.studentCode,
        book_id: loan.bookId,
        book_title: loan.bookTitle,
        isbn: loan.isbn,
        borrowed_date: loan.borrowedDate,
        return_date: todayStr,
        status: 'Returned',
      });
    }

    this.renewCountFallback.delete(loanId);

    return {
      message: nextWaiting
        ? `Confirmed return of "${loan.bookTitle}" from ${loan.studentName}. Waitlist alert: ${nextWaiting.studentName} is next in queue.`
        : `Confirmed return of "${loan.bookTitle}" from ${loan.studentName}.`,
    };
  }

  async issueManualRent(studentId: string, bookId: string): Promise<{ message: string }> {
    if (!studentId || !bookId) {
      throw new BadRequestException('Please select a valid student and book copy.');
    }

    const state = await this.getState();
    const student = state.students.find((s) => s.id === studentId);
    const book = state.books.find((b) => b.id === bookId);
    if (!student || !book) {
      throw new NotFoundException('Student or book copy not found.');
    }

    this.assertNoOverdueLoans(state, student.id, student.name);

    const currentActive = state.activeLoans.filter((l) => l.studentId === student.id).length;
    if (currentActive >= MAX_CONCURRENT_LOANS) {
      throw new ConflictException(`${student.name} has already reached the 2-book limit.`);
    }
    if (book.available <= 0) {
      throw new ConflictException(`No available copies of "${book.title}" to issue.`);
    }

    const now = new Date();
    const due = addDays(now, LOAN_TERM_DAYS);
    const borrowedStr = formatLibraryDate(now);
    const dueStr = formatLibraryDate(due);
    const dueShort = formatShortDueDate(due);

    const nextAvailable = Math.max(0, book.available - 1);
    const nextStatus = deriveBookStatus(nextAvailable);
    const loanId = `act-${Date.now()}`;
    const histId = `hist-${Date.now()}`;

    if (!this.supabaseService.isConfigured) {
      const store = this.supabaseService.getMemoryStore();
      store.activeLoans.unshift({
        id: loanId,
        studentId: student.id,
        studentName: student.name,
        studentCode: student.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        author: book.author,
        isbn: book.isbn,
        borrowedDate: borrowedStr,
        dueDate: dueStr,
        overdueDays: 0,
        renewCount: 0,
        cover: book.cover,
      });
      store.books = store.books.map((b) =>
        b.id === book.id
          ? {
              ...b,
              available: nextAvailable,
              status: nextStatus,
              dueNote: nextAvailable === 0 ? `Due ${dueShort}` : undefined,
            }
          : b
      );
      store.historyRecords.unshift({
        id: histId,
        studentId: student.id,
        studentName: student.name,
        studentCode: student.studentCode,
        bookId: book.id,
        bookTitle: book.title,
        isbn: book.isbn,
        borrowedDate: borrowedStr,
        returnDate: `Due ${dueStr}`,
        status: 'Active',
      });
      return {
        message: `Issued manual rent of "${book.title}" to ${student.name} (${currentActive + 1}/2 active).`,
      };
    }

    const db = this.supabaseService.getClient();
    const { error: loanErr } = await db.from('active_loans').insert({
      id: loanId,
      student_id: student.id,
      student_name: student.name,
      student_code: student.studentCode,
      book_id: book.id,
      book_title: book.title,
      author: book.author,
      isbn: book.isbn,
      borrowed_date: borrowedStr,
      due_date: dueStr,
      overdue_days: 0,
      cover: book.cover ?? null,
    });
    if (loanErr) {
      console.error('Supabase manual rent failed:', loanErr);
      throw new InternalServerErrorException('Failed to issue manual rent.');
    }

    await db
      .from('books')
      .update({
        available: nextAvailable,
        status: nextStatus,
        due_note: nextAvailable === 0 ? `Due ${dueShort}` : null,
      })
      .eq('id', book.id);

    await db.from('history_records').insert({
      id: histId,
      student_id: student.id,
      student_name: student.name,
      student_code: student.studentCode,
      book_id: book.id,
      book_title: book.title,
      isbn: book.isbn,
      borrowed_date: borrowedStr,
      return_date: `Due ${dueStr}`,
      status: 'Active',
    });

    return {
      message: `Issued manual rent of "${book.title}" to ${student.name} (${currentActive + 1}/2 active).`,
    };
  }

  async markManualReturned(studentId: string, bookId: string): Promise<{ message: string }> {
    if (!studentId || !bookId) {
      throw new BadRequestException('Please select a valid student and book.');
    }

    const state = await this.getState();
    const student = state.students.find((s) => s.id === studentId);
    if (!student) {
      throw new NotFoundException('Student not found.');
    }

    const matchingLoan =
      state.activeLoans.find((l) => l.studentId === student.id && l.bookId === bookId) ??
      state.activeLoans.find((l) => l.studentId === student.id);

    if (!matchingLoan) {
      throw new ConflictException(`${student.name} has no active loans to mark as returned.`);
    }

    const activeBefore = state.activeLoans.filter((l) => l.studentId === student.id).length;
    await this.confirmLoanReturn(matchingLoan.id);

    return {
      message: `Marked "${matchingLoan.bookTitle}" returned for ${student.name} (${Math.max(0, activeBefore - 1)}/2 active).`,
    };
  }

  async sendDueReminders(): Promise<{ sentCount: number; message: string }> {
    const [state, users] = await Promise.all([
      this.getState(),
      this.authService.listAllUsers(),
    ]);

    const targets = state.activeLoans.filter(
      (loan) => loan.overdueDays > 0 || daysUntilDue(loan.dueDate) <= 3
    );

    if (targets.length === 0) {
      return {
        sentCount: 0,
        message: 'No active loans are overdue or due within the next 3 days.',
      };
    }

    let sentCount = 0;
    for (const loan of targets) {
      const matchedUser = users.find(
        (u) => u.studentId === loan.studentId || u.studentCode === loan.studentCode
      );
      if (!matchedUser) continue;

      await this.authService.sendDueReminderEmail({
        email: matchedUser.email,
        studentName: loan.studentName,
        bookTitle: loan.bookTitle,
        dueDate: loan.dueDate,
        overdueDays: loan.overdueDays,
      });
      sentCount += 1;
    }

    return {
      sentCount,
      message:
        sentCount > 0
          ? `Dispatched ${sentCount} due-date / overdue reminder notification(s).`
          : `Found ${targets.length} due/overdue loan(s), but none are linked to registered email accounts yet.`,
    };
  }

  async resetDemoData(): Promise<{ message: string }> {
    if (!this.supabaseService.isConfigured) {
      this.supabaseService.resetMemoryStore();
      return { message: 'Restored initial catalog and circulation data.' };
    }

    const db = this.supabaseService.getClient();

    await Promise.all([
      db.from('pending_requests').delete().neq('id', ''),
      db.from('active_loans').delete().neq('id', ''),
      db.from('history_records').delete().neq('id', ''),
      db
        .from('waitlist_holds')
        .delete()
        .neq('id', '')
        .then(() => undefined, () => undefined),
      db.from('books').delete().neq('id', ''),
      db.from('students').delete().neq('id', ''),
    ]);

    await db.from('students').insert(
      INITIAL_STUDENTS.map((s) => ({
        id: s.id,
        name: s.name,
        student_code: s.studentCode,
      }))
    );

    await db.from('books').insert(
      INITIAL_BOOKS.map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        isbn: b.isbn,
        subject: b.subject,
        available: b.available,
        total: b.total,
        status: b.status,
        due_note: b.dueNote ?? null,
        cover: b.cover ?? null,
        copy_code: b.copyCode,
      }))
    );

    await db.from('active_loans').insert(
      INITIAL_ACTIVE_LOANS.map((l) => ({
        id: l.id,
        student_id: l.studentId,
        student_name: l.studentName,
        student_code: l.studentCode,
        book_id: l.bookId,
        book_title: l.bookTitle,
        author: l.author,
        isbn: l.isbn,
        borrowed_date: l.borrowedDate,
        due_date: l.dueDate,
        overdue_days: l.overdueDays,
        cover: l.cover ?? null,
      }))
    );

    await db.from('pending_requests').insert(
      INITIAL_PENDING_REQUESTS.map((r) => ({
        id: r.id,
        student_id: r.studentId,
        student_name: r.studentName,
        student_code: r.studentCode,
        book_id: r.bookId,
        book_title: r.bookTitle,
        isbn: r.isbn,
        request_date: r.requestDate,
      }))
    );

    await db.from('history_records').insert(
      INITIAL_HISTORY.map((h) => ({
        id: h.id,
        student_id: h.studentId,
        student_name: h.studentName,
        student_code: h.studentCode,
        book_id: h.bookId,
        book_title: h.bookTitle,
        isbn: h.isbn,
        borrowed_date: h.borrowedDate,
        return_date: h.returnDate,
        status: h.status,
      }))
    );

    return { message: 'Restored initial catalog and circulation data in Supabase.' };
  }
}
