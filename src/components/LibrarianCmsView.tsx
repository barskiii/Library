import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  GraduationCap,
  Library,
  ListOrdered,
  LogOut,
  Mail,
  Search,
  ShieldCheck,
  Undo2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { MAX_CONCURRENT_LOANS } from '../data/seedData';
import { getToneForBookStatus, StatusIndicator } from './StatusIndicator';

type NavTarget =
  | 'pending'
  | 'active'
  | 'waitlist'
  | 'student-history'
  | 'book-history';

const HISTORY_PAGE_SIZE = 10;

export function LibrarianCmsView() {
  const {
    currentUser,
    pendingRequests,
    activeLoans,
    waitlist,
    historyRecords,
    getStudentActiveCount,
    approveRequest,
    declineRequest,
    confirmLoanReturn,
    leaveWaitlist,
    sendDueReminders,
    exportHistoryCsv,
    logout,
  } = useLibrary();

  const [activeNav, setActiveNav] = useState<NavTarget>('pending');
  const [historyTab, setHistoryTab] = useState<'student' | 'book'>('student');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);

  const overdueCount = useMemo(
    () => activeLoans.filter((l) => l.overdueDays > 0).length,
    [activeLoans]
  );

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return historyRecords.filter(
      (rec) =>
        q === '' ||
        rec.studentName.toLowerCase().includes(q) ||
        rec.studentCode.toLowerCase().includes(q) ||
        rec.bookTitle.toLowerCase().includes(q) ||
        rec.isbn.toLowerCase().includes(q)
    );
  }, [historyRecords, historyQuery]);

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE)
  );
  const currentHistoryPage = Math.min(historyPage, totalHistoryPages);
  const paginatedHistory = useMemo(() => {
    const start = (currentHistoryPage - 1) * HISTORY_PAGE_SIZE;
    return filteredHistory.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredHistory, currentHistoryPage]);

  const handleNavClick = (target: NavTarget, anchorId: string) => {
    setActiveNav(target);
    if (target === 'student-history') {
      setHistoryTab('student');
    } else if (target === 'book-history') {
      setHistoryTab('book');
    }
    const el = document.getElementById(anchorId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleApprove = async (id: string) => {
    const res = await approveRequest(id);
    setFeedback(res.message);
  };

  const handleDecline = async (id: string) => {
    const res = await declineRequest(id);
    setFeedback(res.message);
  };

  const handleReturn = async (id: string) => {
    const res = await confirmLoanReturn(id);
    setFeedback(res.message);
  };

  const handleRemoveWaitlist = async (entryId: string) => {
    const res = await leaveWaitlist(entryId);
    setFeedback(res.message);
  };

  const handleSendReminders = async () => {
    const res = await sendDueReminders();
    setFeedback(res.message);
  };

  const handleExportCsv = async () => {
    const res = await exportHistoryCsv();
    setFeedback(res.message);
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
                  Circulation Desk
                </span>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container w-fit">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-label text-xs font-semibold">Role: Librarian</span>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="CMS sections" className="flex flex-row lg:flex-col flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleNavClick('pending', 'pending-requests-section')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'pending'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Rental Requests</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-mono text-xs tabular-nums">
                {pendingRequests.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('active', 'active-returns-section')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'active'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Undo2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Active &amp; Returns</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-xs tabular-nums">
                {activeLoans.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('waitlist', 'waitlist-section')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'waitlist'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ListOrdered className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Waitlist Holds</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-xs tabular-nums">
                {waitlist.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('student-history', 'history-section')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'student-history'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Student History</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('book-history', 'history-section')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                activeNav === 'book-history'
                  ? 'bg-light-primary-container text-light-on-primary-container'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Book History</span>
              </span>
            </button>
          </nav>
        </div>

        {/* Sidebar Footer Policy & Sign Out */}
        <div className="p-5 border-t border-light-outline-variant flex flex-col gap-3">
          <div className="hidden lg:flex p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex-col gap-1">
            <span className="font-label text-xs font-semibold text-light-on-surface">
              Loan Policy Active
            </span>
            <span className="font-body text-[13px] text-light-on-surface-variant">
              Max 2 concurrent books per student, 14-day term.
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

      {/* Main Workspace */}
      <main className="flex-1 min-w-0 p-6 sm:p-8 flex flex-col gap-8 max-w-[1200px]">
        {/* Top Summary Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-2xl font-bold text-light-on-surface text-balance">
              Circulation &amp; Loan Management
            </h1>
            <p className="font-body text-sm text-light-on-surface-variant text-pretty">
              Review student rent requests, confirm book returns, and audit borrowing history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-center gap-2">
              <Clock className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
              <span className="font-label text-xs font-semibold text-light-on-surface tabular-nums">
                {pendingRequests.length} Pending
              </span>
            </div>
            <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-light-error shrink-0" aria-hidden="true" />
              <span className="font-label text-xs font-semibold text-light-on-surface tabular-nums">
                {overdueCount} Overdue
              </span>
            </div>
            <button
              type="button"
              onClick={handleSendReminders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Send Due Reminders</span>
            </button>
          </div>
        </header>

        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-3 px-4 py-2.5 rounded bg-success-container text-on-success-container border border-light-outline-variant font-body text-sm"
          >
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss message"
              className="p-1 rounded hover:bg-black/5"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Section 1: Pending Rent Requests Table */}
        <section
          id="pending-requests-section"
          aria-labelledby="pending-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h2
                id="pending-heading"
                className="font-headline text-xl font-semibold text-light-on-surface"
              >
                Pending Rent Requests
              </h2>
              <StatusIndicator label="Awaiting Review" tone="warning" />
            </div>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              {pendingRequests.length}{' '}
              {pendingRequests.length === 1 ? 'request' : 'requests'}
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
                    Student
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                  >
                    Student ID
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                  >
                    Active Loans
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                  >
                    Requested Book
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                  >
                    Request Date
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
                {pendingRequests.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-5 text-center font-body text-sm text-light-on-surface-variant"
                    >
                      All pending rent requests have been processed.
                    </td>
                  </tr>
                ) : (
                  pendingRequests.map((req) => {
                    const activeCount = getStudentActiveCount(req.studentId);
                    const limitReached = activeCount >= MAX_CONCURRENT_LOANS;

                    return (
                      <tr
                        key={req.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-150"
                      >
                        <td className="py-3.5 px-5 font-title text-base font-semibold text-light-on-surface whitespace-nowrap">
                          {req.studentName}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {req.studentCode}
                        </td>
                        <td className="py-3.5 px-4">
                          {limitReached ? (
                            <StatusIndicator
                              label={`${activeCount}/${MAX_CONCURRENT_LOANS} — Limit Reached`}
                              tone="warning"
                            />
                          ) : (
                            <StatusIndicator
                              label={`${activeCount}/${MAX_CONCURRENT_LOANS}`}
                              tone="success"
                            />
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-body text-sm text-light-on-surface">
                          {req.bookTitle}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {req.requestDate}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {limitReached ? (
                              <button
                                type="button"
                                disabled
                                title="Student has reached the 2-book maximum"
                                className="px-3 py-1.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-xs font-semibold cursor-not-allowed whitespace-nowrap"
                              >
                                Approve Rent
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleApprove(req.id)}
                                className="px-3 py-1.5 rounded bg-success text-on-success font-label text-xs font-semibold hover:opacity-90 transition-opacity duration-150 whitespace-nowrap"
                              >
                                Approve Rent
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDecline(req.id)}
                              className="px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-error hover:text-light-error font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                            >
                              Decline
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Active Rentals & Returns List */}
        <section
          id="active-returns-section"
          aria-labelledby="active-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
            <h2
              id="active-heading"
              className="font-headline text-xl font-semibold text-light-on-surface"
            >
              Active Rentals &amp; Returns
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              {activeLoans.length}{' '}
              {activeLoans.length === 1 ? 'active loan' : 'active loans'}
            </span>
          </div>

          {activeLoans.length === 0 ? (
            <div className="py-8 px-6 text-center font-body text-sm text-light-on-surface-variant">
              No active rentals currently checked out.
            </div>
          ) : (
            <ul className="divide-y divide-light-outline-variant">
              {activeLoans.map((loan) => (
                <li
                  key={loan.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-light-surface-container-low transition-colors duration-150"
                >
                  <div className="flex flex-col gap-0.5 min-w-[240px]">
                    <span className="font-title text-base font-semibold text-light-on-surface">
                      {loan.bookTitle}
                    </span>
                    <span className="font-body text-[13px] text-light-on-surface-variant">
                      {loan.studentName} · {loan.studentCode}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-1.5 text-light-on-surface-variant">
                      <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        Due {loan.dueDate}
                      </span>
                    </div>

                    {loan.overdueDays > 0 ? (
                      <StatusIndicator
                        label={`Overdue (${loan.overdueDays}d)`}
                        tone="error"
                      />
                    ) : (
                      <StatusIndicator label="On Time" tone="success" />
                    )}

                    <button
                      type="button"
                      onClick={() => handleReturn(loan.id)}
                      className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-on-primary-container font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                    >
                      Confirm Return
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Section 2b: Waitlist Queue */}
        <section
          id="waitlist-section"
          aria-labelledby="waitlist-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
            <h2
              id="waitlist-heading"
              className="font-headline text-xl font-semibold text-light-on-surface"
            >
              Waitlist Queue
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              {waitlist.length} {waitlist.length === 1 ? 'hold' : 'holds'}
            </span>
          </div>

          {waitlist.length === 0 ? (
            <div className="py-8 px-6 text-center font-body text-sm text-light-on-surface-variant">
              No students are currently waiting for checked-out titles.
            </div>
          ) : (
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
                      Book Title &amp; ISBN
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Queued On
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
                  {waitlist.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex flex-col">
                          <span className="font-title text-sm font-semibold text-light-on-surface">
                            {entry.studentName}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            {entry.studentCode}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="font-body text-sm text-light-on-surface">
                            {entry.bookTitle}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            ISBN {entry.isbn}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                        {entry.createdAt.slice(0, 10)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveWaitlist(entry.id)}
                          className="px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-error hover:text-light-error font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap"
                        >
                          Remove Hold
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Section 3: Searchable History Tabs */}
        <section
          id="history-section"
          aria-labelledby="history-heading"
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <h2 id="history-heading" className="sr-only">
                Rent History
              </h2>
              <div
                role="tablist"
                aria-label="Rent history views"
                className="inline-flex items-center p-1 rounded bg-light-surface-container-low border border-light-outline-variant gap-1"
              >
                <button
                  id="tab-btn-student"
                  role="tab"
                  type="button"
                  aria-selected={historyTab === 'student'}
                  aria-controls="panel-student-history"
                  onClick={() => setHistoryTab('student')}
                  className={`px-3.5 py-1.5 rounded font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                    historyTab === 'student'
                      ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Student Rent History
                </button>
                <button
                  id="tab-btn-book"
                  role="tab"
                  type="button"
                  aria-selected={historyTab === 'book'}
                  aria-controls="panel-book-history"
                  onClick={() => setHistoryTab('book')}
                  className={`px-3.5 py-1.5 rounded font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                    historyTab === 'book'
                      ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Book Rent History
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <div className="relative flex items-center flex-1 sm:w-72 bg-light-surface-container-low border border-light-outline-variant rounded focus-within:bg-light-surface-container-lowest focus-within:border-light-primary transition-colors duration-150">
                <Search
                  className="w-4 h-4 text-light-on-surface-variant ml-3 shrink-0"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={historyQuery}
                  onChange={(e) => {
                    setHistoryQuery(e.target.value);
                    setHistoryPage(1);
                  }}
                  aria-label="Search rent history"
                  placeholder="Search student, ID, or book..."
                  className="w-full bg-transparent border-0 py-2 pl-2 pr-3 font-body text-[13px] text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
                />
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low font-label text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {historyTab === 'student' ? (
            <div
              id="panel-student-history"
              role="tabpanel"
              aria-labelledby="tab-btn-student"
              className="overflow-x-auto"
            >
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
                      Borrowed Date
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Return Date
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
                  {paginatedHistory.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 px-5 text-center font-body text-sm text-light-on-surface-variant"
                      >
                        No history records match your search.
                      </td>
                    </tr>
                  ) : (
                    paginatedHistory.map((rec) => (
                      <tr
                        key={rec.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-150"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex flex-col">
                            <span className="font-title text-base font-semibold text-light-on-surface">
                              {rec.studentName}
                            </span>
                            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                              {rec.studentCode}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-body text-sm text-light-on-surface">
                          {rec.bookTitle}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {rec.borrowedDate}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {rec.returnDate}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <StatusIndicator
                            label={rec.status}
                            tone={getToneForBookStatus(rec.status)}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div
              id="panel-book-history"
              role="tabpanel"
              aria-labelledby="tab-btn-book"
              className="overflow-x-auto"
            >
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
                      Borrowed Date
                    </th>
                    <th
                      scope="col"
                      className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                    >
                      Return Date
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
                  {paginatedHistory.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 px-5 text-center font-body text-sm text-light-on-surface-variant"
                      >
                        No history records match your search.
                      </td>
                    </tr>
                  ) : (
                    paginatedHistory.map((rec) => (
                      <tr
                        key={rec.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-150"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex flex-col">
                            <span className="font-title text-base font-semibold text-light-on-surface">
                              {rec.bookTitle}
                            </span>
                            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                              ISBN {rec.isbn}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col">
                            <span className="font-body text-sm text-light-on-surface">
                              {rec.studentName}
                            </span>
                            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                              {rec.studentCode}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {rec.borrowedDate}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {rec.returnDate}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <StatusIndicator
                            label={rec.status}
                            tone={getToneForBookStatus(rec.status)}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {filteredHistory.length > HISTORY_PAGE_SIZE && (
            <div className="px-6 py-3 border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                Page {currentHistoryPage} of {totalHistoryPages} · {filteredHistory.length} records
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
      </main>
    </div>
  );
}
