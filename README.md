# World Time: offline world clock, time zone converter & meeting planner

A progressive web app (PWA) for people who work across time zones. After
the first visit it runs entirely on your device: no account, no backend, no API
keys, no ads, no analytics. You can install it on iOS, Android, macOS, Windows
and Linux, and it keeps working in airplane mode.

- **World clock.** Add, remove, reorder and favourite any number of cities. Your current
  location comes from the device time zone, and you can also set a home city and a
  manual "I'm here" travel location. Each row shows the country flag, date,
  weekday, UTC offset, how far it is from you, and whether it is yesterday, today
  or tomorrow there. Clocks update in real time.
- **Find Meeting Time.** A button on the World Clock rates every possible
  start time over the next seven days for the cities in the current group:
  green works for everyone, yellow is early or late for someone, and red means
  someone would be asleep. It shows a colour bar for the group and one per city,
  picks the three best times, and explains each city's hours for the time you
  tap. From there you can copy the time, share it, add it to a calendar or
  open it in the converter.
- **Search.** Covers about 10,000 cities, every capital, about 3,500 airport codes (`KTM`,
  `LHR`), countries ("Japan", "USA"), IANA zone names (`Asia/Kolkata`),
  abbreviations (`PST`, `CET`, `IST`) and UTC offsets (`+5:45`, `UTC-3:30`).
- **Converter.** Pick any date, past or future. Change the time in any city and
  every other city updates. You can step by ±1 hour or ±1 day, jump to "Now", and pick
  any row as the reference zone. Results can be copied as clean text or shared as a
  link. You get a warning when a local time does not exist or happens twice because of daylight saving.
- **24-hour timeline.** One row per city, in 1-hour or 30-minute columns,
  coloured by preferred hours (green), early/evening (yellow) and sleeping time (gray).
  Midnight and date changes are marked, and a line shows the current time. Tap or drag to
  pick a time; on touch screens you swipe the ruler to scrub. City names stay
  frozen on the left, and the page itself never scrolls sideways.
- **Meeting planner.** Choose participants, preferred hours per person and per
  weekday, a meeting length of 15–120 minutes, an option to skip weekends, and a date range. Suggestions
  are ranked by availability, preferred hours, how early or late they are for anyone,
  and how fairly the inconvenience is shared. Each compromise says who it
  affects and why.
- **City groups.** "Work", "Asia", "Africa", "Personal" and Favorites come
  built in. You can create, rename, reorder and delete groups, and the app remembers the last one you used.
- **Calendar and sharing.** You can create a `.ics` file offline, open a pre-filled Google
  Calendar event (online only), copy plain text, use the native share sheet, or share a link.
  The link stores the conversion in the URL itself and nothing is saved on a server.
- **Data you control.** Export and import a JSON backup, reset one section at a time,
  or clear everything.

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa` (Workbox),
`moment-timezone` (bundled IANA database), Lucide icons, Vitest and Playwright.
The app is a static, client-rendered site, so any static host works. Vercel is
already configured.

```
src/
  lib/          framework-free logic (fully unit-tested)
    tz.ts         time zone engine: offsets, wall↔UTC, DST gaps/overlaps, transitions
    planner.ts    meeting scheduling and ranking algorithm
    meeting.ts    green / yellow / red day ratings for Find Meeting Time
    search.ts     offline city / airport / zone search
    ics.ts        RFC 5545 calendar files + Google Calendar links
    share.ts      share-link encoding and plain-text output
    storage.ts    persisted state, defaults, validation, backups
    format.ts     clocks, dates, offsets, differences
    hours.ts      preferred / awake hours and slot classification
    cities.ts     offline city database loader
  state/        stores (useSyncExternalStore), hooks, router, service-worker glue
  components/   UI building blocks (sheets, picker, timeline, editors)
  views/        World Clock, Converter, Meeting Planner, Settings
  data/cities.json  generated offline city + airport database
