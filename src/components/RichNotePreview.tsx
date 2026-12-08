import { Fragment, type ReactNode } from 'react';
import type { Drama, TipTapDoc, TipTapNode } from '../lib/types';
import { platform } from '../platform';

interface RichNotePreviewProps {
  note: Drama['note'];
  clampLines?: number;
  className?: string;
}

function renderTextWithBareLinks(text: string): ReactNode {
  const regex = /(https?:\/\/[^\s]+)/g;
  const isUrl = /^https?:\/\/[^\s]+$/;
  const parts = text.split(regex);
  return parts.map((part, i) => {
    if (isUrl.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            if (platform.kind === 'tauri') {
              e.preventDefault();
              platform.openExternalUrl(part);
            }
          }}
          style={{ color: 'var(--link)' }}
          className="underline underline-offset-2 hover:opacity-80"
        >
          {part}
        </a>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function renderTipTapNode(node: TipTapNode, key: number): ReactNode {
  if (node.type === 'text') {
    let el: ReactNode = node.text || '';
    const marks = node.marks || [];
    const linkMark = marks.find((m) => m.type === 'link');
    const href = typeof linkMark?.attrs?.href === 'string' ? linkMark.attrs.href : null;

    if (marks.some((m) => m.type === 'code')) {
      el = (
        <code
          style={{ backgroundColor: 'var(--surface-hover)', color: 'var(--accent)' }}
          className="rounded px-1 py-0.5 font-mono-num text-[0.9em]"
        >
          {el}
        </code>
      );
    }
    if (marks.some((m) => m.type === 'bold')) {
      el = <strong className="font-semibold">{el}</strong>;
    }
    if (marks.some((m) => m.type === 'italic')) {
      el = <em className="italic">{el}</em>;
    }
    if (marks.some((m) => m.type === 'underline')) {
      el = <span className="underline underline-offset-2">{el}</span>;
    }
    if (marks.some((m) => m.type === 'strike')) {
      el = <span className="line-through opacity-75">{el}</span>;
    }

    if (href) {
      el = (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            if (platform.kind === 'tauri') {
              e.preventDefault();
              platform.openExternalUrl(href);
            }
          }}
          style={{ color: 'var(--link)' }}
          className="underline underline-offset-2 hover:opacity-80"
        >
          {el}
        </a>
      );
    } else if (typeof el === 'string') {
      el = renderTextWithBareLinks(el);
    }

    return <Fragment key={key}>{el}</Fragment>;
  }

  const children = (node.content || []).map((child, idx) => renderTipTapNode(child, idx));

  if (node.type === 'bulletList') {
    return (
      <ul key={key} className="list-disc pl-4">
        {children}
      </ul>
    );
  }
  if (node.type === 'listItem') {
    return <li key={key}>{children}</li>;
  }
  if (node.type === 'hardBreak') {
    return <br key={key} />;
  }

  return (
    <span key={key} className="block">
      {children}
    </span>
  );
}

export function RichNotePreview({ note, clampLines, className = '' }: RichNotePreviewProps) {
  if (!note) return null;

  const clampClass = clampLines === 2 ? 'line-clamp-2' : clampLines === 3 ? 'line-clamp-3' : '';

  if (typeof note === 'string') {
    if (!note.trim()) return null;
    return (
      <div
        style={{ color: 'var(--text-secondary)' }}
        className={`text-xs leading-relaxed break-words ${clampClass} ${className}`}
      >
        {renderTextWithBareLinks(note)}
      </div>
    );
  }

  const doc = note as TipTapDoc;
  if (!Array.isArray(doc.content) || doc.content.length === 0) return null;
  const hasText = doc.content.some((block) => (block.content?.length ?? 0) > 0 || block.text);
  if (!hasText) return null;

  return (
    <div
      style={{ color: 'var(--text-secondary)' }}
      className={`text-xs leading-relaxed break-words ${clampClass} ${className}`}
    >
      {doc.content.map((block, idx) => renderTipTapNode(block, idx))}
    </div>
  );
}
