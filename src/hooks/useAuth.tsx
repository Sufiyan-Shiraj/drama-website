import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { OWNER_EMAIL, supabase } from '../lib/supabase';
import { isTauriRuntime, platform } from '../platform';
import { subscribeTauriAuthDeepLink, takePendingTauriDeepLink } from '../platform/tauri';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isOwner: boolean;
  editorialMode: boolean;
  canEdit: boolean;
  setEditorialMode: (enabled: boolean) => void;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  completeOAuthUrl: (rawUrl: string) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const exchangedAuthCodes = new Set<string>();

function isAllowedOwner(user: User | null): boolean {
  if (!user?.email || !OWNER_EMAIL) return false;
  return user.email.toLowerCase() === OWNER_EMAIL;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [editorialMode, setEditorialMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const enforceSingleOwner = useCallback(async (nextSession: Session | null) => {
    if (nextSession?.user && !isAllowedOwner(nextSession.user)) {
      const rejectedEmail = nextSession.user.email || 'this account';
      await supabase.auth.signOut();
      setSession(null);
      setEditorialMode(false);
      setAuthError(`Access restricted: signed out ${rejectedEmail}. Only the site owner can edit.`);
      return;
    }
    if (!nextSession?.user) {
      setEditorialMode(false);
    } else {
      setAuthError(null);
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
        const { data: existing } = await supabase.auth.getSession();
        if (existing.session?.user && isAllowedOwner(existing.session.user)) {
          await enforceSingleOwner(existing.session);
          return;
        }
        setAuthError(errMsg);
        throw new Error(errMsg);
      }

      const code = query.get('code');
      if (code) {
        if (exchangedAuthCodes.has(code)) {
          const { data: existing } = await supabase.auth.getSession();
          if (existing.session?.user && isAllowedOwner(existing.session.user)) {
            await enforceSingleOwner(existing.session);
            return;
          }
        }
        exchangedAuthCodes.add(code);
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          const { data: existing } = await supabase.auth.getSession();
          if (existing.session?.user && isAllowedOwner(existing.session.user)) {
            await enforceSingleOwner(existing.session);
            return;
          }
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

    async function initAuth() {
      try {
        if (isTauriRuntime()) {
          const pendingUrl = await takePendingTauriDeepLink();
          if (pendingUrl) {
            try {
              await handleOAuthCallbackUrl(pendingUrl);
            } catch (err) {
              console.error('Pending deep-link OAuth error:', err);
            }
          }

          unlistenDeepLink = await subscribeTauriAuthDeepLink(async (url) => {
            await handleOAuthCallbackUrl(url);
          });
        }

        const { data } = await supabase.auth.getSession();
        if (mounted) {
          await enforceSingleOwner(data.session);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    initAuth();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      enforceSingleOwner(nextSession);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      unlistenDeepLink?.();
    };
  }, [enforceSingleOwner, handleOAuthCallbackUrl]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    await platform.signInWithGoogle();
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setEditorialMode(false);
    await supabase.auth.signOut();
    setSession(null);
  }, []);

  const user = session?.user ?? null;
  const isOwner = isAllowedOwner(user);
  const canEdit = isOwner && editorialMode;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        isOwner,
        editorialMode,
        canEdit,
        setEditorialMode,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        completeOAuthUrl: handleOAuthCallbackUrl,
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
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
