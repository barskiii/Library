import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActiveLoan,
  AppRole,
  AuthUser,
  Book,
  BookStatus,
  BookSubject,
  HistoryRecord,
  PendingRequest,
  Student,
  WaitlistEntry,
} from '../types/library';

interface BookInput {
  id?: string;
  title: string;
  author: string;
  isbn: string;
  subject: BookSubject;
  available: number;
  total: number;
  status: BookStatus;
  cover?: string | null;
}

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: 'student' | 'librarian';
  studentCode?: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface RegisterResult extends ActionResult {
  requiresEmailVerification?: boolean;
  email?: string;
  deliveryMode?: 'email' | 'preview';
  previewCode?: string;
}

export interface CodeDeliveryResult extends ActionResult {
  deliveryMode?: 'email' | 'preview';
  previewCode?: string;
}

export type ResendVerificationResult = CodeDeliveryResult;

interface ApiStatePayload {
  students: Student[];
  books: Book[];
  pendingRequests: PendingRequest[];
  activeLoans: ActiveLoan[];
  waitlist: WaitlistEntry[];
  historyRecords: HistoryRecord[];
}

interface LibraryContextValue {
  currentUser: AuthUser | null;
  isLoading: boolean;
  loadError: string | null;
  students: Student[];
  activeStudent: Student;
  books: Book[];
  pendingRequests: PendingRequest[];
  activeLoans: ActiveLoan[];
  waitlist: WaitlistEntry[];
  historyRecords: HistoryRecord[];
  userRegistrations: AuthUser[];
  login: (email: string, password: string) => Promise<ActionResult>;
  register: (input: RegisterInput) => Promise<RegisterResult>;
  verifyEmail: (email: string, code: string) => Promise<ActionResult>;
  resendVerification: (email: string) => Promise<ResendVerificationResult>;
  forgotPassword: (email: string) => Promise<CodeDeliveryResult>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<ActionResult>;
  logout: () => void;
  getStudentActiveCount: (studentId: string) => number;
  getStudentTotalHoldCount: (studentId: string) => number;
  requestRent: (bookId: string) => Promise<ActionResult>;
  returnStudentItem: (itemId: string, type: 'active' | 'pending') => Promise<ActionResult>;
  renewLoan: (loanId: string) => Promise<ActionResult>;
  joinWaitlist: (bookId: string) => Promise<ActionResult>;
  leaveWaitlist: (entryId: string) => Promise<ActionResult>;
  approveRequest: (requestId: string) => Promise<ActionResult>;
  declineRequest: (requestId: string) => Promise<ActionResult>;
  confirmLoanReturn: (loanId: string) => Promise<ActionResult>;
  sendDueReminders: () => Promise<ActionResult>;
  exportHistoryCsv: () => Promise<ActionResult>;
  issueManualRent: (studentId: string, bookId: string) => Promise<ActionResult>;
  markManualReturned: (studentId: string, bookId: string) => Promise<ActionResult>;
  saveBook: (input: BookInput) => Promise<ActionResult>;
  deleteBook: (bookId: string) => Promise<ActionResult>;
  approveUserRegistration: (userId: string) => Promise<ActionResult>;
  rejectUserRegistration: (userId: string) => Promise<ActionResult>;
  suspendUserAccount: (userId: string) => Promise<ActionResult>;
  reactivateUserAccount: (userId: string) => Promise<ActionResult>;
  updateUserAccountRole: (userId: string, role: AppRole) => Promise<ActionResult>;
  refreshState: () => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

async function apiRequest<T>(
  url: string,
  options?: RequestInit,
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options?.headers as Record<string, string> | undefined),
    },
  });

  const data = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
  } & T;

  if (!response.ok) {
    const msg = Array.isArray(data.message)
      ? data.message.join(', ')
      : data.message || 'Request failed. Please try again.';
    throw new Error(msg);
  }

  return data;
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  // Keep auth token strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [activeLoans, setActiveLoans] = useState<ActiveLoan[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  const [userRegistrations, setUserRegistrations] = useState<AuthUser[]>([]);

  const fetchAllData = useCallback(
    async (token: string, userRole: AppRole) => {
      try {
        setLoadError(null);
        const stateReq = apiRequest<ApiStatePayload>('/api/state', undefined, token);
        const usersReq =
          userRole === 'admin'
            ? apiRequest<{ users: AuthUser[] }>('/api/admin/users', undefined, token)
            : Promise.resolve({ users: [] });

        const [stateData, usersData] = await Promise.all([stateReq, usersReq]);
        setStudents(stateData.students);
        setBooks(stateData.books);
        setPendingRequests(stateData.pendingRequests);
        setActiveLoans(stateData.activeLoans);
        setWaitlist(stateData.waitlist ?? []);
        setHistoryRecords(stateData.historyRecords);
        setUserRegistrations(usersData.users);
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Unable to load library catalog.';
        setLoadError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const refreshState = useCallback(async () => {
    if (!authToken || !currentUser) return;
    await fetchAllData(authToken, currentUser.role);
  }, [authToken, currentUser, fetchAllData]);

  useEffect(() => {
    if (authToken && currentUser) {
      setIsLoading(true);
      void fetchAllData(authToken, currentUser.role);
    }
  }, [authToken, currentUser, fetchAllData]);

  const login = async (email: string, password: string): Promise<ActionResult> => {
    try {
      const data = await apiRequest<{ token: string; user: AuthUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setAuthToken(data.token);
      setCurrentUser(data.user);
      setLoadError(null);
      return { ok: true, message: `Signed in as ${data.user.name}.` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Sign in failed.',
      };
    }
  };

  const register = async (input: RegisterInput): Promise<RegisterResult> => {
    try {
      const data = await apiRequest<{
        message: string;
        requiresEmailVerification?: boolean;
        email?: string;
        deliveryMode?: 'email' | 'preview';
        previewCode?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return {
        ok: true,
        message: data.message,
        requiresEmailVerification: data.requiresEmailVerification,
        email: data.email,
        deliveryMode: data.deliveryMode,
        previewCode: data.previewCode,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Registration failed.',
      };
    }
  };

  const verifyEmail = async (email: string, code: string): Promise<ActionResult> => {
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      });
      return { ok: true, message: data.message };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Email verification failed.',
      };
    }
  };

  const resendVerification = async (
    email: string
  ): Promise<ResendVerificationResult> => {
    try {
      const data = await apiRequest<{
        message: string;
        deliveryMode?: 'email' | 'preview';
        previewCode?: string;
      }>('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      return {
        ok: true,
        message: data.message,
        deliveryMode: data.deliveryMode,
        previewCode: data.previewCode,
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : 'Failed to resend verification code.',
      };
    }
  };

  const forgotPassword = async (email: string): Promise<CodeDeliveryResult> => {
    try {
      const data = await apiRequest<{
        message: string;
        deliveryMode?: 'email' | 'preview';
        previewCode?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      return {
        ok: true,
        message: data.message,
        deliveryMode: data.deliveryMode,
        previewCode: data.previewCode,
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : 'Failed to request password reset.',
      };
    }
  };

  const resetPassword = async (
    email: string,
    code: string,
    newPassword: string
  ): Promise<ActionResult> => {
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code, newPassword }),
      });
      return { ok: true, message: data.message };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Password reset failed.',
      };
    }
  };

  const logout = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setLoadError(null);
    setBooks([]);
    setStudents([]);
    setPendingRequests([]);
    setActiveLoans([]);
    setWaitlist([]);
    setHistoryRecords([]);
    setUserRegistrations([]);
  };

  const activeStudent = useMemo<Student>(() => {
    if (currentUser?.studentId) {
      const matched = students.find((s) => s.id === currentUser.studentId);
      if (matched) return matched;
      return {
        id: currentUser.studentId,
        name: currentUser.name,
        studentCode: currentUser.studentCode ?? 'STU-2026-0000',
      };
    }
    return (
      students[0] ?? {
        id: '',
        name: currentUser?.name ?? 'Student',
        studentCode: currentUser?.studentCode ?? '',
      }
    );
  }, [currentUser, students]);

  const getStudentActiveCount = useCallback(
    (studentId: string) => activeLoans.filter((l) => l.studentId === studentId).length,
    [activeLoans]
  );

  const getStudentTotalHoldCount = useCallback(
    (studentId: string) => {
      const active = activeLoans.filter((l) => l.studentId === studentId).length;
      const pending = pendingRequests.filter((r) => r.studentId === studentId).length;
      return active + pending;
    },
    [activeLoans, pendingRequests]
  );

  const mutate = useCallback(
    async (
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body?: unknown
    ): Promise<ActionResult> => {
      if (!authToken || !currentUser) {
        return { ok: false, message: 'Session expired. Please sign in again.' };
      }
      try {
        const res = await apiRequest<{ ok?: boolean; message?: string }>(
          url,
          {
            method,
            body: body !== undefined ? JSON.stringify(body) : undefined,
          },
          authToken
        );
        await fetchAllData(authToken, currentUser.role);
        return { ok: true, message: res.message ?? 'Completed.' };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : 'Action failed.',
        };
      }
    },
    [authToken, currentUser, fetchAllData]
  );

  const requestRent = (bookId: string) =>
    mutate('/api/rentals/request', 'POST', {
      studentId: activeStudent.id,
      bookId,
    });

  const returnStudentItem = (itemId: string, type: 'active' | 'pending') =>
    mutate(`/api/rentals/${encodeURIComponent(itemId)}/return`, 'POST', { type });

  const renewLoan = (loanId: string) =>
    mutate(`/api/loans/${encodeURIComponent(loanId)}/renew`, 'POST');

  const joinWaitlist = (bookId: string) =>
    mutate('/api/waitlist', 'POST', {
      studentId: activeStudent.id,
      bookId,
    });

  const leaveWaitlist = (entryId: string) =>
    mutate(`/api/waitlist/${encodeURIComponent(entryId)}`, 'DELETE');

  const approveRequest = (requestId: string) =>
    mutate(`/api/requests/${encodeURIComponent(requestId)}/approve`, 'POST');

  const declineRequest = (requestId: string) =>
    mutate(`/api/requests/${encodeURIComponent(requestId)}/decline`, 'POST');

  const confirmLoanReturn = (loanId: string) =>
    mutate(`/api/loans/${encodeURIComponent(loanId)}/confirm-return`, 'POST');

  const sendDueReminders = () => mutate('/api/circulation/reminders', 'POST');

  const exportHistoryCsv = async (): Promise<ActionResult> => {
    if (!authToken) {
      return { ok: false, message: 'Session expired. Please sign in again.' };
    }
    try {
      const response = await fetch('/api/history/export', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!response.ok) {
        throw new Error('Failed to export circulation history.');
      }
      const csvText = await response.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'athenaeum-circulation-history.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return { ok: true, message: 'Circulation history CSV downloaded.' };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Export failed.',
      };
    }
  };

  const issueManualRent = (studentId: string, bookId: string) =>
    mutate('/api/admin/manual-rent', 'POST', { studentId, bookId });

  const markManualReturned = (studentId: string, bookId: string) =>
    mutate('/api/admin/manual-return', 'POST', { studentId, bookId });

  const saveBook = (input: BookInput) => {
    if (input.id) {
      return mutate(`/api/books/${encodeURIComponent(input.id)}`, 'PATCH', input);
    }
    return mutate('/api/books', 'POST', input);
  };

  const deleteBook = (bookId: string) =>
    mutate(`/api/books/${encodeURIComponent(bookId)}`, 'DELETE');

  const approveUserRegistration = (userId: string) =>
    mutate(`/api/admin/users/${encodeURIComponent(userId)}/approve`, 'POST');

  const rejectUserRegistration = (userId: string) =>
    mutate(`/api/admin/users/${encodeURIComponent(userId)}/reject`, 'POST');

  const suspendUserAccount = (userId: string) =>
    mutate(`/api/admin/users/${encodeURIComponent(userId)}/suspend`, 'POST');

  const reactivateUserAccount = (userId: string) =>
    mutate(`/api/admin/users/${encodeURIComponent(userId)}/reactivate`, 'POST');

  const updateUserAccountRole = (userId: string, role: AppRole) =>
    mutate(`/api/admin/users/${encodeURIComponent(userId)}/role`, 'PATCH', { role });

  return (
    <LibraryContext.Provider
      value={{
        currentUser,
        isLoading,
        loadError,
        students,
        activeStudent,
        books,
        pendingRequests,
        activeLoans,
        waitlist,
        historyRecords,
        userRegistrations,
        login,
        register,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        logout,
        getStudentActiveCount,
        getStudentTotalHoldCount,
        requestRent,
        returnStudentItem,
        renewLoan,
        joinWaitlist,
        leaveWaitlist,
        approveRequest,
        declineRequest,
        confirmLoanReturn,
        sendDueReminders,
        exportHistoryCsv,
        issueManualRent,
        markManualReturned,
        saveBook,
        deleteBook,
        approveUserRegistration,
        rejectUserRegistration,
        suspendUserAccount,
        reactivateUserAccount,
        updateUserAccountRole,
        refreshState,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used within a LibraryProvider');
  }
  return ctx;
}
