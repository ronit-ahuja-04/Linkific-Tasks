import { configureStore } from '@reduxjs/toolkit';
import auth, { type AuthState } from '../features/auth/authSlice';
import prefs, { defaultPrefs, savePrefs, type PrefsState } from '../features/prefs/prefsSlice';
import toast from '../features/toast/toastSlice';
import { api } from './api';

const initialAuth: AuthState = {
  status: 'checking',
  profile: null,
  busy: false,
  error: null,
  notice: null,
};

export function createAppStore(preloaded?: { auth?: Partial<AuthState>; prefs?: PrefsState }) {
  return configureStore({
    reducer: { auth, toast, prefs, [api.reducerPath]: api.reducer },
    middleware: (getDefault) => getDefault().concat(api.middleware),
    preloadedState: {
      auth: { ...initialAuth, ...preloaded?.auth },
      toast: [],
      prefs: preloaded?.prefs ?? defaultPrefs,
    },
  });
}

/** Save preferences whenever they change (and only then). */
export function persistPrefs(store: AppStore) {
  let last = store.getState().prefs;
  return store.subscribe(() => {
    const next = store.getState().prefs;
    if (next !== last) {
      last = next;
      savePrefs(next);
    }
  });
}

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
