/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AdminCmsView } from './components/AdminCmsView';
import { AuthView } from './components/AuthView';
import { LibrarianCmsView } from './components/LibrarianCmsView';
import { StudentPortalView } from './components/StudentPortalView';
import { LibraryProvider, useLibrary } from './context/LibraryContext';

function WorkspaceContent() {
  const { currentUser, isLoading, loadError, refreshState, logout } = useLibrary();

  if (!currentUser) {
    return <AuthView />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      {loadError && (
        <div
          role="alert"
          className="bg-light-error-container text-light-on-error-container border-b border-light-outline-variant px-6 py-3 flex items-center justify-between gap-4 text-sm font-body"
        >
          <span>{loadError}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshState()}
              className="px-3 py-1 rounded bg-light-error text-light-on-error font-label text-xs font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1 rounded border border-light-error/40 text-light-on-error-container font-label text-xs font-semibold"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}
      {isLoading ? (
        <div className="flex-1 flex items-center justify-center p-12">
          <p className="font-body text-sm text-light-on-surface-variant">
            Loading library catalog...
          </p>
        </div>
      ) : (
        <>
          {currentUser.role === 'student' && <StudentPortalView />}
          {currentUser.role === 'librarian' && <LibrarianCmsView />}
          {currentUser.role === 'admin' && <AdminCmsView />}
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <LibraryProvider>
      <WorkspaceContent />
    </LibraryProvider>
  );
}
