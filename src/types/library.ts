export type AppRole = 'student' | 'librarian' | 'admin';

export type UserApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  studentId?: string;
  studentCode?: string;
  emailVerified: boolean;
  status: UserApprovalStatus;
  createdAt: string;
}

export type BookSubject =
  | 'Computer Science'
  | 'Mathematics'
  | 'Sciences'
  | 'Humanities & Economics';

export type BookStatus = 'Available' | 'Low Stock' | 'Checked Out';

export interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  subject: BookSubject;
  available: number;
  total: number;
  status: BookStatus;
  dueNote?: string;
  cover?: string;
  copyCode: string;
}

export interface Student {
  id: string;
  name: string;
  studentCode: string;
}

export interface PendingRequest {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  requestDate: string;
}

export interface ActiveLoan {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  bookId: string;
  bookTitle: string;
  author: string;
  isbn: string;
  borrowedDate: string;
  dueDate: string;
  overdueDays: number;
  renewCount?: number;
  cover?: string;
}

export interface WaitlistEntry {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  createdAt: string;
}

export type HistoryStatus = 'Returned' | 'Overdue' | 'Pending' | 'Active';

export interface HistoryRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  bookId: string;
  bookTitle: string;
  isbn: string;
  borrowedDate: string;
  returnDate: string;
  status: HistoryStatus;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
