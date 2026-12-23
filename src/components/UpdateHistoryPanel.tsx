import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, History, ScrollText, Trash2 } from 'lucide-react';
import {
  CHANGELOG_ENTRIES,
  normalizeReleaseVersion,
  parseReleaseNotesBullets,
  type ChangelogEntry,
  type ChangeKind,
} from '../data/changelog';
import {
  clearUpdateLogs,
  formatUpdateLogsText,
  useUpdateLogs,
  type UpdateLogLevel,
  type UpdateState,
} from '../state/updates';

interface UpdateHistoryPanelProps {
  installedVersion: string | null;
  updateState: UpdateState;
}

function kindBadgeStyle(kind: ChangeKind): { label: string; bg: string; fg: string; bd: string } {
  switch (kind) {
    case 'added':
      return {
        label: 'Added',
        bg: 'var(--badge-ok-bg)',
        fg: 'var(--badge-ok-text)',
        bd: 'var(--badge-ok-border)',
      };
    case 'fixed':
      return {
        label: 'Fixed',
        bg: 'var(--pill-blue-bg)',
        fg: 'var(--pill-blue-fg)',
        bd: 'var(--pill-blue-bd)',
      };
    default:
      return {
        label: 'Changed',
        bg: 'var(--accent-soft)',
        fg: 'var(--text-primary)',
        bd: 'var(--divider-strong)',
      };
  }
}

function levelColor(level: UpdateLogLevel): string {
  switch (level) {
    case 'ok':
      return 'var(--badge-ok-text)';
    case 'warn':
      return 'var(--accent)';
    case 'error':
      return 'var(--danger-fg)';
    default:
      return 'var(--text-muted)';
  }
}

