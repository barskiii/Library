import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  Calendar,
  History,
  Info,
  Library,
  LogOut,
  RotateCw,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { MAX_CONCURRENT_LOANS, MAX_LOAN_RENEWALS } from '../data/seedData';
import { BookSubject } from '../types/library';
import { BookCover } from './BookCover';
import { getToneForBookStatus, StatusIndicator } from './StatusIndicator';

const SUBJECT_FILTERS: { value: 'all' | BookSubject; label: string }[] = [
  { value: 'all', label: 'All Subjects' },
  { value: 'Computer Science', label: 'Computer Science' },
  { value: 'Mathematics', label: 'Mathematics' },
  { value: 'Sciences', label: 'Sciences' },
  { value: 'Humanities & Economics', label: 'Humanities & Economics' },
];

export function StudentPortalView() {
  const {
    currentUser,
    activeStudent,
    books,
    activeLoans,
    pendingRequests,
    waitlist,
    historyRecords,
    requestRent,
    returnStudentItem,
    renewLoan,
    joinWaitlist,
    leaveWaitlist,
    logout,
  } = useLibrary();

  const [studentTab, setStudentTab] = useState<'catalog' | 'history'>('catalog');
  const [selectedSubject, setSelectedSubject] = useState<'all' | BookSubject>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const studentLoans = useMemo(
    () => activeLoans.filter((l) => l.studentId === activeStudent.id),
    [activeLoans, activeStudent.id]
  );

  const studentPending = useMemo(
    () => pendingRequests.filter((r) => r.studentId === activeStudent.id),
    [pendingRequests, activeStudent.id]
  );

  const studentWaitlist = useMemo(
    () => waitlist.filter((w) => w.studentId === activeStudent.id),
    [waitlist, activeStudent.id]
  );

  const studentHistory = useMemo(
    () => historyRecords.filter((h) => h.studentId === activeStudent.id),
    [historyRecords, activeStudent.id]
  );

  const overdueCount = useMemo(
    () => studentLoans.filter((l) => l.overdueDays > 0).length,
    [studentLoans]
  );

  const rentalItems = useMemo(() => {
    const activeItems = studentLoans.map((l) => ({
      id: l.id,
      bookId: l.bookId,
      title: l.bookTitle,
      author: l.author,
      dueDate: l.dueDate,
      overdueDays: l.overdueDays,
      renewCount: l.renewCount ?? 0,
      state: 'Active Loan' as const,
      type: 'active' as const,
      cover: l.cover,
    }));
    const pendingItems = studentPending.map((r) => {
      const matchedBook = books.find((b) => b.id === r.bookId);
      return {
        id: r.id,
        bookId: r.bookId,
        title: r.bookTitle,
        author: matchedBook?.author ?? 'Course Reserve',
        dueDate: `Requested ${r.requestDate}`,
        overdueDays: 0,
        renewCount: 0,
        state: 'Pending Pickup' as const,
        type: 'pending' as const,
        cover: matchedBook?.cover,
      };
    });
    return [...pendingItems, ...activeItems];
  }, [studentLoans, studentPending, books]);

  const totalUsed = rentalItems.length;
  const atLimit = totalUsed >= MAX_CONCURRENT_LOANS;

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      const matchesSubject = selectedSubject === 'all' || book.subject === selectedSubject;
      const matchesStatus = selectedStatus === 'all' || book.status === selectedStatus;
      const matchesSearch =
        q === '' ||
        book.title.toLowerCase().includes(q) ||
        book.author.toLowerCase().includes(q) ||
        book.isbn.toLowerCase().includes(q);
      return matchesSubject && matchesStatus && matchesSearch;
    });
  }, [books, selectedSubject, selectedStatus, searchQuery]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedSubject('all');
    setSelectedStatus('all');
  };

  const handleRent = async (bookId: string) => {
    const res = await requestRent(bookId);
    if (res.ok && !drawerOpen) {
      setDrawerOpen(true);
    }
    setToastMessage(res.message);
  };

  const handleReturn = async (itemId: string, type: 'active' | 'pending') => {
    const res = await returnStudentItem(itemId, type);
    setToastMessage(res.message);
  };

  const handleRenew = async (loanId: string) => {
    const res = await renewLoan(loanId);
    setToastMessage(res.message);
  };

  const handleJoinWaitlist = async (bookId: string) => {
    const res = await joinWaitlist(bookId);
    if (res.ok && !drawerOpen) {
      setDrawerOpen(true);
    }
    setToastMessage(res.message);
  };

  const handleLeaveWaitlist = async (entryId: string) => {
    const res = await leaveWaitlist(entryId);
    setToastMessage(res.message);
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-page-margin py-4 flex flex-wrap items-center justify-between gap-4">
          {/* Library Logo */}
          <a
            href="#catalog"
            onClick={() => setStudentTab('catalog')}
            className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded whitespace-nowrap shrink-0"
          >
            <div className="w-10 h-10 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Library className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="font-headline text-lg font-semibold text-light-on-surface leading-tight">
                Athenaeum
              </span>
              <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                {currentUser ? `${currentUser.name} · Student Portal` : 'University Library Portal'}
              </span>
            </div>
          </a>

          {/* Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            className="relative flex items-center flex-1 max-w-lg min-w-[260px] bg-light-surface-container-low border border-light-outline-variant rounded focus-within:bg-light-surface-container-lowest focus-within:border-light-primary focus-within:ring-2 focus-within:ring-light-primary-container transition-colors duration-150"
          >
            <Search
              className="w-4 h-4 text-light-on-surface-variant ml-3.5 shrink-0"
              aria-hidden="true"
            />
            <input
              id="catalog-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (studentTab !== 'catalog') setStudentTab('catalog');
              }}
              aria-label="Search books by title, author, or ISBN"
              placeholder="Search books by title, author, or ISBN..."
              className="w-full bg-transparent border-0 py-2.5 pl-2.5 pr-10 font-body text-sm text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
            />
            <button
              type="submit"
              aria-label="Submit search"
              className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary transition-colors duration-150"
            >
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Right Status, Drawer Toggle & Sign Out */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-3 px-3.5 py-2 rounded bg-light-surface-container-low border border-light-outline-variant"
            >
              <div className="flex flex-col gap-1">
                <span className="font-label text-xs font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                  Active Loans: {totalUsed} / {MAX_CONCURRENT_LOANS} books
                </span>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span
                    className={`h-1.5 w-10 rounded-full transition-colors duration-150 ${
                      totalUsed >= 1 ? 'bg-light-primary' : 'bg-light-surface-container-high'
                    }`}
                  />
                  <span
                    className={`h-1.5 w-10 rounded-full transition-colors duration-150 ${
                      totalUsed >= 2 ? 'bg-light-primary' : 'bg-light-surface-container-high'
                    }`}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              aria-controls="my-rentals-drawer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-sm font-semibold hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>My Rentals</span>
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-light-primary-container text-light-on-primary-container font-mono text-xs tabular-nums"
              >
                {totalUsed}
              </span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant font-label text-xs font-semibold hover:bg-light-surface-container-low hover:text-light-error transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-page-margin py-8 flex flex-col lg:flex-row items-start gap-8">
        {/* Left: Filterable Book Catalog or Personal Borrowing History */}
        <main id="catalog" className="flex-1 min-w-0 w-full flex flex-col gap-6">
          {toastMessage && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between gap-3 px-4 py-2.5 rounded bg-light-primary-container text-light-on-primary-container border border-light-outline-variant font-body text-sm"
            >
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-white/40 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {overdueCount > 0 && (
            <div
              role="alert"
              className="flex items-center gap-3 px-4 py-3 rounded bg-light-error-container text-light-on-error-container border border-light-error/25 font-body text-sm"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                You have {overdueCount} overdue {overdueCount === 1 ? 'book' : 'books'}. Return overdue items before borrowing, renewing, or joining a waitlist.
              </span>
            </div>
          )}

          {/* Student Portal View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant pb-4">
            <div
              role="tablist"
              aria-label="Student portal sections"
              className="inline-flex items-center p-1 rounded bg-light-surface-container-low border border-light-outline-variant gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={studentTab === 'catalog'}
                onClick={() => setStudentTab('catalog')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                  studentTab === 'catalog'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Book Catalog</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studentTab === 'history'}
                onClick={() => setStudentTab('history')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                  studentTab === 'history'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <History className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>My Borrowing History</span>
                <span className="px-1.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-xs tabular-nums">
                  {studentHistory.length}
                </span>
              </button>
            </div>

            {studentTab === 'catalog' && (
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                Showing {filteredBooks.length} of {books.length} titles
              </span>
            )}
          </div>

          {studentTab === 'catalog' ? (
            <>
              {/* Catalog Title & Filter Bar */}
              <section aria-labelledby="catalog-heading" className="flex flex-col gap-4">
                <div>
                  <h1
                    id="catalog-heading"
                    className="font-headline text-2xl font-bold text-light-on-surface text-balance"
                  >
                    Academic Book Catalog
                  </h1>
                  <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                    Browse course reserves and core reference texts available for 14-day student loan.
                  </p>
                </div>

                {/* Filter Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div
                    className="flex flex-wrap items-center gap-2"
                    role="group"
                    aria-label="Filter by subject"
                  >
                    {SUBJECT_FILTERS.map((subj) => {
                      const active = selectedSubject === subj.value;
                      return (
                        <button
                          key={subj.value}
                          type="button"
                          onClick={() => setSelectedSubject(subj.value)}
                          className={`px-3 py-1.5 rounded-md font-label text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                            active
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low'
                          }`}
                        >
                          {subj.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="availability-filter"
                      className="font-label text-xs font-semibold text-light-on-surface-variant"
                    >
                      Availability:
                    </label>
                    <select
                      id="availability-filter"
                      value={selectedStatus}
                      onChange={(e) => setSelectedStatus(e.target.value)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-lowest py-1.5 pl-3 pr-8 font-body text-[13px] text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    >
                      <option value="all">All Statuses</option>
                      <option value="Available">Available</option>
                      <option value="Low Stock">Low Stock</option>
                      <option value="Checked Out">Checked Out</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* Book Catalog Grid */}
              <section aria-label="Book results">
                {filteredBooks.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
                    <SearchX
                      className="w-9 h-9 text-light-on-surface-variant"
                      aria-hidden="true"
                    />
                    <h2 className="font-title text-lg font-semibold text-light-on-surface">
                      No matching books found
                    </h2>
                    <p className="font-body text-sm text-light-on-surface-variant max-w-prose">
                      Try clearing your search query or switching to All Subjects.
                    </p>
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="mt-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container transition-colors duration-150"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-1 md:grid-cols-2 ${
                      drawerOpen ? 'xl:grid-cols-3' : 'xl:grid-cols-4'
                    } gap-6 items-stretch`}
                  >
                    {filteredBooks.map((book) => {
                      const alreadyRented = rentalItems.some((r) => r.bookId === book.id);
                      const alreadyWaitlisted = studentWaitlist.some(
                        (w) => w.bookId === book.id
                      );
                      const isCheckedOut =
                        book.status === 'Checked Out' || book.available <= 0;
                      const hasOverdueBlock = overdueCount > 0;

                      const copiesLabel =
                        book.available === 0
                          ? book.dueNote ?? 'Checked out'
                          : book.available === 1
                          ? '1 left'
                          : `${book.available} copies`;

                      let actionContent: React.ReactNode;
                      if (alreadyRented) {
                        actionContent = (
                          <div className="relative group w-full">
                            <button
                              type="button"
                              disabled
                              aria-describedby={`tip-${book.id}`}
                              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                            >
                              <span>Currently Borrowed</span>
                            </button>
                            <div
                              id={`tip-${book.id}`}
                              role="tooltip"
                              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 px-3 py-2 rounded bg-light-inverse-surface text-light-inverse-on-surface font-body text-[13px] shadow-md z-20 text-center"
                            >
                              This book is already in your active rentals.
                            </div>
                          </div>
                        );
                      } else if (isCheckedOut) {
                        if (alreadyWaitlisted) {
                          actionContent = (
                            <div className="relative group w-full">
                              <button
                                type="button"
                                disabled
                                aria-describedby={`tip-${book.id}`}
                                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container text-light-primary border border-light-outline-variant font-label text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                              >
                                <span>On Waitlist</span>
                              </button>
                              <div
                                id={`tip-${book.id}`}
                                role="tooltip"
                                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 px-3 py-2 rounded bg-light-inverse-surface text-light-inverse-on-surface font-body text-[13px] shadow-md z-20 text-center"
                              >
                                You are queued for this title in My Rentals.
                              </div>
                            </div>
                          );
                        } else if (hasOverdueBlock) {
                          actionContent = (
                            <div className="relative group w-full">
                              <button
                                type="button"
                                disabled
                                aria-describedby={`tip-${book.id}`}
                                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                              >
                                <span>Overdue Hold</span>
                              </button>
                              <div
                                id={`tip-${book.id}`}
                                role="tooltip"
                                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 px-3 py-2 rounded bg-light-inverse-surface text-light-inverse-on-surface font-body text-[13px] shadow-md z-20 text-center"
                              >
                                Return overdue books before joining a waitlist.
                              </div>
                            </div>
                          );
                        } else {
                          actionContent = (
                            <button
                              type="button"
                              onClick={() => handleJoinWaitlist(book.id)}
                              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-primary hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-150 font-label text-sm font-semibold whitespace-nowrap"
                            >
                              <span>Join Waitlist</span>
                            </button>
                          );
                        }
                      } else if (hasOverdueBlock || atLimit) {
                        const tooltipText = hasOverdueBlock
                          ? 'Return overdue books before requesting another loan.'
                          : '2-book maximum reached. Return a book in My Rentals to request another.';
                        actionContent = (
                          <div className="relative group w-full">
                            <button
                              type="button"
                              disabled
                              aria-describedby={`tip-${book.id}`}
                              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                            >
                              <span>{hasOverdueBlock ? 'Overdue Hold' : 'Request Rent'}</span>
                            </button>
                            <div
                              id={`tip-${book.id}`}
                              role="tooltip"
                              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 px-3 py-2 rounded bg-light-inverse-surface text-light-inverse-on-surface font-body text-[13px] shadow-md z-20 text-center"
                            >
                              {tooltipText}
                            </div>
                          </div>
                        );
                      } else {
                        actionContent = (
                          <button
                            type="button"
                            onClick={() => handleRent(book.id)}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-150 whitespace-nowrap"
                          >
                            <span>Request Rent</span>
                          </button>
                        );
                      }

                      return (
                        <article
                          key={book.id}
                          className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col justify-between gap-4 hover:border-light-primary transition-colors duration-150"
                        >
                          <div className="flex flex-col gap-3">
                            <div className="aspect-[3/4] w-full rounded bg-light-surface-container-low overflow-hidden border border-light-outline-variant">
                              <BookCover
                                src={book.cover}
                                title={book.title}
                                author={book.author}
                                className="w-full h-full object-cover"
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <StatusIndicator
                                label={book.status}
                                tone={getToneForBookStatus(book.status)}
                              />
                              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                                {copiesLabel}
                              </span>
                            </div>

                            <header className="flex flex-col gap-1">
                              <h2 className="font-title text-sm font-semibold text-light-on-surface leading-snug text-balance">
                                {book.title}
                              </h2>
                              <p className="font-body text-[13px] text-light-on-surface-variant">
                                {book.author}
                              </p>
                              <p className="font-mono text-xs text-light-on-surface-variant pt-0.5 tabular-nums">
                                ISBN {book.isbn}
                              </p>
                            </header>
                          </div>

                          <footer className="pt-3 border-t border-light-outline-variant">
                            {actionContent}
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            <section
              aria-labelledby="student-history-heading"
              className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1
                    id="student-history-heading"
                    className="font-headline text-xl font-semibold text-light-on-surface"
                  >
                    My Borrowing History
                  </h1>
                  <p className="font-body text-[13px] text-light-on-surface-variant">
                    Complete record of your past and current library loans.
                  </p>
                </div>
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {studentHistory.length}{' '}
                  {studentHistory.length === 1 ? 'record' : 'records'}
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
                        Borrowed Date
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 font-label text-xs font-semibold text-light-on-surface-variant whitespace-nowrap"
                      >
                        Returned / Due Date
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
                    {studentHistory.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-10 px-5 text-center font-body text-sm text-light-on-surface-variant"
                        >
                          No borrowing history yet. Request a book from the catalog to get started.
                        </td>
                      </tr>
                    ) : (
                      studentHistory.map((rec) => (
                        <tr
                          key={rec.id}
                          className="hover:bg-light-surface-container-low transition-colors duration-150"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex flex-col">
                              <span className="font-title text-sm font-semibold text-light-on-surface">
                                {rec.bookTitle}
                              </span>
                              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                                ISBN {rec.isbn}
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
            </section>
          )}
        </main>

        {/* Right: Collapsible My Rentals Drawer */}
        {drawerOpen && (
          <aside
            id="my-rentals-drawer"
            aria-labelledby="drawer-right-01-title"
            className="w-full lg:w-80 xl:w-96 shrink-0 lg:sticky lg:top-24 bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm flex flex-col overflow-hidden"
          >
            <header className="flex items-center justify-between px-5 py-4 border-b border-light-outline-variant">
              <div className="flex items-center gap-2.5">
                <BookmarkCheck
                  className="w-5 h-5 text-light-primary shrink-0"
                  aria-hidden="true"
                />
                <h2
                  id="drawer-right-01-title"
                  className="font-headline text-xl font-semibold text-light-on-surface"
                >
                  My Rentals
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Collapse My Rentals drawer"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-150"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <div className="p-5 flex flex-col gap-5">
              {/* 2-book maximum per student rule note */}
              <div className="flex items-start gap-3 p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                <Info
                  className="w-4 h-4 text-light-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    2-book maximum per student
                  </span>
                  <p className="font-body text-[13px] text-light-on-surface-variant text-pretty">
                    Active loans may be renewed once for 14 days if not overdue or waitlisted.
                  </p>
                </div>
              </div>

              {/* Active Rentals List */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                    Current Books
                  </span>
                  <span className="font-mono text-xs text-light-primary tabular-nums">
                    {totalUsed} of {MAX_CONCURRENT_LOANS} used
                  </span>
                </div>

                {rentalItems.length === 0 ? (
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low text-center">
                    <p className="font-body text-[13px] text-light-on-surface-variant">
                      No active rentals. Select a book from the catalog to borrow.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {rentalItems.map((item) => {
                      const canRenew =
                        item.type === 'active' &&
                        item.overdueDays === 0 &&
                        item.renewCount < MAX_LOAN_RENEWALS;

                      return (
                        <article
                          key={item.id}
                          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 flex items-start gap-3"
                        >
                          <BookCover
                            src={item.cover}
                            title={item.title}
                            author={item.author}
                            className="w-14 aspect-[3/4] object-cover rounded-sm border border-light-outline-variant shrink-0"
                          />
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-label text-xs font-semibold ${
                                  item.overdueDays > 0
                                    ? 'text-light-error'
                                    : 'text-light-primary'
                                }`}
                              >
                                {item.overdueDays > 0
                                  ? `Overdue (${item.overdueDays}d)`
                                  : item.state}
                              </span>
                              <div className="flex items-center gap-2.5">
                                {canRenew && (
                                  <button
                                    type="button"
                                    onClick={() => handleRenew(item.id)}
                                    className="inline-flex items-center gap-1 font-label text-xs font-semibold text-light-primary hover:underline"
                                  >
                                    <RotateCw className="w-3 h-3" aria-hidden="true" />
                                    <span>Renew</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleReturn(item.id, item.type)}
                                  className="font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-error underline transition-colors duration-150"
                                >
                                  {item.type === 'pending' ? 'Cancel' : 'Return'}
                                </button>
                              </div>
                            </div>
                            <h3 className="font-title text-base font-semibold text-light-on-surface leading-snug">
                              {item.title}
                            </h3>
                            <p className="font-body text-[13px] text-light-on-surface-variant">
                              {item.author}
                            </p>
                            <div className="flex items-center justify-between gap-2 pt-1 text-light-on-surface-variant">
                              <div className="flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="font-mono text-xs tabular-nums">
                                  {item.type === 'active' ? `Due ${item.dueDate}` : item.dueDate}
                                </span>
                              </div>
                              {item.type === 'active' &&
                                item.renewCount >= MAX_LOAN_RENEWALS && (
                                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                                    Renewed
                                  </span>
                                )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Waitlist Holds */}
              <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                    Waitlist Holds
                  </span>
                  <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                    {studentWaitlist.length} queued
                  </span>
                </div>

                {studentWaitlist.length === 0 ? (
                  <p className="font-body text-xs text-light-on-surface-variant">
                    No waitlist holds. Checked-out titles can be waitlisted from the catalog.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {studentWaitlist.map((entry) => (
                      <li
                        key={entry.id}
                        className="px-3 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex flex-col">
                          <span className="font-title text-xs font-semibold text-light-on-surface truncate">
                            {entry.bookTitle}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                            ISBN {entry.isbn}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleLeaveWaitlist(entry.id)}
                          className="font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-error underline shrink-0"
                        >
                          Leave
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
