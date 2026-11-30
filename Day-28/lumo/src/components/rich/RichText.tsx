import { Fragment, type ReactNode } from 'react';
import { parseBlocks } from '../../lib/richText';

/**
 * Lumo's rich text: a small, safe subset of Markdown, turned straight into React elements, so no HTML from a
 * lesson is ever injected into the page.
 *
 *   ### Heading        - item / * item        1. item
 *   **bold**   *italic* or _italic_   `code`   [text](https://…)
 *
 * Links work only for https:, http: and mailto:, and open in a new tab. Anything else stays plain text.
 */

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*|_[^_\n]+_)|(\[[^\]\n]+\]\([^)\s]+\))/g;
const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

function inline(text: string, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const match of text.matchAll(INLINE)) {
    const [token] = match;
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const key = `${keyPrefix}${n++}`;
    if (match[1]) {
      out.push(
        <code key={key} className="rounded bg-mist px-1.5 py-0.5 font-mono text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      out.push(<strong key={key}>{inline(token.slice(2, -2), `${key}-`)}</strong>);
    } else if (match[3]) {
      out.push(<em key={key}>{inline(token.slice(1, -1), `${key}-`)}</em>);
    } else {
      const [, label = '', href = ''] = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/) ?? [];
      out.push(
        SAFE_LINK.test(href) ? (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-violet-ink underline"
          >
            {inline(label, `${key}-`)}
          </a>
        ) : (
          <Fragment key={key}>{label}</Fragment>
        ),
      );
    }
    last = start + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ source, className = '' }: { source: string; className?: string }) {
  const blocks = parseBlocks(source);
  if (blocks.length === 0) return null;
  return (
    <div className={`flex flex-col gap-3 leading-relaxed ${className}`}>
      {blocks.map((block, i) => {
        if (block.type === 'p') {
          return (
            <p key={i} className="m-0">
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(line, `p${i}-${j}-`)}
                </Fragment>
              ))}
            </p>
          );
        }
        if (block.type === 'heading') {
          return (
            <h3 key={i} className="m-0 text-lg font-semibold">
              {inline(block.text, `h${i}-`)}
            </h3>
          );
        }
        const List = block.type;
        return (
          <List
            key={i}
            className={`m-0 flex flex-col gap-1 pl-6 ${block.type === 'ul' ? 'list-disc' : 'list-decimal'}`}
          >
            {block.items.map((item, j) => (
              <li key={j}>{inline(item, `l${i}-${j}-`)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
