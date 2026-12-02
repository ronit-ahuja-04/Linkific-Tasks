import {
  Bold,
  Code,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  type LucideIcon,
} from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { insertLink, prefixLines, wrapSelection, type Edit } from '../../lib/richText';
import { RichText } from './RichText';

const TOOLS: { label: string; keys?: string; icon: LucideIcon; apply: (e: Edit) => Edit }[] = [
  { label: 'Bold', keys: 'b', icon: Bold, apply: (e) => wrapSelection(e, '**', 'bold text') },
  { label: 'Italic', keys: 'i', icon: Italic, apply: (e) => wrapSelection(e, '*', 'italic text') },
  { label: 'Code', icon: Code, apply: (e) => wrapSelection(e, '`', 'code') },
  { label: 'Heading', icon: Heading3, apply: (e) => prefixLines(e, () => '### ') },
  { label: 'Bulleted list', icon: List, apply: (e) => prefixLines(e, () => '- ') },
  { label: 'Numbered list', icon: ListOrdered, apply: (e) => prefixLines(e, (n) => `${n + 1}. `) },
  { label: 'Link', keys: 'k', icon: Link2, apply: insertLink },
];

/**
 * A rich-text editor for lesson notes (Day 28): a toolbar and keyboard shortcuts that write Lumo's small Markdown
 * subset, and a Preview tab that shows exactly what learners will see (rendered by <RichText>, never as HTML).
 */
export function RichTextEditor({
  label,
  value,
  onChange,
  maxLength,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  hint?: string;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');

  const apply = (tool: (e: Edit) => Edit) => {
    const el = area.current;
    if (!el) return;
    const next = tool({ value, start: el.selectionStart, end: el.selectionEnd });
    if (next.value.length > maxLength) return;
    onChange(next.value);
    // Put the cursor back after React re-renders the new text.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const tool = TOOLS.find((t) => t.keys === e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      apply(tool.apply);
    }
  };

  const tabClass = (active: boolean) =>
    `min-h-9 rounded-lg px-3 text-sm font-extrabold ${active ? 'bg-white text-ink shadow-sm' : 'text-dusk hover:text-ink'}`;

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-extrabold">
        {label}
      </span>
      <div className="overflow-hidden rounded-2xl border-2 border-line-strong focus-within:border-violet">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-line bg-mist px-2 py-1.5">
          <div role="tablist" aria-labelledby={`${id}-label`} className="flex gap-1">
            <button
              type="button"
              role="tab"
              id={`${id}-write-tab`}
              aria-controls={`${id}-write`}
              aria-selected={tab === 'write'}
              onClick={() => setTab('write')}
              className={tabClass(tab === 'write')}
            >
              Write
            </button>
            <button
              type="button"
              role="tab"
              id={`${id}-preview-tab`}
              aria-controls={`${id}-preview`}
              aria-selected={tab === 'preview'}
              onClick={() => setTab('preview')}
              className={tabClass(tab === 'preview')}
            >
              Preview
            </button>
          </div>
          {tab === 'write' && (
            <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5">
              {TOOLS.map(({ label: name, keys, icon: Icon, apply: tool }) => (
                <button
                  key={name}
                  type="button"
                  title={keys ? `${name} (⌘/Ctrl+${keys.toUpperCase()})` : name}
                  aria-label={name}
                  onClick={() => apply(tool)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-dusk hover:bg-white hover:text-ink"
                >
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </button>
              ))}
            </div>
          )}
        </div>
        {tab === 'write' ? (
          <div id={`${id}-write`} role="tabpanel" aria-labelledby={`${id}-write-tab`}>
            <textarea
              ref={area}
              aria-labelledby={`${id}-label`}
              aria-describedby={hint ? `${id}-hint` : undefined}
              value={value}
              maxLength={maxLength}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              rows={8}
              className="block w-full resize-y border-0 bg-white px-4 py-3 font-mono text-sm text-ink focus:outline-none"
            />
          </div>
        ) : (
          <div
            id={`${id}-preview`}
            role="tabpanel"
            aria-labelledby={`${id}-preview-tab`}
            tabIndex={0}
            className="min-h-40 bg-white px-4 py-3"
          >
            {value.trim() ? (
              <RichText source={value} />
            ) : (
              <p className="m-0 text-dusk">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
      <div className="flex justify-between gap-3 text-sm text-dusk">
        <span id={`${id}-hint`}>{hint}</span>
        <span aria-live="polite">
          {value.length.toLocaleString()} / {maxLength.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
