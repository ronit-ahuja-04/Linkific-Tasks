import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RichText } from '../src/components/rich/RichText';
import { coverCrop } from '../src/lib/image';
import { insertLink, parseBlocks, prefixLines, wrapSelection } from '../src/lib/richText';

describe('rich text: rendering', () => {
  it('renders the subset as real elements', () => {
    render(
      <RichText
        source={
          '### Remember\n**Start**, *check*, `i++`.\n\n- one\n- two\n\n1. first\n2. second\n\n[Docs](https://developer.mozilla.org)'
        }
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Remember' })).toBeInTheDocument();
    expect(screen.getByText('Start').tagName).toBe('STRONG');
    expect(screen.getByText('check').tagName).toBe('EM');
    expect(screen.getByText('i++').tagName).toBe('CODE');
    expect(screen.getAllByRole('list')).toHaveLength(2);
    const link = screen.getByRole('link', { name: 'Docs' });
    expect(link).toHaveAttribute('href', 'https://developer.mozilla.org');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('never injects HTML, and drops unsafe links', () => {
    const { container } = render(
      <RichText source={'<img src=x onerror=alert(1)> and [click](javascript:alert(1))'} />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.textContent).toContain('click');
  });

  it('groups lines into blocks', () => {
    expect(parseBlocks('a\nb\n\nc').map((b) => b.type)).toEqual(['p', 'p']);
    expect(parseBlocks('- a\n- b\n1) c')).toEqual([
      { type: 'ul', items: ['a', 'b'] },
      { type: 'ol', items: ['c'] },
    ]);
  });
});

describe('rich text: editing', () => {
  const at = (value: string, start: number, end = start) => ({ value, start, end });

  it('wraps the selection, or inserts a placeholder to type over', () => {
    expect(wrapSelection(at('make this bold', 10, 14), '**', 'x')).toEqual({
      value: 'make this **bold**',
      start: 12,
      end: 16,
    });
    expect(wrapSelection(at('', 0), '*', 'italic text').value).toBe('*italic text*');
  });

  it('prefixes every selected line, replacing an old prefix', () => {
    const e = prefixLines(at('alpha\n- beta\ngamma', 0, 12), (n) => `${n + 1}. `);
    expect(e.value).toBe('1. alpha\n2. beta\ngamma');
  });

  it('inserts a link with the address ready to replace', () => {
    const e = insertLink(at('see docs', 4, 8));
    expect(e.value).toBe('see [docs](https://)');
    expect(e.value.slice(e.start, e.end)).toBe('https://');
  });
});

describe('cover crop', () => {
  it('centre-crops to 16:9 and never upscales', () => {
    expect(coverCrop(4000, 3000)).toEqual({
      sx: 0,
      sy: 375,
      sw: 4000,
      sh: 2250,
      width: 1280,
      height: 720,
    });
    expect(coverCrop(1080, 1920)).toMatchObject({
      sx: 0,
      sw: 1080,
      sh: 608,
      width: 1080,
      height: 608,
    });
    expect(coverCrop(800, 450)).toMatchObject({ width: 800, height: 450 });
  });
});
