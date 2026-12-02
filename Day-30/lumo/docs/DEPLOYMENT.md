# Deployment

Lumo runs for free: the web app on **Vercel Hobby**, the database, auth, storage and realtime on the **Supabase free
plan**. The content worker (Ask Wisp) stays on a computer, because it needs a local voice model and Chrome to render
videos.

Live: https://lumo-alpha-seven.vercel.app

## Environment variables

| Variable                          | Where                                     | Public?                                        | Value                                                                                                  |
| --------------------------------- | ----------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`               | `.env` locally, Vercel (Production)       | Yes, it's in the bundle                        | `https://<project-ref>.supabase.co` (locally `http://127.0.0.1:54421`, written by `npm run env:local`) |
| `VITE_SUPABASE_ANON_KEY`          | `.env` locally, Vercel (Production)       | Yes, it's in the bundle; RLS protects the data | The project's anon / publishable key                                                                   |
| `GEMINI_API_KEY`                  | `.env.worker` (worker only, never Vercel) | **No**                                         | A free Google AI Studio key; without it the worker uses a stand-in with no AI                          |
| `LUMO_RENDER`                     | Worker shell                              | —                                              | `0` skips video rendering                                                                              |
| `LUMO_E2E_URL`, `LUMO_E2E_WORKER` | Test shell                                | —                                              | Run the end-to-end tests against another server; include the worker test                               |

**Never** put the service-role / secret key or an AI key in a `VITE_` variable: anything with that prefix is
compiled into the JavaScript that every visitor downloads.

## First deployment

1. **Supabase project.** `npx supabase login`, create a free project, then from `Day-29/lumo`:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   ```
   Without `--remote`, this CLI version targets the local stack. No seed runs in the cloud.
2. **Auth URLs.** Supabase dashboard → Authentication → URL configuration: set the Site URL to the Vercel address
   and add `https://<your-site>/**` to the redirect URLs (sign-up confirmation and password reset links).
3. **Vercel.**
   ```bash
   vercel link
   vercel env add VITE_SUPABASE_URL production
   vercel env add VITE_SUPABASE_ANON_KEY production
   vercel deploy --prod
   ```
   `vercel.json` sets the build, SPA rewrites, security headers and long-lived caching for hashed assets;
   `.vercelignore` keeps the upload to the web app.
4. **Your admin account.** Sign up on the live site, then `node scripts/cloud-content.mjs you@example.com >
lumo-cloud.sql` and run it in the Supabase SQL editor. It makes that account the admin and the owner of the
   starter islands. `lumo-cloud.sql` contains your email and is gitignored.
5. **Lesson videos.** `npm run attach:cloud` (in `video/`) uploads the rendered starter videos to their lessons,
   signed in as you.

## Updating production

```bash
cd Day-30/lumo
npm ci
npm run typecheck && npm run lint && npm run format:check && npm test
npm run build && npm run bundle           # production build within budget
npm run db:test                           # database tests on the local stack
npm run e2e                               # journeys, cross-browser, mobile, accessibility
npx supabase db push --remote --dry-run   # only if there are new migrations: review the list
npx supabase db push --remote
vercel deploy --prod
```

Then check the live site (the smoke checks in the checklist below). To roll back the web app, promote the previous
deployment in the Vercel dashboard (or `vercel rollback`); database migrations only ever add, so an older web app
keeps working against a newer schema.

## Test the production build locally

```bash
npm run build
npx vite preview --port 5181            # serves dist/ with the same security headers as Vercel
npm run lighthouse                       # Lighthouse on the production build
LUMO_E2E_URL=http://localhost:5181 npm run e2e   # the end-to-end suite against it
```

`vite preview` reads the headers from `vercel.json` and swaps the Supabase origin for the local one, so a
Content-Security-Policy mistake shows up here before it ships.

## Deployment checklist

### Before

- [ ] `main` is up to date and the working tree is clean
- [ ] `npm ci` succeeds; `npm audit` shows no vulnerabilities
- [ ] Typecheck, lint (no `console` calls) and format check pass
- [ ] Unit tests pass (`npm test`)
- [ ] Database tests pass (`npm run db:test`)
- [ ] End-to-end tests pass in Chrome, Safari, Android and iPhone (`npm run e2e`), including accessibility
- [ ] `npm run build` succeeds and `npm run bundle` is within budget
- [ ] Lighthouse on the production build: performance ≥ 90, accessibility, best practices and SEO 100
- [ ] The production build passes the end-to-end journeys locally (`LUMO_E2E_URL`)
- [ ] No secrets in the bundle (only the anon key) and no `.env` files staged
- [ ] New migrations reviewed with `db push --remote --dry-run`; each new table states its own RLS and grants

### Configuration

- [ ] Vercel Production has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and nothing secret
- [ ] Supabase Auth Site URL and redirect URLs point at the live site
- [ ] Email confirmation is set as intended (custom SMTP needed for emails to anyone outside the Supabase team)
- [ ] The `course-media` bucket is private

### Deploy

- [ ] `npx supabase db push --remote` (if there are migrations), then verify with a read-only query
- [ ] `vercel deploy --prod`

### After (smoke test on the live site)

- [ ] `/`, `/taste`, `/login`, `/register` load with no console errors
- [ ] Security headers present (`curl -sI https://<site>/`): CSP, HSTS, nosniff, referrer and permissions policies
- [ ] A deep link (for example `/explore`) loads (SPA rewrite) and an unknown path shows the 404 island
- [ ] Sign in, open the map and Explore; a lesson video plays
- [ ] If notifications or Realtime changed: a reviewed report reaches the learner live
- [ ] Rollback plan known: previous Vercel deployment
