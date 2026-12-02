import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pageList } from '../../lib/pages';

/** Numbered pages with Previous / Next (icons only on narrow screens; the words stay for screen readers). */
export function Pager({
  page,
  lastPage,
  onPage,
  label = 'Pages',
}: {
  page: number;
  lastPage: number;
  onPage: (page: number) => void;
  label?: string;
}) {
  if (lastPage <= 1) return null;
  const step =
    'inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-extrabold text-violet-ink hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-center gap-2">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} className={step}>
        <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        <span className="sr-only sm:not-sr-only">Previous</span>
      </button>
      {pageList(page, lastPage).map((p, i) =>
        p === 'gap' ? (
          <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-dusk">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            aria-label={`Page ${p}`}
            aria-current={p === page ? 'page' : undefined}
            className={[
              'min-h-11 min-w-11 rounded-xl font-extrabold transition-colors',
              p === page
                ? 'bg-violet text-white'
                : 'text-ink hover:bg-violet-soft hover:text-violet-ink',
            ].join(' ')}
          >
            {p}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={() => onPage(page + 1)}
        disabled={page >= lastPage}
        className={step}
      >
        <span className="sr-only sm:not-sr-only">Next</span>
        <ChevronRight aria-hidden="true" className="h-5 w-5" />
      </button>
    </nav>
  );
}
