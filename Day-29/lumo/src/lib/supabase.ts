import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

let client: Promise<SupabaseClient> | null = null;

/**
 * The one Supabase client. Only the public anon key is ever in the browser; RLS does the security.
 *
 * supabase-js is about a quarter of the app's JavaScript, and the public pages (welcome, sign-in, register) can paint
 * without it, so it's loaded on first use instead of before the first render. The session check starts right after
 * the first render, so signed-in people don't wait any longer.
 */
export function supabase(): Promise<SupabaseClient> {
  if (!url || !anonKey) {
    return Promise.reject(
      new Error(
        'Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (npm run env:local).',
      ),
    );
  }
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } }),
  );
  return client;
}

/**
 * For listeners (Realtime channels, auth changes) that callers start and stop synchronously: `setup` runs once the
 * client is ready and returns its own cleanup. Stopping before then just means it never starts.
 */
export function subscribe(setup: (client: SupabaseClient) => () => void): () => void {
  let stopped = false;
  let cleanup: (() => void) | null = null;
  supabase().then(
    (c) => {
      if (!stopped) cleanup = setup(c);
    },
    () => {
      /* not configured: nothing to listen to */
    },
  );
  return () => {
    stopped = true;
    cleanup?.();
  };
}
