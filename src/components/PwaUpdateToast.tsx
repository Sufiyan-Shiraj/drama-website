import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { isTauriRuntime } from '../platform';

export function PwaUpdateToast() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isTauriRuntime()) return;
    const onAvailable = () => setVisible(true);
    window.addEventListener('pwa-update-available', onAvailable);
    return () => window.removeEventListener('pwa-update-available', onAvailable);
  }, []);

  if (!visible || isTauriRuntime()) return null;

  return (
    <div
      style={{
        bottom: 'calc(var(--safe-bottom) + 1rem)',
        backgroundColor: 'var(--surface-elevated)',
        borderColor: 'var(--divider-strong)',
        color: 'var(--text-primary)',
      }}
      role="status"
      className="animate-popover fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border px-4 py-2 text-xs shadow-2xl"
    >
      <span>New version ready</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
        className="inline-flex items-center gap-1 rounded-full px-3 py-1 font-semibold hover:opacity-90"
      >
        <RefreshCw className="h-3 w-3" />
        Reload
      </button>
      <button
        type="button"
        onClick={() => setVisible(false)}
        style={{ color: 'var(--text-muted)' }}
        className="rounded-full p-0.5 hover:opacity-80"
        aria-label="Dismiss update notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