scripts/        city database and icon generators
tests/          unit tests (Vitest)
e2e/            browser and airplane-mode tests (Playwright)
```

## Getting started

Requirements: **Node.js 20.19+** (22 LTS recommended) and npm.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at http://localhost:5173. The service worker is **disabled
in development** so that cached files never hide your changes. To try the real
offline behaviour, use a production build:

```bash
npm run build
```

```bash
npm run preview
```

`npm run preview` serves `dist/` at http://localhost:4173. Open it once, then
turn on airplane mode (or DevTools → Network → Offline) and reload.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-check, then build into `dist/` (also generates the service worker) |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests (time zone engine, planner, search, sharing, calendar files) |
| `npm run test:e2e` | Playwright browser tests, including airplane-mode tests |
| `npm run data:cities` | Regenerate `src/data/cities.json` from GeoNames + OurAirports |
| `npm run icons` | Regenerate the app icons from `assets/icon-artwork.svg` |

## Testing

### Unit tests

```bash
npm test
```

The suites cover:

- **Time zone engine (`tests/tz.test.ts`).** DST start and end in both hemispheres,
  times that don't exist or happen twice, fractional offsets (India, Nepal,
  Newfoundland, Chatham, Eucla), the International Date Line (Kiritimati at
  UTC+14 against UTC−12, two calendar days apart), Samoa's skipped 30 December 2011,
  Lord Howe's 30-minute DST, leap years, historical rule changes (the 2007 US
  rules, Nepal's 1986 change), and hour-by-hour round trips through a DST-change day.
- **Find Meeting Time (`tests/meeting.test.ts`).** Green/yellow/red ratings
  for known cases, agreement with the planner's ranking, 23- and 25-hour DST
  days, ignoring times that have already passed, and groups with no shared
  working hours.
- **Meeting planner (`tests/planner.test.ts`).** Perfect overlaps, the
  Malawi/New York/San Francisco/London/Taipei compromise case, fairness,
  weekend exclusion, per-weekday hours, meetings across the date line, and DST
  changes inside the date range.
- **City database, search, sharing and calendar files (`tests/share-ics-search.test.ts`).**
  Device-zone mapping, including legacy names like `Asia/Calcutta`. Search by name
  with or without diacritics, airport code, country, abbreviation and UTC offset.
  Share-link round trips and validation, the exact plain-text format, ICS
  escaping and line folding, and Google Calendar links.

### Browser and offline tests

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

Playwright builds the app, serves the production build and runs every spec in
desktop and mobile (Pixel 7) Chromium. The browser's time zone is set to
`Africa/Blantyre` and its clock is fixed, so the results are deterministic.
`e2e/offline.spec.ts` loads the app once, cuts the network, reloads, and then
checks search, conversion, the timeline, the planner, `.ics` export, groups and a
deep link after closing and reopening the app. It also checks that saved data
survives the service worker and all caches being replaced, which is what happens on a
new deployment.

### Manual check on real devices

The automated tests run in Chromium. Before a release, check on real devices:

1. **iOS Safari:** open the site, choose Share → Add to Home Screen, and launch it from the
   icon. Check that it opens full screen with safe-area padding around the notch and home bar. Turn on
   airplane mode, force-quit, and relaunch: everything should still work.
2. **Android Chrome:** use Install app from the menu or the install banner, and repeat the airplane-mode check.
3. **Desktop Chrome / Edge:** use the install icon in the address bar. **Firefox and Safari on macOS**
   (Safari 17+: File → Add to Dock) should work in the browser tab and offline.
4. Check the time inputs, the calendar sheet and the native share sheet on touch devices.

## Deployment (Vercel)

No environment variables or secrets are needed.

**Using the dashboard:**

1. Push this repository to GitHub, GitLab or Bitbucket.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Vercel reads `vercel.json`: framework **Vite**, build command `npm run build`,
   output directory `dist`. Leave everything else at the defaults.
4. Click **Deploy**. Every push to the production branch redeploys, and pull
   requests get preview URLs.

**Using the CLI:**

```bash
npm i -g vercel
```

```bash
vercel
```

```bash
vercel --prod
```

### What `vercel.json` sets up

- **SPA routing.** Any path that isn't a real file (`/converter`, `/planner`,
  `/settings`, or a shared link) is served `index.html`. Real files such as
  `sw.js`, `manifest.webmanifest` and the icons are served as they are.
- **Caching.** Hashed files in `/assets/` are `immutable` for a year.
  `index.html`, `manifest.webmanifest` and everything else revalidate on every
  request. `sw.js` is `no-store`, so browsers always find a new service worker,
  and it gets `Service-Worker-Allowed: /` so its scope is the whole site.
- **Security headers.** A strict Content-Security-Policy (only `'self'`, with no
  third-party origins at all), `nosniff`, `no-referrer`, frame blocking and a
  restrictive Permissions-Policy.

Other static hosts work too. Serve `dist/`, rewrite unknown paths to
`/index.html`, and never cache `sw.js`.

### Deployments never delete user data

All user data lives in the browser's `localStorage` under the key
`worldtime:v1`, on your site's origin. A deployment only replaces the files
cached by the service worker (Workbox's precache) and never touches
`localStorage`. The stored state carries a schema version and is passed through a
validator (`sanitizeState` in `src/lib/storage.ts`) when it loads. Fields that are
missing or unknown fall back to defaults instead of wiping the data. If you
change the data shape, add a migration there and keep the key. Changing the
domain or origin starts with empty storage; users can move their data with
**Settings → Backup → Export / Import**.

## How offline mode and updates work

- At build time, `vite-plugin-pwa` generates `sw.js`, which **precaches every
  file**: the HTML, JS, CSS, the city database chunk, the flag font, the icons and the
  manifest. That comes to about 2 MB, or about 0.5 MB gzipped. The app has no runtime network
  requests, CDNs, remote fonts or APIs.
- Settings shows **"Ready to work offline"** only after it has checked that the
  precache holds the app shell, the main bundle and the city database. The page
  header shows a matching indicator, which changes to "Offline · everything still works"
  when the network drops.
- Precaches are versioned by file hash, and old versions are removed automatically
  (`cleanupOutdatedCaches`).
- **Updates:** the app looks for a new version at startup and then every hour (or
  when you choose **Settings → Check for updates**). A new version downloads in the
  background, and a banner offers **Update**. Nothing reloads while you are in the
  middle of something. If you ignore the banner, the new version is used the next time
  the app is fully closed and reopened.
- Installed apps ask for **persistent storage**, so the browser doesn't evict
  the data under storage pressure. You can also ask for it from Settings.

## Time zone accuracy

- Every calculation uses the **IANA Time Zone Database**, bundled through
  `moment-timezone` with full history and future rules. No offset is ever
  hardcoded. Offsets are always looked up for a specific zone *at a specific
  instant*, so DST, historical changes, fractional offsets and the date line
  come from the data.
- The converter and timeline use their own wall-clock ↔ UTC resolution
  (`resolveWall` in `src/lib/tz.ts`). It detects **nonexistent** times (the spring-forward
  gap, which is moved forward by the gap's length like `Temporal`'s
  "compatible" mode) and **ambiguous** times (the fall-back overlap, where the first
  occurrence is used and you can switch to the second).
- Settings shows the **tzdata version** in use, for example `2026f`, and explains that
  conversions for future dates follow today's rules. Governments sometimes change
  time zone rules with little notice, so a future conversion can change after an
  update.

### Updating the time zone database

`moment-timezone` releases track IANA tzdata releases. When a new release comes out:

```bash
npm install moment-timezone@latest
```

```bash
node -e "console.log(require('moment-timezone').tz.dataVersion)"
```

```bash
npm test && npm run build
```

Then commit and deploy. Installed copies see the update banner, and the new rules
apply as soon as users update. The version shown in Settings updates on its own.

If a new IANA release is urgent and `moment-timezone` hasn't published it yet,
build packed data from the
[moment-timezone repository](https://github.com/moment/moment-timezone)
by following its data-build instructions. Then load it in `src/lib/tz.ts` with
`moment.tz.load(packed)` before anything else runs, and set `TZDATA_VERSION` to match.

If a release adds new zones, run `npm run data:cities` (see below) so that each new
zone has a representative city in search.

### Regenerating the city database

```bash
npm run data:cities
```

```bash
npm run data:cities -- --refresh
```

The first command uses the downloads cached in `data/.cache`; `--refresh` downloads them again.
The script downloads the GeoNames `cities15000` / `cities5000` dumps, admin
regions, country info, and OurAirports' `airports.csv`. It writes a compact
`src/data/cities.json` with:

- every city with population ≥ 75,000 (set `MIN_POPULATION=50000` or any other value to change this),
- every national capital and first-level administrative capital,
- one representative city for every geographic IANA zone, so every zone can be found,
- every airport with an IATA code and scheduled service, linked to the city it serves.

Each city stores only its IANA zone name. Offsets are always computed at
runtime. The database is loaded lazily as its own chunk, but it is precached, so
search works offline from the first visit.

### Regenerating icons

The icons are original artwork in `assets/icon-artwork.svg`. After editing it, run:

```bash
npm run icons
```

This writes `public/favicon.svg`, `public/apple-touch-icon.png` and
`public/icons/*.png`, including a maskable icon with a safe-zone margin. It
uses the Chromium that Playwright installs.

## Privacy

- Nothing leaves your device. There are no analytics, trackers, cookies, accounts or
  third-party requests, and the CSP blocks them anyway.
- Preferences, groups, cities and hours are stored in `localStorage` on your
  device.
- **Share links** put the selected time, cities, title and duration in the URL
  fragment (`#…`). Browsers never send the fragment to the server. Anyone you
  send the link to can read it, and the share sheet says this.
- The Google Calendar button opens Google with the event details in the URL. It
  only does this when you tap it, and only when you are online. `.ics` files are generated locally.

## Data sources & licenses

| Data / library | License |
| --- | --- |
| City names, regions and coordinates: [GeoNames](https://www.geonames.org/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (filtered and condensed) |
| Airport codes: [OurAirports](https://ourairports.com/data/) | Public Domain |
| Time zone rules: [IANA Time Zone Database](https://www.iana.org/time-zones) | Public Domain |
| [Moment Timezone](https://momentjs.com/timezone/) | MIT |
| Flag font (Windows has no flag emoji): [Twemoji](https://github.com/jdecked/twemoji) via [country-flag-emoji-polyfill](https://github.com/talkjs/country-flag-emoji-polyfill) | CC BY 4.0 (graphics), MIT (code) |
| [Lucide](https://lucide.dev/) icons | ISC |
| React, Vite, Tailwind CSS, Workbox | MIT |

The same attributions are shown in the app under **Settings → Data sources &
licenses**. The app's own code is released under the MIT License (see `LICENSE`).
