import { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  buildNotionImportPreview,
  exportDramasToCsv,
  exportFullBackupZip,
  parseNotionImportFile,
  readBackupFile,
  type FullBackupPayload,
  type NotionImportPreview,
} from '../lib/exportImport';
import type {
  BannerSetting,
  Drama,
  DramaOption,
  PropertyDef,
  SavedView,
} from '../lib/types';
import { platform } from '../platform';

interface DataTransferModalProps {
  allDramas: Drama[];
  filteredDramas: Drama[];
  properties: PropertyDef[];
  options: DramaOption[];
  views: SavedView[];
  banner: BannerSetting | null;
  visibleColumns: string[];
  onApplyNotionImport: (preview: NotionImportPreview) => Promise<void>;
  onRestoreBackup: (
    payload: FullBackupPayload,
    imageFiles: Map<string, Blob>
  ) => Promise<void>;
  onClose: () => void;
}

export function DataTransferModal({
  allDramas,
  filteredDramas,
  properties,
  options,
  views,
  banner,
  visibleColumns,
  onApplyNotionImport,
  onRestoreBackup,
  onClose,
}: DataTransferModalProps) {
  const [tab, setTab] = useState<'export' | 'notion' | 'restore'>('export');
  const [csvScope, setCsvScope] = useState<'all' | 'filtered'>('all');
  const [csvCols, setCsvCols] = useState<'visible' | 'all'>('all');

  const [notionPreview, setNotionPreview] = useState<NotionImportPreview | null>(null);
  const [backupPreview, setBackupPreview] = useState<{
    payload: FullBackupPayload;
    imageFiles: Map<string, Blob>;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
    function onCloseOverlay(e: Event) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('drama-close-overlay', onCloseOverlay, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('drama-close-overlay', onCloseOverlay, true);
    };
  }, [onClose]);

  async function handleExportCsv() {
    setErrMsg(null);
    setStatusMsg(null);
    const list = csvScope === 'all' ? allDramas : filteredDramas;
    const cols =
      csvCols === 'visible'
        ? visibleColumns
        : properties.map((p) => p.key);
    const csv = exportDramasToCsv(list, properties, cols);
    const stamp = new Date().toISOString().slice(0, 10);
    await platform.saveFile(`drama-ranking-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    setStatusMsg(`Exported ${list.length} dramas to CSV.`);
  }

  async function handleExportAllZip() {
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const payload: FullBackupPayload = {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        dramas: allDramas,
        options,
        properties,
        views,
        settings: { banner },
      };
      const blob = await exportFullBackupZip(payload);
      const stamp = new Date().toISOString().slice(0, 10);
      await platform.saveFile(`drama-ranking-backup-${stamp}.zip`, blob, 'application/zip');
      setStatusMsg(`Exported full backup (${allDramas.length} dramas + images).`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Backup export failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickNotionFile() {
    setErrMsg(null);
    setStatusMsg(null);
    const file = await platform.pickFile('.csv,.zip,text/csv,application/zip');
    if (!file) return;
    setBusy(true);
    try {
      const rows = await parseNotionImportFile(file);
      const preview = buildNotionImportPreview(rows, allDramas, properties, options);
      setNotionPreview(preview);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to parse Notion export');
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyNotion() {
    if (!notionPreview) return;
    setBusy(true);
    setErrMsg(null);
    try {
      await onApplyNotionImport(notionPreview);
      setStatusMsg(
        `Imported ${notionPreview.toAdd.length} added, ${notionPreview.toUpdate.length} updated.`
      );
      setNotionPreview(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickBackupFile() {
    setErrMsg(null);
    setStatusMsg(null);
    const file = await platform.pickFile('.json,.zip,application/json,application/zip');
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await readBackupFile(file);
      setBackupPreview(parsed);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Invalid backup file');
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyBackup() {
    if (!backupPreview) return;
    setBusy(true);
    setErrMsg(null);
    try {
      await onRestoreBackup(backupPreview.payload, backupPreview.imageFiles);
      setStatusMsg(
        `Restored ${backupPreview.payload.dramas.length} dramas and ${backupPreview.payload.options.length} options.`
      );
      setBackupPreview(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        paddingTop: 'calc(var(--safe-top) + 1rem)',
        paddingBottom: 'calc(var(--safe-bottom) + 1rem)',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import and export data"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--divider-strong)',
          color: 'var(--text-primary)',
        }}
        className="animate-modal-in flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="flex items-center justify-between border-b px-5 py-3.5"
        >
          <h2 className="font-display text-lg font-bold">Import &amp; Export</h2>
          <button type="button" onClick={onClose} style={{ color: 'var(--text-muted)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{ borderColor: 'var(--divider)' }}
          className="flex flex-wrap gap-2 border-b px-5 py-2.5"
        >
          {(
            [
              { id: 'export', label: 'Export CSV & Backup' },
              { id: 'notion', label: 'Import Notion (CSV / ZIP)' },
              { id: 'restore', label: 'Restore JSON Backup' },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrMsg(null);
                  setStatusMsg(null);
                }}
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                    : { color: 'var(--text-secondary)', borderColor: 'var(--divider)' }
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  active ? 'border-transparent' : ''
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errMsg ? (
            <div
              style={{
                borderColor: 'var(--danger-border)',
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-fg)',
              }}
              className="border-l-2 px-3 py-2 text-xs"
            >
              {errMsg}
            </div>
          ) : null}
          {statusMsg ? (
            <div
              style={{
                borderColor: 'var(--badge-ok-border)',
                backgroundColor: 'var(--badge-ok-bg)',
                color: 'var(--badge-ok-text)',
              }}
              className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          ) : null}

          {tab === 'export' ? (
            <div className="space-y-5">
              {/* CSV Export */}
              <div
                style={{ borderColor: 'var(--divider)' }}
                className="space-y-3 rounded-xl border p-4"
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold">
                  <FileSpreadsheet style={{ color: 'var(--accent)' }} className="h-4 w-4" />
                  <span>Export CSV (Notion-compatible headers)</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div
                      style={{ color: 'var(--text-muted)' }}
                      className="mb-1 text-[11px] font-medium"
                    >
                      Rows
                    </div>
                    <div
                      style={{ borderColor: 'var(--divider)' }}
                      className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                    >
                      <button
                        type="button"
                        onClick={() => setCsvScope('all')}
                        style={
                          csvScope === 'all'
                            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--text-secondary)' }
                        }
                        className="rounded-lg py-1 text-xs font-medium"
                      >
                        All ({allDramas.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCsvScope('filtered')}
                        style={
                          csvScope === 'filtered'
                            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--text-secondary)' }
                        }
                        className="rounded-lg py-1 text-xs font-medium"
                      >
                        Filtered ({filteredDramas.length})
                      </button>
                    </div>
                  </div>

                  <div>
                    <div
                      style={{ color: 'var(--text-muted)' }}
                      className="mb-1 text-[11px] font-medium"
                    >
                      Columns
                    </div>
                    <div
                      style={{ borderColor: 'var(--divider)' }}
                      className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                    >
                      <button
                        type="button"
                        onClick={() => setCsvCols('all')}
                        style={
                          csvCols === 'all'
                            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--text-secondary)' }
                        }
                        className="rounded-lg py-1 text-xs font-medium"
                      >
                        All ({properties.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCsvCols('visible')}
                        style={
                          csvCols === 'visible'
                            ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--text-secondary)' }
                        }
                        className="rounded-lg py-1 text-xs font-medium"
                      >
                        Visible ({visibleColumns.length})
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </button>
              </div>

              {/* Full JSON + Images ZIP Backup */}
              <div
                style={{ borderColor: 'var(--divider)' }}
                className="space-y-2.5 rounded-xl border p-4"
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold">
                  <Archive style={{ color: 'var(--accent)' }} className="h-4 w-4" />
                  <span>Export Everything (JSON + Images ZIP)</span>
                </div>
                <p style={{ color: 'var(--text-secondary)' }} className="text-xs">
                  Creates a full backup archive containing all dramas, options, custom properties,
                  saved views, banner settings, and cover image files.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleExportAllZip}
                  style={{
                    borderColor: 'var(--divider-strong)',
                    color: 'var(--text-primary)',
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold hover:opacity-85 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busy ? 'Bundling ZIP...' : 'Export everything (.zip)'}
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'notion' ? (
            <div className="space-y-4">
              <p style={{ color: 'var(--text-secondary)' }} className="text-xs leading-relaxed">
                Upload a Notion CSV or full Notion export ZIP. Matches dramas by title—adds new
                titles, updates changed fields, creates missing options, and never deletes existing
                dramas.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={handlePickNotionFile}
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {busy ? 'Parsing...' : 'Select Notion CSV or ZIP'}
              </button>

              {notionPreview ? (
                <div
                  style={{ borderColor: 'var(--divider-strong)' }}
                  className="space-y-3 rounded-xl border p-4"
                >
                  <div className="flex flex-wrap gap-3 font-mono-num text-xs">
                    <span className="text-emerald-400">
                      +{notionPreview.toAdd.length} to add
                    </span>
                    <span className="text-amber-300">
                      ~{notionPreview.toUpdate.length} to update
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {notionPreview.unchangedCount} unchanged
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      +{notionPreview.newOptions.length} new options
                    </span>
                  </div>

                  {notionPreview.toAdd.length > 0 ? (
                    <div>
                      <div
                        style={{ color: 'var(--text-muted)' }}
                        className="mb-1 text-[11px] font-semibold uppercase"
                      >
                        New dramas
                      </div>
                      <ul className="max-h-28 space-y-1 overflow-y-auto text-xs">
                        {notionPreview.toAdd.map((d) => (
                          <li key={d.id}>+ {d.title}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {notionPreview.toUpdate.length > 0 ? (
                    <div>
                      <div
                        style={{ color: 'var(--text-muted)' }}
                        className="mb-1 text-[11px] font-semibold uppercase"
                      >
                        Updates
                      </div>
                      <ul className="max-h-36 space-y-1 overflow-y-auto text-xs">
                        {notionPreview.toUpdate.map((u) => (
                          <li key={u.existingId}>
                            <span className="font-medium">{u.title}</span>:{' '}
                            <span style={{ color: 'var(--text-muted)' }}>
                              {u.changedFields.join(', ')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={
                      busy ||
                      (notionPreview.toAdd.length === 0 &&
                        notionPreview.toUpdate.length === 0 &&
                        notionPreview.newOptions.length === 0)
                    }
                    onClick={handleApplyNotion}
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy ? 'Applying...' : 'Apply Import'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'restore' ? (
            <div className="space-y-4">
              <p style={{ color: 'var(--text-secondary)' }} className="text-xs leading-relaxed">
                Restore from a previously exported <code>backup.json</code> or full{' '}
                <code>.zip</code> archive.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={handlePickBackupFile}
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {busy ? 'Reading...' : 'Select Backup (.zip or .json)'}
              </button>

              {backupPreview ? (
                <div
                  style={{ borderColor: 'var(--divider-strong)' }}
                  className="space-y-3 rounded-xl border p-4 text-xs"
                >
                  <div className="font-semibold">Backup preview</div>
                  <ul className="space-y-1 font-mono-num">
                    <li>Dramas: {backupPreview.payload.dramas?.length || 0}</li>
                    <li>Options: {backupPreview.payload.options?.length || 0}</li>
                    <li>Properties: {backupPreview.payload.properties?.length || 0}</li>
                    <li>Views: {backupPreview.payload.views?.length || 0}</li>
                    <li>Bundled images: {backupPreview.imageFiles.size}</li>
                  </ul>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApplyBackup}
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    className="rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy ? 'Restoring...' : 'Restore Backup'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
