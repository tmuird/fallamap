# fallamap

An event-focused social platform — a live map of an event's points of interest,
a photo/comment community layer, an official programme/schedule, user profiles
with passport & collection features, and an admin moderation dashboard.

Originally built for **Las Fallas 2026 (València)** as a live map of festival
monuments. The product direction is a white-label "events social network": point
the app at a different event dataset and it deploys per event/company — see
[White-labeling](#white-labeling) below.

Live demo: https://fallamap.muiry.co.uk (served from this repo's `dist/`).

## Stack

- **Vite 6 + React 19 + TypeScript** — build & UI runtime
- **Tailwind CSS + HeroUI / shadcn-style components** — styling (`src/styles/globals.css`
  + `tailwind.config.js` hold the design tokens)
- **Mapbox GL** — map canvas, markers, clustering
- **Clerk** — authentication (sign-up / sign-in / sessions)
- **Supabase** — Postgres data, storage (photos), row-level security
- **Framer Motion / vaul / sonner** — animation, drawers, toasts

## Prerequisites

- **Node.js 18 / 20 / 22+** (Vite 6 requirement; 20 LTS recommended)
- **npm** — installs must use `--legacy-peer-deps` (the dep tree mixes React 19
  with HeroUI; `vercel.json` already bakes this into the deploy install command)
- **Docker** — only for `npm run verify:schema` (local schema smoke tests)
- A **Supabase project** and a **Clerk application** for full functionality
  (the app degrades gracefully without them — see below)

## Getting started

```bash
git clone <this repo> fallamap
cd fallamap
npm install --legacy-peer-deps
cp .env.example .env   # then fill in — see next section
npm run dev            # http://localhost:5173
```

### Environment variables (`.env`)

`.env` is gitignored; `.env.example` is the template. All `VITE_`-prefixed
values are **bundled into the client** and are public by design — RLS and Clerk
are the security boundaries, not these keys.

| Variable | What it is | Where to get it |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (`pk_test_…` / `pk_live_…`) | Clerk Dashboard → API keys |
| `VITE_SUPABASE_URL` | Supabase project base URL (no `/rest/v1` suffix) | Supabase → Project Settings → Data API |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable / anon key (`sb_publishable_…`) | Supabase → Project Settings → API Keys |
| `VITE_MAPBOX_ACCESS_TOKEN` | Mapbox public token (`pk.…`) | Mapbox → Access tokens |
| `SUPABASE_DB_URL` | **Server-side only** (never bundled): Postgres connection string used by `npm run seed` | Supabase → Project Settings → Connect → Session pooler → URI |

Missing/invalid values degrade rather than white-screen:

- No Mapbox token or no WebGL → the map shows a clear "map unavailable" fallback
  card instead of a blank canvas.
- Supabase unreachable → a global "community features are offline" banner and
  offline-aware empty states; the map still renders from local data.

## Database setup (Supabase)

1. **Create a Supabase project** and put its URL + anon key in `.env`.
2. **Wire Clerk as Supabase's auth provider** (one-time, third-party auth):
   follow [docs/supabase-clerk-auth.md](docs/supabase-clerk-auth.md) — Clerk
   session tokens are passed as Bearer tokens and RLS keys on the Clerk `sub`
   claim. Do this before relying on any signed-in writes.
3. **Apply schema + seed data**:

   ```bash
   SUPABASE_DB_URL='postgres://…' npm run seed
   ```

   `scripts/seed_supabase.js` applies `scripts/schema.sql` first (tables, FKs,
   RLS policies, the `community-content` storage bucket), then seeds monuments
   from `src/components/fallas.json` and hubs from
   `src/components/official_events.json`. It is **idempotent** — safe to re-run
   after data edits.

4. **Optional — verify the schema locally** (no network, no real Supabase):

   ```bash
   npm run verify:schema   # requires Docker
   ```

   Spins up a throwaway Postgres 16 container, applies the schema twice
   (idempotency), runs the seed, and replays every app query shape (embedded
   selects, RLS positive/negative cases, constraints) from
   `scripts/schema_smoke_test.sql`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm run build` | `tsc && vite build` → `dist/` |
| `npm run lint` | ESLint 9 flat config, `--max-warnings 0` (must stay clean) |
| `npm test` | Unit tests for search highlighting, navbar scroll stability, saved event plans, calendar export/sharing, config health, auth form validation/error mapping, and boot recovery |
| `npm run test:search` | Unit tests for literal-safe, repeatable autocomplete highlighting |
| `npm run audit:ui` | **Visual correctness audit.** Drives a real Chromium over every route at 1440/768/390px in light *and* dark theme and fails on: content clipped inside `overflow:hidden` (decorative `aria-hidden` layers exempt), overlapping elements confirmed with `elementFromPoint`, text below WCAG AA against its effective background, horizontal overflow, and **fold economy** (content starting more than 32% down the viewport — every element can be present, unclipped and legible while the page still opens on dead space). Every check prints its `fold` line, so the placement numbers are visible even when it passes. `--base= --routes= --widths= --themes= --fold-ratio= --json`. Set `CHROMIUM_PATH` to run on an already-downloaded Chromium (also honoured by `audit:ux`). |
| `npm run audit:ux` | **Accessibility & interaction audit.** A real keyboard walks the tab order with actual Tab presses and fails on: a missing/duplicated `<main>`, no skip-to-content link, a missing or duplicated `h1`, a skipped heading level, an interactive element with no accessible name, a focus stop with no visible indicator, a tap target under 24px (WCAG 2.5.8 AA) at phone widths, a form control with no label, an `<img>` with no `alt`, duplicate ids, no `prefers-reduced-motion` support anywhere, and no live region for async content. Controls between 24px and 44px are printed as **advisory** (44px is WCAG 2.5.5/AAA and the comfortable thumb size) rather than failing the run. `--base= --routes= --widths= --tap-min= --tap-comfort= --json` |
| `npm run doctor` | Check a deployment before shipping it: required env vars, placeholder/secret-token mistakes, data-file integrity, and whether the Supabase host actually resolves. Exits non-zero on a hard failure |
| `npm run seed` | Apply `scripts/schema.sql` + seed data (needs `SUPABASE_DB_URL`) |
| `npm run verify:schema` | Local schema/seed/RLS smoke tests (needs Docker) |
| `npm run preview` | Serve the production build locally |

**Verification standard:** a change is not done until `npm run build` AND
`npm run lint` pass; UI changes additionally get exercised in a real browser
with zero new console errors.

## Project structure

```
src/
  App.tsx                  routes, ClerkProvider, toaster, footer
  components/
    MapPage.tsx            map route (markers, clustering, search pill)
    MapComponent.tsx       Mapbox GL wrapper + POI markers
    ui/FallaDetails.tsx    monument/POI detail drawer
    SchedulePage.tsx       official programme, saved local itinerary, and ICS export
    HomePage.tsx, ArchivePage.tsx, ContactPage.tsx, Navbar.tsx, …
    profile/               user profile: ActivityView, CollectionView, PassportView
    admin/                 moderation dashboard (image/comment review)
    fallas.json            POI/monument dataset (map + profile views)
    official_events.json   event dataset: { hubs, schedule }
  lib/
    supabase.ts            Supabase client (Clerk accessToken callback)
    SupabaseAuthBridge.tsx registers Clerk session.getToken() with Supabase
    backendStatus.ts       Supabase reachability probe (community-offline state)
    eventData.ts           typed access to official_events.json, eventsForHub()
    hooks/                 useFallaDetails / useEventDetails (community data)
  styles/globals.css       design tokens (--falla-* colors, fonts, shadows)
scripts/
  schema.sql               full DB schema + RLS (applied by seed)
  seed_supabase.js         schema + data seeding (idempotent)
  verify_schema_local.sh   Docker-based schema smoke tests
  serve_dist.py            static SPA server for dist/ (history fallback)
  fallatojson.py, geocode.py   one-off data import helpers (legacy)
docs/supabase-clerk-auth.md    Clerk ↔ Supabase third-party auth setup
```

## White-labeling

Event-specific **data** is config-driven — swap these to deploy for another
event and the map, schedule, drawers, and profile views follow:

- **`src/lib/siteConfig.ts`** — per-tenant branding & copy (T2.8): brand name,
  page title (injected into the HTML `<title>` by the `siteTitle` plugin in
  `vite.config.ts` on serve and on build), event name/filename slug (ICS and
  share exports), monument nouns ("Falla #3", "80 Monuments"), city/district/
  copyright, header labels, hero copy, contact copy, profile greeting/tagline/
  rank titles, mascot-countdown labels + daily start time/timezone, and admin
  copy. Components read all such strings from `SITE` — nothing in
  `src/components` hardcodes festival wording.
- **`src/components/fallas.json`** — the POIs/monuments. Each entry:
  `number` (stable key used for DB sync and localStorage), `id`
  (`falla-<number>`), `name`, `description`, `time`, `is_special`, `is_burnt`,
  `coordinates: { lng, lat }`. The header monument count is derived from this
  file's length, not hardcoded.
- **`src/components/official_events.json`** — `{ hubs, schedule }`.
  - `hubs[]`: `id`, `name`, `description`, `type`, `coordinates` — map
    locations shown with their own drawer ("About this location" + derived
    "Events at this location").
  - `schedule[]`: days (`id`, `day`, `subtitle`, `date`) with `events[]`:
    `id` (used in URLs like `/schedule?day=<dayId>&event=<eventId>`), `time`,
    `title`, `location`, `description`, `type`, `icon` (a key into the icon map
    in `SchedulePage.tsx`), `color`, optional `durationMinutes` (how long the
    event shows as LIVE after it starts; default 60), and `hubId` linking the
    event to its venue hub (optional). "Live" is never stored: it is computed
    from `date` + `time` in `SITE.countdown.timeZone`. The same programme dates
    drive the map countdown (before/during only) and the home hero status pill.
- **`index.html`** — webfonts, CSP allow-list (add any new third-party
  origins to `connect-src`). The `<title>` is a placeholder — the real title
  comes from `SITE.brand.pageTitle` via the `siteTitle` plugin.
- **`src/styles/globals.css` + `tailwind.config.js`** — the `--falla-*` design
  tokens (paper/ink/fire/sage/sand), fonts, `ink-border` / `soft-shadow` styles.

### Page frame and fluid layout

Pages do **not** carry hardcoded top padding. `globals.css` derives the frame from
what chrome is actually on screen:

| Token | Meaning |
|---|---|
| `--nav-h` | the navbar's visual bottom (3.5rem, 7.125rem from `md`) — its pill overhangs its own height |
| `--banner-h` | published by `CommunityOfflineBanner` while it is on screen (0 otherwise) |
| `--content-top` | `calc(--nav-h + --banner-h)` — the bottom of all fixed chrome |
| `--page-top-gap` / `--page-bottom-pad` / `--section-gap` | `clamp()` values with an `svh` term, so spacing answers the viewport height |

Use `.page-shell` on a page root (min-height = `100svh − --content-top`, plus the
fluid paddings), `.under-chrome` for a bar that should stick below the chrome, and
`.fluid-title` / `.fluid-title-xl` for display headings. The `fluid-*` type scale in
`tailwind.config.js` is capped by `min(vw, svh)`, so a wide-but-short window gets
proportionally smaller type rather than the desktop size crammed into less height.

One trap worth knowing: **`overflow-x-hidden` computes to `overflow-y: auto`, which
makes the wrapper a scroll container and silently disables `position: sticky` (and
unpins the navbar) for everything inside it.** The app root uses `overflow-x-clip`,
which clips without creating a scroll container.

Remaining hardcoded strings are generic UI copy only (buttons, form labels)
plus the brand-voice sign-in/sign-up headings ("Join the Tribe", "…through
the flames") in `SignInPage.tsx`/`SignUpPage.tsx` — no event, city, or
festival-specific strings remain outside the config and data files above.

## Deployment

### Vercel (production)

`vercel.json` already contains the SPA rewrite and
`installCommand: npm install --legacy-peer-deps`. Steps:

1. Import the repo into Vercel (framework preset: **Vite**; build `npm run build`, output `dist`).
2. Add the four `VITE_*` env vars from [.env](#environment-variables-env) in
   Project → Settings → Environment Variables.
3. Deploy. Merges to `main` auto-deploy — feature work happens on
   `overnight-polish` branches and is merged deliberately.

### Static host / tunnel (how the demo runs)

`dist/` is a static SPA; any static host works as long as unknown paths fall
back to `index.html`. Bundled helper:

```bash
npm run build
python3 scripts/serve_dist.py --root dist --port 4173   # SPA history fallback
```

The demo at `fallamap.muiry.co.uk` is this server bound to `127.0.0.1:4173`
behind a Cloudflare tunnel (`muiry-mac` ingress) — replicate by pointing your
own tunnel/reverse proxy at the port.

## License

MIT — see [LICENSE](LICENSE).
