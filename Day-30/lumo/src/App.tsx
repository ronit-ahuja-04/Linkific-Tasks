import { useEffect } from 'react';
import { api } from './app/api';
import { useAppDispatch, useAppSelector } from './app/hooks';
import { Wisp } from './components/characters';
import { profileLoaded, restoreSession } from './features/auth/authSlice';
import { ConnectionBanner, Toaster } from './features/toast/Toaster';
import { loadProfile, onAuthChange } from './lib/api/auth';
import { supabaseConfigured } from './lib/supabase';
import { AppRouter } from './routes/AppRouter';

function SetupNeeded() {
  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <Wisp size={110} mood="sad" />
      <h1 className="m-0 text-2xl font-bold">Lumo isn't connected to a database yet</h1>
      <p className="m-0 max-w-md text-dusk">
        Start the local stack with <code>npm run db:start</code>, then{' '}
        <code>npm run env:local</code>, and reload.
      </p>
    </main>
  );
}

/** Mirrors the saved motion preference onto <html>, where the CSS reads it. */
function MotionPreference() {
  const motion = useAppSelector((s) => s.prefs.motion);
  useEffect(() => {
    if (motion === 'reduce') document.documentElement.dataset.motion = 'reduce';
    else delete document.documentElement.dataset.motion;
  }, [motion]);
  return null;
}

function Session() {
  const dispatch = useAppDispatch();
  useEffect(() => {
    void dispatch(restoreSession());
    // Keep Redux in step with Supabase: sign-out in another tab, expired refresh tokens, sign-in elsewhere.
    return onAuthChange((session) => {
      if (!session) {
        dispatch(profileLoaded(null));
        // Signed out: drop every cached response, so the next account never sees the last one's data.
        dispatch(api.util.resetApiState());
        return;
      }
      loadProfile(session.user.id).then(
        (profile) => dispatch(profileLoaded(profile)),
        () => dispatch(profileLoaded(null)),
      );
    });
  }, [dispatch]);
  return (
    <>
      <MotionPreference />
      <AppRouter />
      <Toaster />
      <ConnectionBanner />
    </>
  );
}

export function App() {
  return supabaseConfigured ? <Session /> : <SetupNeeded />;
}
