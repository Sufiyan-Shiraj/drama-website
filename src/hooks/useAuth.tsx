import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { OWNER_EMAIL, supabase } from '../lib/supabase';
import { isTauriRuntime, platform } from '../platform';
import { subscribeTauriAuthDeepLink, takePendingTauriDeepLink } from '../platform/tauri';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isOwner: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  completeOAuthUrl: (rawUrl: string) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isAllowedOwner(user: User | null): boolean {
  if (!user?.email || !OWNER_EMAIL) return false;
  return user.email.toLowerCase() === OWNER_EMAIL;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const enforceSingleOwner = useCallback(async (nextSession: Session | null) => {
    if (nextSession?.user && !isAllowedOwner(nextSession.user)) {
      const rejectedEmail = nextSession.user.email || 'this account';
      await supabase.auth.signOut();
      setSession(null);
      setAuthError(`Access restricted: signed out ${rejectedEmail}. Only the site owner can edit.`);
      return;
    }
    setSession(nextSession);
  }, []);

  const handleOAuthCallbackUrl = useCallback(
    async (rawUrl: string) => {
      const parsed = new URL(rawUrl.trim());
      const query = parsed.searchParams;
      const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
      const errMsg =
        query.get('error_description') ||
        query.get('error') ||
        hash.get('error_description') ||
        hash.get('error');
      if (errMsg) {
        setAuthError(errMsg);
        throw new Error(errMsg);
      }

      const code = query.get('code');
      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setAuthError(error.message);
          throw error;
        }
        await enforceSingleOwner(data.session);
        return;
      }

      const accessToken = hash.get('access_token');
      const refreshToken = hash.get('refresh_token');
      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          setAuthError(error.message);
          throw error;
        }
        await enforceSingleOwner(data.session);
        return;
      }

      throw new Error('No authorization code or session tokens found in callback URL.');
    },
    [enforceSingleOwner]
  );

  useEffect(() => {
    let mounted = true;
    let unlistenDeepLink: (() => void) | null = null;

    const params = new URLSearchParams(window.location.search);
    const errDesc = params.get('error_description') || params.get('error');
    if (errDesc) {
      setAuthError(errDesc);
    }

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
      }
      enforceSingleOwner(data.session).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      enforceSingleOwner(nextSession).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    if (isTauriRuntime()) {
      takePendingTauriDeepLink()
        .then((pendingUrl) => {
          if (pendingUrl && mounted) {
            return handleOAuthCallbackUrl(pendingUrl);
          }
          return undefined;
        })
        .catch((err) => {
          if (mounted) {
            setAuthError(err instanceof Error ? err.message : 'OAuth callback parse failed');
          }
        });

      subscribeTauriAuthDeepLink(async (url) => {
        if (!mounted) return;
        try {
          await handleOAuthCallbackUrl(url);
        } catch (err) {
          if (mounted) {
            setAuthError(err instanceof Error ? err.message : 'OAuth callback parse failed');
          }
        }
      }).then((unlisten) => {
        if (mounted) {
          unlistenDeepLink = unlisten;
        } else {
          unlisten();
        }
      });
    }

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      unlistenDeepLink?.();
    };
  }, [enforceSingleOwner, handleOAuthCallbackUrl]);

  async function signInWithGoogle() {
    setAuthError(null);
    await platform.signInWithGoogle();
  }

  async function signOut() {
    setAuthError(null);
    await supabase.auth.signOut();
    setSession(null);
  }

  async function completeOAuthUrl(rawUrl: string) {
    setAuthError(null);
    await handleOAuthCallbackUrl(rawUrl);
  }

  const user = session?.user ?? null;
  const isOwner = isAllowedOwner(user);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        isOwner,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        completeOAuthUrl,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
