import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { PwaUpdateToast } from './components/PwaUpdateToast';
import { UpdatePromptModal } from './components/UpdatePromptModal';
import { AuthProvider } from './hooks/useAuth';
import { DramaStoreProvider } from './hooks/useDramaStore';
import { HomePage } from './pages/HomePage';

const DramaDetailPage = lazy(() =>
  import('./pages/DramaDetailPage').then((m) => ({ default: m.DramaDetailPage }))
);
const JourneyPage = lazy(() =>
  import('./pages/JourneyPage').then((m) => ({ default: m.JourneyPage }))
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="theme-canvas flex min-h-screen items-center justify-center">
      <div
        style={{ color: 'var(--text-muted)' }}
        className="font-mono-num text-xs uppercase tracking-[0.2em]"
      >
        Loading...
      </div>
    </div>
  );
}

function GlobalShortcutsAndBack() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const win = window as unknown as { __handleNativeBack?: () => 'handled' | 'exit' };
    win.__handleNativeBack = () => {
      const closeEvt = new CustomEvent('drama-close-overlay', { cancelable: true });
      const notCancelled = window.dispatchEvent(closeEvt);
      if (!notCancelled) {
        return 'handled';
      }
      if (location.pathname !== '/') {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) {
          navigate(-1);
        } else {
          navigate('/', { replace: true });
        }
        return 'handled';
      }
      return 'exit';
    };
    return () => {
      delete win.__handleNativeBack;
    };
  }, [location.pathname, navigate]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (inEditable) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === ',' || e.code === 'Comma')) {
        e.preventDefault();
        navigate('/settings');
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 's'
      ) {
        e.preventDefault();
        navigate('/settings');
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        navigate('/login');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  return null;
}

export function App() {
  return (
    <AuthProvider>
      <DramaStoreProvider>
        <BrowserRouter>
          <GlobalShortcutsAndBack />
          <UpdatePromptModal />
          <PwaUpdateToast />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/journey" element={<JourneyPage />} />
              <Route path="/drama/:id" element={<DramaDetailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </DramaStoreProvider>
    </AuthProvider>
  );
}