export function UpdateHistoryPanel({ installedVersion, updateState }: UpdateHistoryPanelProps) {
  const logs = useUpdateLogs();
  const [tab, setTab] = useState<'changes' | 'logs'>('changes');
  const [copied, setCopied] = useState(false);

  const cleanInstalled = installedVersion ? normalizeReleaseVersion(installedVersion) : null;
  const availableVersion =
    updateState.phase === 'available' ||
    updateState.phase === 'downloading' ||
    updateState.phase === 'installing' ||
    updateState.phase === 'needs-permission' ||
    updateState.phase === 'restarting'
      ? normalizeReleaseVersion(updateState.version)
      : null;

  const entries = useMemo<ChangelogEntry[]>(() => {
    if (!availableVersion) return CHANGELOG_ENTRIES;
    const exists = CHANGELOG_ENTRIES.some(
      (e) => normalizeReleaseVersion(e.version) === availableVersion
    );
    if (exists) return CHANGELOG_ENTRIES;
    const remoteNotes = updateState.phase === 'available' ? updateState.notes : '';
    return [
      {
        version: availableVersion,
        date: 'Available',
        title: `Update v${availableVersion}`,
        changes:
          remoteNotes && remoteNotes.trim().length > 0
            ? parseReleaseNotesBullets(remoteNotes)
            : [{ kind: 'changed', text: 'A newer release is available on GitHub Releases.' }],
      },
      ...CHANGELOG_ENTRIES,
    ];
  }, [availableVersion, updateState]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const first = entries[0]?.version;
    if (first) initial[first] = true;
    return initial;
  });

  function toggleVersion(version: string) {
    setExpanded((prev) => ({ ...prev, [version]: !prev[version] }));
  }

  async function handleCopyLogs() {
    const text = formatUpdateLogsText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted WebViews
    }
  }

  return (
    <div style={{ borderColor: 'var(--divider)' }} className="mt-4 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-hover)' }}
          className="inline-flex items-center rounded-full border p-0.5"
          role="tablist"
          aria-label="Update details"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'changes'}
            onClick={() => setTab('changes')}
            style={
              tab === 'changes'
                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                : { color: 'var(--text-secondary)' }
            }
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition"
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>Changes ({entries.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'logs'}
            onClick={() => setTab('logs')}
            style={
              tab === 'logs'
                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                : { color: 'var(--text-secondary)' }
            }
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition"
          >
            <ScrollText className="h-3.5 w-3.5 shrink-0" />
            <span>Logs ({logs.length})</span>
          </button>
        </div>

        {tab === 'logs' && logs.length > 0 ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyLogs()}
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--text-secondary)' }}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium hover:opacity-85"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => clearUpdateLogs()}
              style={{ borderColor: 'var(--divider-strong)', color: 'var(--danger-fg)' }}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium hover:opacity-85"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        ) : null}
      </div>

      {tab === 'changes' ? (
        <div className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
          {entries.map((entry) => {
            const cleanVer = normalizeReleaseVersion(entry.version);
            const isOpen = Boolean(expanded[entry.version]);
            const isInstalled = cleanInstalled === cleanVer;
            const isAvailable = availableVersion === cleanVer;

            return (
              <div
                key={entry.version}
                style={{
                  borderColor: isAvailable ? 'var(--accent)' : 'var(--divider)',
                  backgroundColor: 'var(--surface-hover)',
                }}
                className="overflow-hidden rounded-xl border"
              >
                <button
                  type="button"
                  onClick={() => toggleVersion(entry.version)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:opacity-90"
                  aria-expanded={isOpen}
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono-num text-xs font-bold">v{cleanVer}</span>
                    {isAvailable ? (
                      <span
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--text-primary)',
                          borderColor: 'var(--accent)',
                        }}
                        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      >
                        Available
                      </span>
                    ) : isInstalled ? (
                      <span
                        style={{
                          backgroundColor: 'var(--badge-ok-bg)',
                          color: 'var(--badge-ok-text)',
                          borderColor: 'var(--badge-ok-border)',
                        }}
                        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      >
                        Installed
                      </span>
                    ) : null}
                    <span
                      style={{ color: 'var(--text-secondary)' }}
                      className="truncate text-xs font-medium"
                    >
                      {entry.title}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      style={{ color: 'var(--text-muted)' }}
                      className="hidden font-mono-num text-[10px] sm:inline"
                    >
                      {entry.date}
                    </span>
                    {isOpen ? (
                      <ChevronDown style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight style={{ color: 'var(--text-muted)' }} className="h-3.5 w-3.5" />
                    )}
                  </div>
                </button>

                {isOpen ? (
                  <div
                    style={{ borderColor: 'var(--divider)' }}
                    className="space-y-1.5 border-t px-3.5 py-2.5"
                  >
                    <div
                      style={{ color: 'var(--text-muted)' }}
                      className="font-mono-num text-[10px] sm:hidden"
                    >
                      {entry.date}
                    </div>
                    <ul className="space-y-1.5">
                      {entry.changes.map((item, idx) => {
                        const badge = kindBadgeStyle(item.kind);
                        return (
                          <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed">
                            <span
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.fg,
                                borderColor: badge.bd,
                              }}
                              className="mt-0.5 shrink-0 rounded border px-1.5 py-[1px] font-mono-num text-[9.5px] font-semibold uppercase"
                            >
                              {badge.label}
                            </span>
                            <span style={{ color: 'var(--text-secondary)' }}>{item.text}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{ borderColor: 'var(--divider)', backgroundColor: 'var(--surface-solid)' }}
          className="mt-3 max-h-72 overflow-y-auto rounded-xl border p-3"
        >
          {logs.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }} className="py-4 text-center text-xs">
              No update activity logged yet. Checks, downloads, verification, and installs appear
              here automatically.
            </p>
          ) : (
            <ul className="space-y-2 font-mono-num text-[11px] leading-relaxed">
              {logs.map((entry) => (
                <li
                  key={entry.id}
                  style={{ borderColor: 'var(--divider)' }}
                  className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b pb-1.5 last:border-b-0 last:pb-0"
                >
                  <span style={{ color: 'var(--text-muted)' }} className="shrink-0 text-[10px]">
                    {new Date(entry.ts).toLocaleString()}
                  </span>
                  <span
                    style={{ color: levelColor(entry.level) }}
                    className="shrink-0 text-[10px] font-bold uppercase"
                  >
                    [{entry.level}]
                  </span>
                  {entry.version ? (
                    <span style={{ color: 'var(--text-muted)' }} className="shrink-0 text-[10px]">
                      v{normalizeReleaseVersion(entry.version)}
                    </span>
                  ) : null}
                  <span style={{ color: 'var(--text-primary)' }} className="min-w-0 break-words">
                    {entry.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
