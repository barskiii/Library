import {
  ArrowLeftRight,
  Ban,
  BookCopy,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  History,
  LayoutDashboard,
  Library,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  Trash2,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useRef, useState } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { COVER_PRESETS, MAX_CONCURRENT_LOANS } from '../data/seedData';
import { AppRole, AuthUser, Book, BookStatus, BookSubject } from '../types/library';
import { BookCover } from './BookCover';
import { getToneForBookStatus, StatusIndicator } from './StatusIndicator';

type AdminNavTarget =
  | 'overview'
  | 'rentals'
  | 'books'
  | 'student-history'
  | 'book-history'
  | 'register-approvals';

const HISTORY_PAGE_SIZE = 10;

export function AdminCmsView() {
  const {
    currentUser,
    students,
    books,
    historyRecords,
    userRegistrations,
    getStudentActiveCount,
    issueManualRent,
    markManualReturned,
    saveBook,
    deleteBook,
    sendDueReminders,
    exportHistoryCsv,
    approveUserRegistration,
    rejectUserRegistration,
    suspendUserAccount,
    reactivateUserAccount,
    updateUserAccountRole,
    logout,
  } = useLibrary();

  const [activeNav, setActiveNav] = useState<AdminNavTarget>('overview');
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id ?? '');
  const [selectedBookId, setSelectedBookId] = useState(books[0]?.id ?? '');
  const [manualFeedback, setManualFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [approvalFeedback, setApprovalFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [directoryFilter, setDirectoryFilter] = useState<
    'all' | 'approved' | 'rejected' | 'suspended'
  >('all');
  const [historyPage, setHistoryPage] = useState(1);
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formIsbn, setFormIsbn] = useState('978-');
  const [formSubject, setFormSubject] = useState<BookSubject>('Computer Science');
  const [formAvailable, setFormAvailable] = useState(3);
  const [formTotal, setFormTotal] = useState(3);
  const [formStatus, setFormStatus] = useState<BookStatus>('Available');
  const [formCover, setFormCover] = useState('');
  const [customCoverMode, setCustomCoverMode] = useState(false);

  const studentSelectRef = useRef<HTMLSelectElement>(null);

  const effectiveStudentId = selectedStudentId || students[0]?.id || '';
  const effectiveBookId = selectedBookId || books[0]?.id || '';
  const selectedStudentActiveCount = effectiveStudentId
    ? getStudentActiveCount(effectiveStudentId)
    : 0;
  const atLimit = selectedStudentActiveCount >= MAX_CONCURRENT_LOANS;

  const pendingRegistrations = useMemo(
    () => userRegistrations.filter((u) => u.status === 'pending'),
    [userRegistrations]
  );

  const directoryRegistrations = useMemo(() => {
    if (directoryFilter === 'all') return userRegistrations;
    return userRegistrations.filter((u) => u.status === directoryFilter);
  }, [userRegistrations, directoryFilter]);

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(historyRecords.length / HISTORY_PAGE_SIZE)
  );
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages);
  const paginatedHistory = useMemo(() => {
    const start = (currentHistoryPage - 1) * HISTORY_PAGE_SIZE;
    return historyRecords.slice(start, start + HISTORY_PAGE_SIZE);
  }, [historyRecords, currentHistoryPage]);

  const handleNavClick = (target: AdminNavTarget, anchorId?: string) => {
    setActiveNav(target);
    if (anchorId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(anchorId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }
  };

  const handleApproveUser = async (userId: string) => {
    const res = await approveUserRegistration(userId);
    setApprovalFeedback(res);
  };

  const handleRejectUser = async (userId: string) => {
    const res = await rejectUserRegistration(userId);
    setApprovalFeedback(res);
  };

  const handleSuspendUser = async (userId: string) => {
    const res = await suspendUserAccount(userId);
    setApprovalFeedback(res);
  };

  const handleReactivateUser = async (userId: string) => {
    const res = await reactivateUserAccount(userId);
    setApprovalFeedback(res);
  };

  const handleRoleChange = async (userId: string, role: AppRole) => {
    const res = await updateUserAccountRole(userId, role);
    setApprovalFeedback(res);
  };

  const getApprovalLabel = (status: AuthUser['status']) => {
    if (status === 'approved') return 'Approved';
    if (status === 'rejected') return 'Declined';
    if (status === 'suspended') return 'Suspended';
    return 'Pending';
  };

  const getApprovalTone = (status: AuthUser['status']) => {
    if (status === 'approved') return 'success' as const;
    if (status === 'rejected' || status === 'suspended') return 'error' as const;
    return 'warning' as const;
  };

  const openEditDrawer = (book: Book | null) => {
    if (book) {
      setEditingBookId(book.id);
      setFormTitle(book.title);
      setFormAuthor(book.author);
      setFormIsbn(book.isbn);
      setFormSubject(book.subject);
      setFormAvailable(book.available);
      setFormTotal(book.total);
      setFormStatus(book.status);
      const coverVal = book.cover ?? '';
      const matchesPreset = COVER_PRESETS.some((p) => p.value === coverVal);
      setFormCover(coverVal);
      setCustomCoverMode(!matchesPreset && coverVal.length > 0);
    } else {
      setEditingBookId(null);
      setFormTitle('');
      setFormAuthor('');
      setFormIsbn('978-');
      setFormSubject('Computer Science');
      setFormAvailable(3);
      setFormTotal(3);
      setFormStatus('Available');
      setFormCover('');
      setCustomCoverMode(false);
    }
    setDrawerOpen(true);
  };

  const handleSaveBook = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const res = await saveBook({
      id: editingBookId ?? undefined,
      title: formTitle,
      author: formAuthor,
      isbn: formIsbn,
      subject: formSubject,
      available: formAvailable,
      total: formTotal,
      status: formStatus,
      cover: formCover.trim() || null,
    });
    setManualFeedback(res);
    if (res.ok) {
      setDrawerOpen(false);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    const res = await deleteBook(bookId);
    setManualFeedback(res);
    setConfirmDeleteBookId(null);
  };

  const handleSendReminders = async () => {
    const res = await sendDueReminders();
    setManualFeedback(res);
  };

  const handleExportCsv = async () => {
    const res = await exportHistoryCsv();
    setManualFeedback(res);
  };

  const handleIssueManualRent = async () => {
    if (!effectiveStudentId || !effectiveBookId) return;
    const res = await issueManualRent(effectiveStudentId, effectiveBookId);
    setManualFeedback(res);
  };

  const handleMarkReturned = async () => {
    if (!effectiveStudentId || !effectiveBookId) return;
    const res = await markManualReturned(effectiveStudentId, effectiveBookId);
    setManualFeedback(res);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface">
      {/* Left Sidebar Navigation */}
      <aside className="w-full lg:w-64 shrink-0 bg-light-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col justify-between lg:sticky lg:top-0 lg:min-h-screen">
        <div className="flex flex-col gap-6 p-5">
          {/* Brand & Role Indicator */}
          <div className="flex flex-col gap-3 pb-4 border-b border-light-outline-variant">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <Library className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-base font-semibold text-light-on-surface leading-tight">
                  Athenaeum CMS
                </span>
                <span className="font-body text-[13px] text-light-on-surface-variant">
                  Admin Console
                </span>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-light-primary text-light-on-primary w-fit">
              <UserCog className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-label text-xs font-semibold">Role: Admin</span>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Admin sections" className="flex flex-row lg:flex-col flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleNavClick('overview', 'overview-bar')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'overview'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('rentals', 'manual-rent-section')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'rentals'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Rentals &amp; Returns</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('books', 'books-management-section')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'books'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <BookCopy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Books Catalog</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('student-history', 'student-history-section')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'student-history'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Student History</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('book-history', 'book-history-section')}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'book-history'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <History className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Book History</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('register-approvals', 'overview-bar')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'register-approvals'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Register Approvals</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-mono text-xs tabular-nums ${
                  pendingRegistrations.length > 0
                    ? 'bg-warning-container text-on-warning-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {pendingRegistrations.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Sidebar Footer & Sign Out */}
        <div className="p-5 border-t border-light-outline-variant flex flex-col gap-3">
          <div className="hidden lg:flex p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex-col gap-1">
            <span className="font-label text-xs font-semibold text-light-on-surface">
              System Rules
            </span>
            <span className="font-body text-[13px] text-light-on-surface-variant">
              2-book student cap enforced across portal and manual overrides.
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="font-body text-xs text-light-on-surface-variant truncate">
              {currentUser?.name}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-light-outline-variant text-xs font-label font-semibold text-light-on-surface-variant hover:text-light-error hover:border-light-error transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Action Bar */}
        <header
          id="overview-bar"
          className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-2xl font-bold text-light-on-surface text-balance">
              {activeNav === 'register-approvals'
                ? 'Account Registration Approvals'
                : 'Library Administration'}
            </h1>
            <p className="font-body text-[13px] text-light-on-surface-variant">
              {activeNav === 'register-approvals'
                ? 'Verify pending student and librarian registrations before granting portal access.'
                : 'Manage catalog inventory, issue manual rentals, and audit circulation logs.'}
            </p>
          </div>

          {activeNav === 'register-approvals' ? (
            <div className="flex items-center gap-3">
              <StatusIndicator
                label={`${pendingRegistrations.length} Pending Review`}
                tone={pendingRegistrations.length > 0 ? 'warning' : 'success'}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSendReminders}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:text-light-primary hover:bg-light-surface-container-low font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Send Reminders</span>
              </button>
              <button
                type="button"
                onClick={() => openEditDrawer(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Add Book</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('manual-rent-section')
                    ?.scrollIntoView({ behavior: 'smooth' });
                  studentSelectRef.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Manual Rent / Return</span>
              </button>
            </div>
          )}
        </header>

        {/* Main Workspace */}
        <main className="p-6 sm:p-8 flex flex-col gap-8 max-w-[1200px]">
          {activeNav === 'register-approvals' ? (
            <>
              {/* Pending Registrations Queue */}
              <section
                id="register-approvals-section"
                aria-labelledby="register-approvals-heading"
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <UserCheck
                      className="w-5 h-5 text-light-primary shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <h2
                        id="register-approvals-heading"
                        className="font-headline text-xl font-semibold text-light-on-surface"
                      >
                        Pending Registration Requests
                      </h2>
                      <p className="font-body text-[13px] text-light-on-surface-variant">
                        Approving a student account creates their borrower record for catalog loans.
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                    {pendingRegistrations.length} awaiting decision
                  </span>
                </div>

                {approvalFeedback && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`mx-6 mt-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded font-body text-[13px] ${
                      approvalFeedback.ok
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-error-container text-light-on-error-container'
                    }`}
                  >
                    <span>{approvalFeedback.message}</span>
                    <button
                      type="button"
                      onClick={() => setApprovalFeedback(null)}
                      aria-label="Dismiss feedback"
                      className="p-0.5 rounded hover:bg-black/5"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {pendingRegistrations.length === 0 ? (
                  <div className="px-6 py-10 text-center flex flex-col items-center gap-1.5">
                    <span className="font-title text-base font-semibold text-light-on-surface">
                      No pending registration requests
                    </span>
                    <span className="font-body text-sm text-light-on-surface-variant">
                      All submitted account requests have been reviewed.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <th
                            scope="col"
                            className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                          >
                            Applicant
                          </th>
                          <th
                            scope="col"
                            className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                          >
                            Requested Role
                          </th>
                          <th
                            scope="col"
                            className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                          >
                            University ID
                          </th>
                          <th
                            scope="col"
                            className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                          >
                            Email Status
                          </th>
                          <th
                            scope="col"
                            className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                          >
                            Submitted
                          </th>
                          <th
                            scope="col"
                            className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant text-right whitespace-nowrap"
                          >
                            Decision
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant">
                        {pendingRegistrations.map((applicant) => (
                          <tr
                            key={applicant.id}
                            className="hover:bg-light-surface-container-low transition-colors duration-150"
                          >
                            <td className="py-3.5 px-5">
                              <div className="flex flex-col">
                                <span className="font-title text-sm font-semibold text-light-on-surface">
                                  {applicant.name}
                                </span>
                                <span className="font-mono text-xs text-light-on-surface-variant">
                                  {applicant.email}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-label text-xs font-semibold text-light-on-surface capitalize whitespace-nowrap">
                              {applicant.role}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                              {applicant.studentCode || '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusIndicator
                                label={applicant.emailVerified ? 'Verified' : 'Unverified'}
                                tone={applicant.emailVerified ? 'success' : 'warning'}
                              />
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                              {applicant.createdAt.slice(0, 10)}
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={!applicant.emailVerified}
                                  title={
                                    applicant.emailVerified
                                      ? 'Approve account registration'
                                      : 'Applicant must verify their email before approval'
                                  }
                                  onClick={() => handleApproveUser(applicant.id)}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                                    applicant.emailVerified
                                      ? 'bg-success-container text-on-success-container hover:bg-success hover:text-on-success'
                                      : 'bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant cursor-not-allowed opacity-60'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectUser(applicant.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container hover:bg-light-error hover:text-light-on-error font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                                >
                                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Decline</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Registered Accounts Directory */}
              <section
                aria-labelledby="accounts-directory-heading"
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
                  <h2
                    id="accounts-directory-heading"
                    className="font-headline text-xl font-semibold text-light-on-surface"
                  >
                    Account Directory
                  </h2>
                  <div className="inline-flex flex-wrap rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'approved', label: 'Approved' },
                        { id: 'rejected', label: 'Declined' },
                        { id: 'suspended', label: 'Suspended' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDirectoryFilter(tab.id)}
                        className={`px-3 py-1 rounded-sm font-label text-xs font-semibold transition-colors whitespace-nowrap ${
                          directoryFilter === tab.id
                            ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                            : 'text-light-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <th
                          scope="col"
                          className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                        >
                          User
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                        >
                          Role
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                        >
                          University ID
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                        >
                          Status
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant text-right whitespace-nowrap"
                        >
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {directoryRegistrations.map((account) => {
                        const isSelf = account.id === currentUser?.id;
                        return (
                          <tr
                            key={account.id}
                            className="hover:bg-light-surface-container-low transition-colors duration-150"
                          >
                            <td className="py-3 px-5">
                              <div className="flex flex-col">
                                <span className="font-title text-sm font-semibold text-light-on-surface">
                                  {account.name}
                                </span>
                                <span className="font-mono text-xs text-light-on-surface-variant">
                                  {account.email}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <select
                                aria-label={`Change role for ${account.name}`}
                                disabled={isSelf}
                                value={account.role}
                                onChange={(e) =>
                                  handleRoleChange(account.id, e.target.value as AppRole)
                                }
                                className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-label text-xs font-semibold text-light-on-surface disabled:opacity-60"
                              >
                                <option value="student">Student</option>
                                <option value="librarian">Librarian</option>
                                <option value="admin">Admin</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                              {account.studentCode || '—'}
                            </td>
                            <td className="py-3 px-4">
                              <StatusIndicator
                                label={getApprovalLabel(account.status)}
                                tone={getApprovalTone(account.status)}
                              />
                            </td>
                            <td className="py-3 px-5 text-right">
                              {account.status === 'approved' ? (
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  title={
                                    isSelf
                                      ? 'You cannot suspend your own account'
                                      : 'Suspend portal access'
                                  }
                                  onClick={() => handleSuspendUser(account.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:border-light-error hover:text-light-error font-label text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                >
                                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Suspend</span>
                                </button>
                              ) : account.status === 'suspended' ||
                                account.status === 'rejected' ? (
                                <button
                                  type="button"
                                  onClick={() => handleReactivateUser(account.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-success-container text-on-success-container hover:bg-success hover:text-on-success font-label text-xs font-semibold whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Reactivate</span>
                                </button>
                              ) : (
                                <span className="font-mono text-xs text-light-on-surface-variant">
                                  In queue
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <>
          {/* Quick Manual Rent & Return Panel */}
          <section
            id="manual-rent-section"
            aria-labelledby="manual-rent-heading"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 flex flex-col gap-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
              <div className="flex items-center gap-2.5">
                <ArrowLeftRight
                  className="w-5 h-5 text-light-primary shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <h2
                    id="manual-rent-heading"
                    className="font-headline text-xl font-semibold text-light-on-surface"
                  >
                    Manual Rent &amp; Return
                  </h2>
                  <p className="font-body text-[13px] text-light-on-surface-variant">
                    Issue an immediate desk loan or mark an active copy returned.
                  </p>
                </div>
              </div>

              <StatusIndicator
                label={
                  atLimit
                    ? `Active Loans: ${selectedStudentActiveCount} / ${MAX_CONCURRENT_LOANS} — Limit Reached`
                    : `Active Loans: ${selectedStudentActiveCount} / ${MAX_CONCURRENT_LOANS}`
                }
                tone={atLimit ? 'warning' : 'success'}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              {/* Student Selector */}
              <div className="md:col-span-4 flex flex-col gap-1.5">
                <label
                  htmlFor="manual-student-select"
                  className="font-label text-xs font-semibold text-light-on-surface"
                >
                  Select Student
                </label>
                <select
                  ref={studentSelectRef}
                  id="manual-student-select"
                  value={effectiveStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  {students.map((stu) => {
                    const count = getStudentActiveCount(stu.id);
                    return (
                      <option key={stu.id} value={stu.id}>
                        {stu.name} ({stu.studentCode}) — {count}/2 active
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Book Copy Selector */}
              <div className="md:col-span-4 flex flex-col gap-1.5">
                <label
                  htmlFor="manual-book-select"
                  className="font-label text-xs font-semibold text-light-on-surface"
                >
                  Select Book Copy
                </label>
                <select
                  id="manual-book-select"
                  value={effectiveBookId}
                  onChange={(e) => setSelectedBookId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  {books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title} (Copy #{book.copyCode})
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Buttons */}
              <div className="md:col-span-4 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={atLimit}
                  onClick={handleIssueManualRent}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                    atLimit
                      ? 'bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant cursor-not-allowed'
                      : 'bg-light-primary text-light-on-primary hover:bg-light-on-primary-container'
                  }`}
                >
                  Issue Manual Rent
                </button>
                <button
                  type="button"
                  onClick={handleMarkReturned}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded bg-success-container text-on-success-container hover:bg-success hover:text-on-success font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                >
                  Mark Returned
                </button>
              </div>
            </div>

            {manualFeedback && (
              <div
                role="status"
                aria-live="polite"
                className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded font-body text-[13px] ${
                  manualFeedback.ok
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                <span>{manualFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setManualFeedback(null)}
                  aria-label="Dismiss feedback"
                  className="p-0.5 rounded hover:bg-black/5"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          {/* Books Management Table */}
          <section
            id="books-management-section"
            aria-labelledby="books-mgmt-heading"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
              <h2
                id="books-mgmt-heading"
                className="font-headline text-xl font-semibold text-light-on-surface"
              >
                Books Management
              </h2>
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                {books.length} {books.length === 1 ? 'title' : 'titles'} in catalog
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Book
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Author
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      ISBN
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Copies (Avail / Total)
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {books.map((book) => {
                    const hasActiveCopiesOut = book.available < book.total;
                    const confirmingDelete = confirmDeleteBookId === book.id;
                    return (
                      <tr
                        key={book.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-150"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <BookCover
                              src={book.cover}
                              title={book.title}
                              author={book.author}
                              className="w-9 aspect-[3/4] object-cover rounded-sm border border-light-outline-variant shrink-0"
                            />
                            <span className="font-title text-sm font-semibold text-light-on-surface">
                              {book.title}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-body text-[13px] text-light-on-surface-variant whitespace-nowrap">
                          {book.author}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {book.isbn}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-light-on-surface tabular-nums whitespace-nowrap">
                          {book.available} / {book.total}
                        </td>
                        <td className="py-3 px-3">
                          <StatusIndicator
                            label={book.status}
                            tone={getToneForBookStatus(book.status)}
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditDrawer(book)}
                              className="px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                            >
                              Edit Book
                            </button>
                            {confirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBook(book.id)}
                                  className="px-2.5 py-1.5 rounded bg-light-error text-light-on-error font-label text-xs font-semibold whitespace-nowrap"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBookId(null)}
                                  className="px-2 py-1.5 rounded border border-light-outline-variant font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={hasActiveCopiesOut}
                                title={
                                  hasActiveCopiesOut
                                    ? 'All copies must be returned before deleting'
                                    : 'Delete book from catalog'
                                }
                                onClick={() => setConfirmDeleteBookId(book.id)}
                                aria-label={`Delete ${book.title}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:border-light-error hover:text-light-error font-label text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Student Rental History Table */}
          <section
            id="student-history-section"
            aria-labelledby="student-hist-heading"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
              <h2
                id="student-hist-heading"
                className="font-headline text-xl font-semibold text-light-on-surface"
              >
                Student Rental History
              </h2>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {historyRecords.length} total records
                </span>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-xs font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Student
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Book Title
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Borrowed
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Returned / Due
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedHistory.map((log) => (
                    <tr
                      key={`stu-${log.id}`}
                      className="hover:bg-light-surface-container-low transition-colors duration-150"
                    >
                      <td className="py-3 px-5">
                        <div className="flex flex-col">
                          <span className="font-title text-base font-semibold text-light-on-surface">
                            {log.studentName}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            {log.studentCode}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-body text-sm text-light-on-surface">
                        {log.bookTitle}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {log.borrowedDate}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {log.returnDate}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <StatusIndicator
                          label={log.status}
                          tone={getToneForBookStatus(log.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {historyRecords.length > HISTORY_PAGE_SIZE && (
              <div className="px-6 py-3 border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  Page {currentHistoryPage} of {totalHistoryPages} · {historyRecords.length} records
                </span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentHistoryPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container-lowest border border-light-outline-variant font-label text-xs font-semibold text-light-on-surface disabled:opacity-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={currentHistoryPage >= totalHistoryPages}
                    onClick={() =>
                      setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container-lowest border border-light-outline-variant font-label text-xs font-semibold text-light-on-surface disabled:opacity-50"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Per-Book Rental History Table */}
          <section
            id="book-history-section"
            aria-labelledby="book-hist-heading"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
              <h2
                id="book-hist-heading"
                className="font-headline text-xl font-semibold text-light-on-surface"
              >
                Book Rental History
              </h2>
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                Per-title circulation log
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Book Title &amp; ISBN
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Borrower
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Borrowed
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Returned / Due
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-5 font-label text-xs font-semibold text-light-on-surface-variant text-right whitespace-nowrap"
                    >
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedHistory.map((log) => (
                    <tr
                      key={`bk-${log.id}`}
                      className="hover:bg-light-surface-container-low transition-colors duration-150"
                    >
                      <td className="py-3 px-5">
                        <div className="flex flex-col">
                          <span className="font-title text-base font-semibold text-light-on-surface">
                            {log.bookTitle}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            ISBN {log.isbn}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col">
                          <span className="font-body text-sm text-light-on-surface">
                            {log.studentName}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            {log.studentCode}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {log.borrowedDate}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {log.returnDate}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <StatusIndicator
                          label={log.status}
                          tone={getToneForBookStatus(log.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
            </>
          )}
        </main>
      </div>

      {/* Slide-over Edit / Add Book Drawer */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/25 z-30"
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            aria-labelledby="edit-drawer-title"
            className="fixed inset-y-0 right-0 z-40 w-full max-w-96 bg-light-surface-container-lowest border-l border-light-outline-variant shadow-xl flex flex-col justify-between"
          >
            <div className="flex flex-col flex-1 overflow-y-auto">
              <header className="flex items-center justify-between px-6 py-4 border-b border-light-outline-variant">
                <h2
                  id="edit-drawer-title"
                  className="font-headline text-xl font-semibold text-light-on-surface"
                >
                  {editingBookId ? 'Edit Book' : 'Add New Book'}
                </h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close Edit Book drawer"
                  className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </header>

              <form id="edit-book-form" onSubmit={handleSaveBook} className="p-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-book-title"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Book Title
                  </label>
                  <input
                    id="edit-book-title"
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-book-author"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Author
                  </label>
                  <input
                    id="edit-book-author"
                    type="text"
                    required
                    value={formAuthor}
                    onChange={(e) => setFormAuthor(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-book-isbn"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    ISBN
                  </label>
                  <input
                    id="edit-book-isbn"
                    type="text"
                    required
                    value={formIsbn}
                    onChange={(e) => setFormIsbn(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-mono text-xs text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-book-subject"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Subject
                  </label>
                  <select
                    id="edit-book-subject"
                    value={formSubject}
                    onChange={(e) => setFormSubject(e.target.value as BookSubject)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  >
                    <option value="Computer Science">Computer Science</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Sciences">Sciences</option>
                    <option value="Humanities & Economics">Humanities &amp; Economics</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="edit-book-available"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Available
                    </label>
                    <input
                      id="edit-book-available"
                      type="number"
                      min={0}
                      required
                      value={formAvailable}
                      onChange={(e) => setFormAvailable(parseInt(e.target.value, 10) || 0)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-mono text-xs text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="edit-book-total"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Total Copies
                    </label>
                    <input
                      id="edit-book-total"
                      type="number"
                      min={1}
                      required
                      value={formTotal}
                      onChange={(e) => setFormTotal(parseInt(e.target.value, 10) || 1)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-mono text-xs text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-book-status"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Availability Status
                  </label>
                  <select
                    id="edit-book-status"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as BookStatus)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  >
                    <option value="Available">Available</option>
                    <option value="Low Stock">Low Stock</option>
                    <option value="Checked Out">Checked Out</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant">
                  <label
                    htmlFor="edit-book-cover-preset"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Book Cover
                  </label>
                  <select
                    id="edit-book-cover-preset"
                    value={customCoverMode ? '__custom__' : formCover}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomCoverMode(true);
                        if (COVER_PRESETS.some((p) => p.value === formCover)) {
                          setFormCover('');
                        }
                      } else {
                        setCustomCoverMode(false);
                        setFormCover(e.target.value);
                      }
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  >
                    {COVER_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                    <option value="__custom__">Custom Image URL (https://)</option>
                  </select>
                </div>

                {customCoverMode && (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="edit-book-cover-url"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Custom Cover Image URL (https://)
                    </label>
                    <input
                      id="edit-book-cover-url"
                      type="url"
                      value={formCover}
                      onChange={(e) => setFormCover(e.target.value)}
                      placeholder="https://example.edu/cover.jpg"
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-2 px-3 font-mono text-xs text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <BookCover
                    src={formCover || undefined}
                    title={formTitle || 'New Book'}
                    author={formAuthor || 'Athenaeum'}
                    className="w-14 aspect-[3/4] object-cover rounded-sm border border-light-outline-variant shrink-0"
                  />
                  <span className="font-body text-xs text-light-on-surface-variant">
                    Live cover preview for catalog cards.
                  </span>
                </div>
              </form>
            </div>

            <footer className="px-6 py-4 border-t border-light-outline-variant flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant font-label text-xs font-semibold hover:bg-light-surface-container-low"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="edit-book-form"
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-xs font-semibold hover:bg-light-on-primary-container"
              >
                Save Changes
              </button>
            </footer>
          </aside>
        </>
      )}
    </div>
  );
}
