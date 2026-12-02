/**
 * Lumo's rich text (Day 28), the parts with no React in them: parsing the small Markdown subset into blocks, and
 * the editor's text edits. Rendering is in components/rich/RichText.tsx.
 */

export type Block =
  | { type: 'heading'; text: string }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'p'; lines: string[] };

/** Split notes into headings (`### `), bulleted and numbered lists, and paragraphs (blank lines separate them). */
export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = line.trim();
    const last = blocks.at(-1);
    const bullet = trimmed.match(/^[-*]\s+(.*)$/);
    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (!trimmed) {
      blocks.push({ type: 'p', lines: [] }); // a blank line ends the current block
    } else if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'heading', text: trimmed.slice(4) });
    } else if (bullet) {
      if (last?.type === 'ul') last.items.push(bullet[1]!);
      else blocks.push({ type: 'ul', items: [bullet[1]!] });
    } else if (numbered) {
      if (last?.type === 'ol') last.items.push(numbered[1]!);
      else blocks.push({ type: 'ol', items: [numbered[1]!] });
    } else if (last?.type === 'p' && last.lines.length) {
      last.lines.push(trimmed);
    } else {
      blocks.push({ type: 'p', lines: [trimmed] });
    }
  }
  return blocks.filter((b) => b.type !== 'p' || b.lines.length > 0);
}

export type Edit = { value: string; start: number; end: number };

/** Wrap the selection in a marker (**bold**), or insert a placeholder to type over. */
export function wrapSelection(e: Edit, marker: string, placeholder: string): Edit {
  const selected = e.value.slice(e.start, e.end) || placeholder;
  const value = e.value.slice(0, e.start) + marker + selected + marker + e.value.slice(e.end);
  const start = e.start + marker.length;
  return { value, start, end: start + selected.length };
}

/** Put a prefix on every line the selection touches ("- ", "1. ", "### "). */
export function prefixLines(e: Edit, prefix: (n: number) => string): Edit {
  const lineStart = e.value.lastIndexOf('\n', e.start - 1) + 1;
  const nextBreak = e.value.indexOf('\n', e.end);
  const lineEnd = nextBreak === -1 ? e.value.length : nextBreak;
  const lines = e.value.slice(lineStart, lineEnd).split('\n');
  const changed = lines.map(
    (line, i) => prefix(i) + line.replace(/^(\s*([-*]|\d+[.)]|###)\s+)/, ''),
  );
  const block = changed.join('\n');
  return {
    value: e.value.slice(0, lineStart) + block + e.value.slice(lineEnd),
    start: lineStart,
    end: lineStart + block.length,
  };
}

/** [selected text](https://) with the address selected, ready to paste over. */
export function insertLink(e: Edit): Edit {
  const label = e.value.slice(e.start, e.end) || 'link text';
  const before = `${e.value.slice(0, e.start)}[${label}](`;
  const value = `${before}https://)${e.value.slice(e.end)}`;
  return { value, start: before.length, end: before.length + 'https://'.length };
}
