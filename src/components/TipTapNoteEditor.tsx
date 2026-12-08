import { useEffect, useRef, useState } from 'react';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Code,
  Italic,
  Link2,
  List,
  Strikethrough,
  Underline as UnderlineIcon,
  Unlink,
} from 'lucide-react';
import type { Drama, TipTapDoc } from '../lib/types';
import { platform } from '../platform';
import { RichNotePreview } from './RichNotePreview';

interface TipTapNoteEditorProps {
  note: Drama['note'];
  isOwner: boolean;
  onSave: (nextNote: TipTapDoc | null) => Promise<void>;
}

function normalizeInitialContent(note: Drama['note']): TipTapDoc | string {
  if (!note) return '';
  if (typeof note === 'string') return note;
  return note;
}

export function TipTapNoteEditor({ note, isOwner, onSave }: TipTapNoteEditorProps) {
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timerRef = useRef<number | null>(null);
  const lastSavedJsonRef = useRef<string>(JSON.stringify(note ?? null));

  const editor = useEditor(
    {
      editable: isOwner,
      extensions: [
        StarterKit.configure({
          heading: false,
          blockquote: false,
          codeBlock: false,
          horizontalRule: false,
        }),
        Underline,
        Link.configure({
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer',
            class: 'underline underline-offset-2 cursor-pointer',
          },
        }),
      ],
      content: normalizeInitialContent(note),
      editorProps: {
        attributes: {
          class:
            'min-h-[96px] w-full px-3 py-2.5 text-sm leading-relaxed focus:outline-none prose-note',
        },
        handleKeyDown: (_view, event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            openLinkInput();
            return true;
          }
          return false;
        },
        handleClick: (_view, _pos, event) => {
          const target = event.target as HTMLElement | null;
          const anchor = target?.closest('a');
          if (anchor && anchor.href) {
            event.preventDefault();
            platform.openExternalUrl(anchor.href);
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (!isOwner) return;
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          flushSave(ed.getJSON() as TipTapDoc);
        }, 450);
      },
      onBlur: ({ editor: ed }) => {
        if (!isOwner) return;
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        flushSave(ed.getJSON() as TipTapDoc);
      },
    },
    [isOwner]
  );

  // Sync external note changes when switching dramas
  useEffect(() => {
    if (!editor) return;
    const incomingJson = JSON.stringify(note ?? null);
    if (incomingJson !== lastSavedJsonRef.current) {
      lastSavedJsonRef.current = incomingJson;
      editor.commands.setContent(normalizeInitialContent(note), { emitUpdate: false });
    }
  }, [editor, note]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function flushSave(doc: TipTapDoc) {
    const isEmpty =
      !doc.content ||
      doc.content.every((node) => !node.content || node.content.length === 0);
    const payload = isEmpty ? null : doc;
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedJsonRef.current) return;

    lastSavedJsonRef.current = serialized;
    setSaveState('saving');
    try {
      await onSave(payload);
      setSaveState('saved');
      window.setTimeout(() => setSaveState('idle'), 1500);
    } catch {
      setSaveState('idle');
    }
  }

  function openLinkInput() {
    if (!editor) return;
    const currentHref = editor.getAttributes('link').href || '';
    setLinkUrl(currentHref);
    setLinkModalOpen((v) => !v);
  }

  function applyLink(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkModalOpen(false);
    setLinkUrl('');
  }

  if (!isOwner) {
    return (
      <div
        style={{ borderColor: 'var(--accent)', backgroundColor: 'var(--surface-hover)' }}
        className="border-l-2 p-3.5"
      >
        {note ? (
          <RichNotePreview note={note} className="text-sm leading-relaxed" />
        ) : (
          <span style={{ color: 'var(--text-muted)' }} className="text-xs italic">
            No note added.
          </span>
        )}
      </div>
    );
  }

  if (!editor) return null;

  const btnClass = (active: boolean) =>
    `rounded p-1.5 transition ${
      active
        ? 'bg-black/20 font-semibold'
        : 'opacity-75 hover:opacity-100 hover:bg-black/10'
    }`;

  return (
    <div
      style={{
        borderColor: 'var(--divider-strong)',
        backgroundColor: 'var(--surface-hover)',
        color: 'var(--text-primary)',
      }}
      className="rounded-lg border"
    >
      {/* Formatting Toolbar */}
      <div
        style={{ borderColor: 'var(--divider)' }}
        className="flex flex-wrap items-center justify-between gap-1 border-b px-2 py-1.5"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={btnClass(editor.isActive('bold'))}
            title="Bold (Ctrl/Cmd+B)"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={btnClass(editor.isActive('italic'))}
            title="Italic (Ctrl/Cmd+I)"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={btnClass(editor.isActive('underline'))}
            title="Underline (Ctrl/Cmd+U)"
          >
            <UnderlineIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={btnClass(editor.isActive('strike'))}
            title="Strikethrough"
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={btnClass(editor.isActive('code'))}
            title="Inline code"
          >
            <Code className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={btnClass(editor.isActive('bulletList'))}
            title="Bullet list"
          >
            <List className="h-3.5 w-3.5" />
          </button>

          <span style={{ backgroundColor: 'var(--divider)' }} className="mx-1 h-4 w-px" />

          <button
            type="button"
            onClick={openLinkInput}
            className={btnClass(editor.isActive('link') || linkModalOpen)}
            title="Add or edit link (Ctrl/Cmd+K)"
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          {editor.isActive('link') ? (
            <button
              type="button"
              onClick={() => editor.chain().focus().unsetLink().run()}
              className={btnClass(false)}
              title="Remove link"
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <span style={{ color: 'var(--text-muted)' }} className="font-mono-num pr-1 text-[10px]">
          {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : 'TipTap'}
        </span>
      </div>

      {linkModalOpen ? (
        <form
          onSubmit={applyLink}
          style={{ borderColor: 'var(--divider)' }}
          className="flex items-center gap-2 border-b px-2.5 py-2"
        >
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Paste URL (https://...)"
            autoFocus
            style={{
              borderColor: 'var(--divider-strong)',
              color: 'var(--text-primary)',
            }}
            className="flex-1 rounded border bg-transparent px-2 py-1 text-xs focus:outline-none"
          />
          <button
            type="submit"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            className="rounded px-2.5 py-1 text-xs font-semibold"
          >
            Set link
          </button>
        </form>
      ) : null}

      <div className="[&_a]:underline [&_a]:opacity-95 [&_ul]:list-disc [&_ul]:pl-5 [&_code]:rounded [&_code]:bg-black/15 [&_code]:px-1">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
