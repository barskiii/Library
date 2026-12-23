import {
  CheckCircle2,
  KeyRound,
  Library,
  Lock,
  Mail,
  RefreshCw,
  User,
  UserPlus,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useLibrary } from '../context/LibraryContext';

const DEMO_ACCOUNTS: {
  label: string;
  roleLabel: string;
  email: string;
  password: string;
}[] = [
  {
    label: 'Maya Lin',
    roleLabel: 'Student',
    email: 'maya.lin@athenaeum.edu',
    password: 'Athenaeum2026!',
  },
  {
    label: 'Elena Rostova',
    roleLabel: 'Librarian',
    email: 'librarian@athenaeum.edu',
    password: 'Athenaeum2026!',
  },
  {
    label: 'Arthur Pendelton',
    roleLabel: 'Admin',
    email: 'admin@athenaeum.edu',
    password: 'Athenaeum2026!',
  },
];

export function AuthView() {
  const {
    login,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
  } = useLibrary();

  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot' | 'reset'>(
    'login'
  );
  const [submitting, setSubmitting] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
    needsVerificationEmail?: string;
  } | null>(null);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<'student' | 'librarian'>('student');
  const [regStudentCode, setRegStudentCode] = useState('');

  // Email verification state
  const [verifyEmailAddress, setVerifyEmailAddress] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  // Forgot / Reset password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetPreviewCode, setResetPreviewCode] = useState<string | null>(null);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res = await login(loginEmail, loginPassword);
    if (!res.ok) {
      const needsEmailVerify = res.message.toLowerCase().includes('verify your email');
      setFeedback({
        ...res,
        needsVerificationEmail: needsEmailVerify
          ? loginEmail.trim().toLowerCase()
          : undefined,
      });
    }
    setSubmitting(false);
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res = await register({
      name: regName,
      email: regEmail,
      password: regPassword,
      role: regRole,
      studentCode: regRole === 'student' ? regStudentCode : undefined,
    });
    setFeedback({ ok: res.ok, message: res.message });
    if (res.ok && res.requiresEmailVerification) {
      setVerifyEmailAddress(res.email ?? regEmail.trim().toLowerCase());
      setVerifyCode('');
      setPreviewCode(res.previewCode ?? null);
      setRegName('');
      setRegEmail('');
      setRegPassword('');
      setRegStudentCode('');
      setMode('verify');
    }
    setSubmitting(false);
  };

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res = await verifyEmail(verifyEmailAddress, verifyCode);
    setFeedback(res);
    if (res.ok) {
      setLoginEmail(verifyEmailAddress);
      setVerifyCode('');
      setPreviewCode(null);
      setMode('login');
    }
    setSubmitting(false);
  };

  const handleResendCode = async () => {
    if (!verifyEmailAddress) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await resendVerification(verifyEmailAddress);
    setFeedback({ ok: res.ok, message: res.message });
    if (res.ok && res.previewCode) {
      setPreviewCode(res.previewCode);
    }
    setSubmitting(false);
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const normalized = forgotEmail.trim().toLowerCase();
    const res = await forgotPassword(normalized);
    setFeedback({ ok: res.ok, message: res.message });
    if (res.ok) {
      setForgotEmail(normalized);
      setResetCode('');
      setResetNewPassword('');
      setResetPreviewCode(res.previewCode ?? null);
      setMode('reset');
    }
    setSubmitting(false);
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const normalized = forgotEmail.trim().toLowerCase();
    const res = await resetPassword(normalized, resetCode, resetNewPassword);
    setFeedback(res);
    if (res.ok) {
      setLoginEmail(normalized);
      setLoginPassword('');
      setResetCode('');
      setResetNewPassword('');
      setResetPreviewCode(null);
      setMode('login');
    }
    setSubmitting(false);
  };

  const openVerificationForEmail = (email: string) => {
    setVerifyEmailAddress(email.trim().toLowerCase());
    setVerifyCode('');
    setPreviewCode(null);
    setFeedback(null);
    setMode('verify');
  };

  const fillDemo = (email: string, password: string) => {
    setMode('login');
    setLoginEmail(email);
    setLoginPassword(password);
    setFeedback(null);
  };

  return (
    <div className="min-h-screen bg-light-surface flex flex-col justify-center py-10 px-4 sm:px-page-margin">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Institutional Overview */}
        <section className="lg:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 flex flex-col justify-between gap-8">
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <Library className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-xl font-bold text-light-on-surface leading-tight">
                  Athenaeum
                </span>
                <span className="font-label text-xs font-semibold text-light-on-surface-variant">
                  University Library &amp; CMS
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h1 className="font-headline text-2xl font-bold text-light-on-surface text-balance">
                Academic Circulation &amp; Catalog Access
              </h1>
              <p className="font-body text-sm text-light-on-surface-variant text-pretty leading-relaxed">
                Sign in with your university account to browse course reserves, manage circulation requests, or administer catalog inventory.
              </p>
            </div>

            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-3">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                Access &amp; Loan Policy
              </span>
              <ul className="flex flex-col gap-2 font-body text-[13px] text-light-on-surface-variant">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>14-day standard loan term with a 2-book concurrent student cap.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                  <span>New accounts verify their university email and await Library Administration approval.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Seeded Demo Accounts */}
          <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                Seeded Accounts
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                Click to fill form
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => fillDemo(acct.email, acct.password)}
                  className="w-full text-left px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary transition-colors duration-150 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex flex-col">
                    <span className="font-title text-xs font-semibold text-light-on-surface truncate">
                      {acct.label} · {acct.roleLabel}
                    </span>
                    <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
                      {acct.email}
                    </span>
                  </div>
                  <span className="font-label text-xs font-semibold text-light-primary shrink-0">
                    Use
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Login / Register / Recovery Form */}
        <section className="lg:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-8 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-6">
            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="inline-flex items-center p-1 rounded bg-light-surface-container-low border border-light-outline-variant gap-1 w-fit"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login' || mode === 'forgot' || mode === 'reset'}
                onClick={() => {
                  setMode('login');
                  setFeedback(null);
                }}
                className={`px-4 py-2 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                  mode === 'login' || mode === 'forgot' || mode === 'reset'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register' || mode === 'verify'}
                onClick={() => {
                  setMode('register');
                  setFeedback(null);
                }}
                className={`px-4 py-2 rounded font-label text-sm font-semibold transition-colors duration-150 whitespace-nowrap ${
                  mode === 'register' || mode === 'verify'
                    ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Register Account
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                aria-live="polite"
                className={`px-4 py-3 rounded border font-body text-sm flex flex-wrap items-center justify-between gap-3 ${
                  feedback.ok
                    ? 'bg-success-container text-on-success-container border-success/20'
                    : 'bg-light-error-container text-light-on-error-container border-light-error/20'
                }`}
              >
                <span>{feedback.message}</span>
                {feedback.needsVerificationEmail && (
                  <button
                    type="button"
                    onClick={() =>
                      openVerificationForEmail(feedback.needsVerificationEmail!)
                    }
                    className="px-3 py-1 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-xs font-semibold hover:border-light-primary whitespace-nowrap"
                  >
                    Verify Email
                  </button>
                )}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                    Sign in to Athenaeum
                  </h2>
                  <p className="font-body text-sm text-light-on-surface-variant">
                    Enter your university email and password to access your portal.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="login-email"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    University Email
                  </label>
                  <div className="relative flex items-center">
                    <Mail
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="name@athenaeum.edu"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(loginEmail.trim().toLowerCase());
                        setResetPreviewCode(null);
                        setFeedback(null);
                        setMode('forgot');
                      }}
                      className="font-label text-xs font-semibold text-light-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <Lock
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors duration-150"
                >
                  <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>
            ) : mode === 'forgot' ? (
              <form onSubmit={handleForgotSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                    Reset Your Password
                  </h2>
                  <p className="font-body text-sm text-light-on-surface-variant">
                    Enter your university email address to receive a 6-digit password reset code.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="forgot-email-input"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    University Email
                  </label>
                  <div className="relative flex items-center">
                    <Mail
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="forgot-email-input"
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="name@athenaeum.edu"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors duration-150"
                >
                  <span>{submitting ? 'Sending Code...' : 'Send Reset Code'}</span>
                </button>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetPreviewCode(null);
                      setFeedback(null);
                      setMode('reset');
                    }}
                    className="font-label text-xs font-semibold text-light-primary hover:underline"
                  >
                    Already have a reset code?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setFeedback(null);
                    }}
                    className="font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            ) : mode === 'reset' ? (
              <form onSubmit={handleResetSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                    Enter Reset Code
                  </h2>
                  <p className="font-body text-sm text-light-on-surface-variant">
                    Enter the 6-digit code sent to{' '}
                    <span className="font-mono text-light-on-surface">{forgotEmail || 'your email'}</span>{' '}
                    and choose a new password.
                  </p>
                </div>

                {resetPreviewCode && (
                  <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-xs font-semibold text-light-on-surface">
                        Preview Reset Code
                      </span>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        Email delivery is in preview mode (no mail key configured).
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-sm font-bold tracking-widest text-light-primary tabular-nums">
                        {resetPreviewCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setResetCode(resetPreviewCode)}
                        className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-xs font-semibold hover:bg-light-on-primary-container whitespace-nowrap"
                      >
                        Fill Code
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reset-email-input"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    University Email
                  </label>
                  <input
                    id="reset-email-input"
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-low py-2.5 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reset-code-input"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    6-Digit Reset Code
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-code-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={resetCode}
                      onChange={(e) =>
                        setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="123456"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-mono text-base tracking-[0.25em] text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reset-new-password"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    New Password (minimum 8 characters)
                  </label>
                  <div className="relative flex items-center">
                    <Lock
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || resetCode.length !== 6 || resetNewPassword.length < 8}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors duration-150"
                >
                  <span>{submitting ? 'Resetting...' : 'Reset Password'}</span>
                </button>

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setFeedback(null);
                    }}
                    className="font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            ) : mode === 'verify' ? (
              <form onSubmit={handleVerifySubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                    Verify Your University Email
                  </h2>
                  <p className="font-body text-sm text-light-on-surface-variant">
                    Enter the 6-digit verification code issued for{' '}
                    <span className="font-mono text-light-on-surface">{verifyEmailAddress}</span>.
                  </p>
                </div>

                {previewCode && (
                  <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-xs font-semibold text-light-on-surface">
                        Preview Verification Code
                      </span>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        Email delivery is in preview mode (no mail key configured).
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-light-surface-container-lowest border border-light-outline-variant font-mono text-sm font-bold tracking-widest text-light-primary tabular-nums">
                        {previewCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setVerifyCode(previewCode)}
                        className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-xs font-semibold hover:bg-light-on-primary-container whitespace-nowrap"
                      >
                        Fill Code
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="verify-email-input"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    University Email
                  </label>
                  <input
                    id="verify-email-input"
                    type="email"
                    required
                    value={verifyEmailAddress}
                    onChange={(e) => setVerifyEmailAddress(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-low py-2.5 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="verify-code-input"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    6-Digit Verification Code
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="verify-code-input"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={verifyCode}
                      onChange={(e) =>
                        setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="123456"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-mono text-base tracking-[0.25em] text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary tabular-nums"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || verifyCode.length !== 6}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors duration-150"
                >
                  <span>{submitting ? 'Verifying...' : 'Verify Email'}</span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResendCode}
                    className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-light-primary hover:underline disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resend Verification Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setFeedback(null);
                    }}
                    className="font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-semibold text-light-on-surface">
                    Request Account Registration
                  </h2>
                  <p className="font-body text-sm text-light-on-surface-variant">
                    Verify your university email first. An administrator will then approve your account before sign-in.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="register-name"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Full Name
                    </label>
                    <div className="relative flex items-center">
                      <User
                        className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-name"
                        type="text"
                        required
                        minLength={2}
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="register-email"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      University Email
                    </label>
                    <div className="relative flex items-center">
                      <Mail
                        className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="alex.rivera@athenaeum.edu"
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="register-role"
                      className="font-label text-xs font-semibold text-light-on-surface"
                    >
                      Account Role
                    </label>
                    <select
                      id="register-role"
                      value={regRole}
                      onChange={(e) =>
                        setRegRole(e.target.value as 'student' | 'librarian')
                      }
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 px-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    >
                      <option value="student">Student</option>
                      <option value="librarian">Librarian</option>
                    </select>
                  </div>

                  {regRole === 'student' && (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="register-student-code"
                        className="font-label text-xs font-semibold text-light-on-surface"
                      >
                        Student ID (Optional)
                      </label>
                      <input
                        id="register-student-code"
                        type="text"
                        value={regStudentCode}
                        onChange={(e) => setRegStudentCode(e.target.value)}
                        placeholder="STU-2026-7410"
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 px-3 font-mono text-xs text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="register-password"
                    className="font-label text-xs font-semibold text-light-on-surface"
                  >
                    Password (minimum 8 characters)
                  </label>
                  <div className="relative flex items-center">
                    <Lock
                      className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="register-password"
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest py-2.5 pl-9 pr-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-sm font-semibold hover:bg-light-on-primary-container disabled:opacity-60 transition-colors duration-150"
                >
                  <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{submitting ? 'Submitting...' : 'Submit Registration'}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
