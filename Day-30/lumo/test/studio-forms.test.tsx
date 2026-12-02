import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { createAppStore } from '../src/app/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionForm } from '../src/features/studio/QuestionForm';
import { questionInputFrom } from '../src/features/studio/questionInput';
import type { Course } from '../src/lib/types';

const api = vi.hoisted(() => ({ exploreCourses: vi.fn() }));
vi.mock('../src/lib/api/courses', async (original) => ({
  ...(await original<typeof import('../src/lib/api/courses')>()),
  exploreCourses: api.exploreCourses,
}));

const { ExplorePage } = await import('../src/features/explore/ExplorePage');

describe('QuestionForm', () => {
  it('shows what to fix and sends nothing when the question is incomplete', async () => {
    const onSubmit = vi.fn();
    render(
      <QuestionForm initial={questionInputFrom(null)} onSubmit={onSubmit} onCancel={() => {}} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));
    expect(screen.getByText('Mark which option is correct.')).toBeInTheDocument();
    expect(screen.getAllByText('Write this option, or remove it.')).toHaveLength(2);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the right answer and mistake notes attached to their options when one is removed', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <QuestionForm
        initial={{
          prompt: 'How many laps?',
          code: '',
          options: ['Forever', '3', '4'],
          concept: 'loop count',
          correct_index: 1,
          explanation: 'i goes 0, 1, 2.',
          mistakes: { '0': 'It stops.', '2': 'Off by one.' },
        }}
        onSubmit={onSubmit}
        onCancel={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove option A' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save question' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        options: ['3', '4'],
        correct_index: 0,
        mistakes: { '1': 'Off by one.' },
      }),
    );
  });
});

const island = (over: Partial<Course>): Course => ({
  id: over.slug ?? 'x',
  slug: 'x',
  title: 'X',
  island_name: 'X',
  guardian: 'byte',
  topic: 'code',
  level: 'beginner',
  summary: '',
  owner_id: 'o',
  status: 'live',
  version: 1,
  ai_generated: false,
  updated_at: '',
  cover_path: null,
  ...over,
});

function Where() {
  return <output data-testid="url">{useLocation().search}</output>;
}

function renderExplore(store = createAppStore()) {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/explore']}>
        <Routes>
          <Route
            path="/explore"
            element={
              <>
                <ExplorePage />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

describe('Explore', () => {
  beforeEach(() => {
    api.exploreCourses.mockReset();
    api.exploreCourses.mockImplementation(async ({ topic }: { topic?: string }) =>
      topic === 'money'
        ? { items: [], total: 0 }
        : { items: [island({ slug: 'reef', island_name: 'Code Reef' })], total: 1 },
    );
  });

  it('searches as you type, filters by topic, and "clear" really clears', async () => {
    renderExplore();
    expect(await screen.findByRole('heading', { name: 'Code Reef' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Search islands'), 'reef');
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('q=reef'));
    expect(api.exploreCourses).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'reef', topic: '', level: '', guardian: '', page: 1 }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Money' }));
    expect(await screen.findByText('No islands found')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    await new Promise((r) => setTimeout(r, 400)); // longer than the search debounce
    expect(screen.getByTestId('url')).toHaveTextContent(/^$/);
    expect(screen.getByRole('button', { name: 'All topics' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await screen.findByRole('heading', { name: 'Code Reef' })).toBeInTheDocument();
  });

  it('pages through results, says where you are, and remembers the sort', async () => {
    api.exploreCourses.mockImplementation(async ({ page = 1 }: { page?: number }) => ({
      items: Array.from({ length: page === 3 ? 1 : 6 }, (_, i) =>
        island({
          id: `p${page}-${i}`,
          slug: `isle-${page}-${i}`,
          island_name: `Isle ${page}.${i}`,
        }),
      ),
      total: 13,
    }));
    const store = renderExplore();
    expect(await screen.findByText('Showing 1–6 of 13 islands')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');

    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('Showing 7–12 of 13 islands')).toBeInTheDocument();
    expect(screen.getByTestId('url')).toHaveTextContent('page=2');
    // The page after the one shown was fetched ahead of time.
    expect(api.exploreCourses).toHaveBeenCalledWith(expect.objectContaining({ page: 3 }));

    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'newest');
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('sort=newest'));
    expect(screen.getByTestId('url')).not.toHaveTextContent('page='); // a new sort starts at page 1
    expect(store.getState().prefs.exploreSort).toBe('newest');
  });
});
