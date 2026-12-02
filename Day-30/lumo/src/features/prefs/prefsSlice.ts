import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ExploreSort } from '../../lib/api/courses';

/**
 * Small preferences that should survive a reload (Day 28: state persistence). Saved to localStorage by
 * `persistPrefs`; anything unreadable falls back to the defaults, so a private window or cleared storage is fine.
 */
export interface PrefsState {
  exploreSort: ExploreSort;
  /** "reduce" turns animations off even when the device hasn't asked for reduced motion. */
  motion: 'system' | 'reduce';
}

export const defaultPrefs: PrefsState = { exploreSort: 'az', motion: 'system' };
const KEY = 'lumo:prefs:v1';

const prefsSlice = createSlice({
  name: 'prefs',
  initialState: defaultPrefs,
  reducers: {
    exploreSortChosen(state, action: PayloadAction<ExploreSort>) {
      state.exploreSort = action.payload;
    },
    motionChosen(state, action: PayloadAction<PrefsState['motion']>) {
      state.motion = action.payload;
    },
  },
});

export const { exploreSortChosen, motionChosen } = prefsSlice.actions;
export default prefsSlice.reducer;

const SORTS: ExploreSort[] = ['az', 'newest', 'updated'];

/** Read saved preferences, keeping only values that are still valid. */
export function loadPrefs(): PrefsState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PrefsState>;
    return {
      exploreSort: SORTS.includes(saved.exploreSort as ExploreSort)
        ? (saved.exploreSort as ExploreSort)
        : defaultPrefs.exploreSort,
      motion: saved.motion === 'reduce' ? 'reduce' : 'system',
    };
  } catch {
    return defaultPrefs;
  }
}

export function savePrefs(prefs: PrefsState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: preferences just won't persist this time.
  }
}
