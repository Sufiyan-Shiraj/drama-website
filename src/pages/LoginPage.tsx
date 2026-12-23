import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, LogOut, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { isTauriRuntime } from '../platform';

export function LoginPage() {
  useTheme();
  const { user, isOwner, loading, authError, signInWithGoogle, signOut, completeOAuthUrl } =
    useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [callbackDraft, setCallbackDraft] = useState('');
  const [completingUrl, setCompletingUrl] = useState(false);

  const isTauri = isTauriRuntime();
  const isAndroid =
    isTauri && typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

  async function handleGoogleLogin() {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to start Google sign-in');
      setSubmitting(false);
    }
  }

  async function handleManualCallback(e: React.FormEvent) {
    e.preventDefault();
    if (!callbackDraft.trim()) return;
    setLocalError(null);
    setCompletingUrl(true);
    try {
      await completeOAuthUrl(callbackDraft.trim());
      setCallbackDraft('');
      setShowManual(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not complete sign-in from URL');
    } finally {
      setCompletingUrl(false);
    }
  }

  const displayError = isOwner && user ? localError : localError || authError;

  return (
    <div
      style={{
        paddingTop: 'calc(var(--safe-top) + 1.5rem)',
        paddingBottom: 'calc(var(--safe-bottom) + 1.5rem)',
      }}
      className="theme-canvas flex min-h-screen items-center justify-center px-4"
    >
      <div
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="animate-modal-in w-full max-w-md rounded-2xl border p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--accent)' }}
              className="flex h-10 w-10 items-center justify-center rounded-xl border"
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">Drama Ranking</h1>
              <p style={{ color: 'var(--text-muted)' }} className="text-xs">
                Owner access {isTauri ? (isAndroid ? '· Android' : '· Desktop') : ''}
              </p>
            </div>
          </div>

          {isTauri || isOwner ? (
            <Link
              to="/settings"
              style={{ borderColor: 'var(--divider)', color: 'var(--text-muted)' }}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium hover:opacity-80"
            >
              <Settings className="h-3.5 w-3.5" />
              Settings
            </Link>
          ) : null}
        </div>

        {displayError ? (
          <div
            style={{
              borderColor: 'var(--danger-border)',
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-fg)',
            }}
            className="mt-4 rounded-xl border-l-2 px-3 py-2.5 text-xs"
          >
            {displayError}
          </div>
        ) : null}

        {loading ? (
          <div
            style={{ backgroundColor: 'var(--surface-hover)' }}
            className="mt-6 h-10 animate-pulse rounded-xl"
          />
        ) : isOwner && user ? (
          <div className="mt-5 space-y-4">
            <div
              style={{
                borderColor: 'var(--badge-ok-border)',
                backgroundColor: 'var(--badge-ok-bg)',
                color: 'var(--badge-ok-text)',
              }}
              className="rounded-xl border-l-2 px-3.5 py-3 text-xs"
            >
              Signed in as <span className="font-semibold">{user.email}</span>. Edit controls are
              active.
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                className="inline-flex flex-1 items-center justify-center rounded-full px-3.5 py-2 text-sm font-semibold"
              >
                Open Drama Ranking
              </Link>
              <button
                type="button"
                onClick={signOut}
                style={{ borderColor: 'var(--divider-strong)' }}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-sm hover:opacity-80"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p style={{ color: 'var(--text-secondary)' }} className="text-sm leading-relaxed">
              Sign in with the owner Google account to enable editing, reordering, and uploads.
            </p>
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2.5 rounded-full border border-black/15 bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] shadow-sm transition hover:bg-gray-50 disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              {submitting ? 'Opening Google in browser...' : 'Continue with Google'}
            </button>

            {isTauri ? (
              <div
                style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
                className="rounded-xl border p-3 text-xs"
              >
                <p style={{ color: 'var(--text-secondary)' }} className="leading-relaxed">
                  Browser login returns via{' '}
                  <code className="font-mono-num">dramaranking://auth/callback</code>. Ensure that
                  URI is allowed in Supabase Auth Redirect URLs.
                </p>

                <button
                  type="button"
                  onClick={() => setShowManual((v) => !v)}
                  style={{ color: 'var(--text-primary)' }}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold hover:opacity-80"
                >
                  {showManual ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  Didn’t bounce back? Paste redirect URL
                </button>

                {showManual ? (
                  <form onSubmit={handleManualCallback} className="mt-2.5 flex gap-2">
                    <input
                      type="url"
                      value={callbackDraft}
                      onChange={(e) => setCallbackDraft(e.target.value)}
                      placeholder="dramaranking://auth/callback?code=... or http://..."
                      style={{
                        borderColor: 'var(--divider-strong)',
                        color: 'var(--text-primary)',
                        backgroundColor: 'var(--surface-solid)',
                      }}
                      className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={completingUrl || !callbackDraft.trim()}
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      {completingUrl ? '...' : 'Apply'}
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        <div style={{ borderColor: 'var(--divider)' }} className="mt-5 border-t pt-4 text-center">
          <Link to="/" style={{ color: 'var(--text-muted)' }} className="text-xs hover:opacity-80">
            Return to Drama Ranking
          </Link>
        </div>
      </div>
    </div>
  );
}
