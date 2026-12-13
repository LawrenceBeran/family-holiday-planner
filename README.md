# Family Holiday Planner

Last updated: 11 December 2026, 15:30 GMT

A self-hosted web app for a household to plan its holidays in one place. It tracks each adult's annual leave, carried-forward days, bought (flexible) holiday and UK unpaid parental leave, alongside each child's school closures. It answers two questions: how much leave each adult has left, and which school closure days still have nobody covering them.

Status: version 1 (MVP) built; under review.

Design spec: https://claude.ai/artifact/M9fi5yiejyCAZMBpKSzzwG

## What it does

| Screen | What it shows |
| --- | --- |
| Dashboard | Each adult's leave year: allowance, carried forward, bought, bank holiday and company day deductions, taken, booked ahead and left to plan. Parental leave weeks per child. Cover gaps for the next 6 months and every rule warning. |
| Year planner | One row per month, days across, like the family spreadsheet, or lined up by weekday (37 columns, choice remembered in the browser). Colour layers per person for school closures, leave (faded when only planned, hatched for parental leave), events and cover gaps, each toggled on and off. Drag across days to book leave. |
| School cover | Every weekday a child is out of school, half day by half day, with who is home. An adult working from home counts as cover and shows as "Name (home)"; a household setting turns that off. Add cover from a saved list (grandparents, clubs) or free text. |
| Leave | All bookings with the days or weeks each uses, and booking checks. |
| Events | Trips, clubs and exams. A child away on a trip needs no cover; an adult on the same trip covers them; an adult at a "no cover" event cannot. Family trips in term time are flagged with the penalty notice rules. |
| Schools | Each school's term dates, with half terms, drawn on a draggable bar for the school year or typed; the holidays between terms are worked out and named automatically (renamable). INSET days, exam leave and half-day closures are entered separately. Everything is listed by school year (1 September to 31 August) and checked for overlaps. Copy a year forward 52 weeks, or copy another school's year, and check every date before it is saved. A gap of more than 11 weeks between terms is flagged as missing terms rather than counted as a holiday. |
| Setup | Household, adults and their employment (with home days in the work pattern), day changes (working from home or in the office on a date, or working a day off or bank holiday, with an optional day in lieu), children and their schools, saved cover, bank holiday refresh. |

## Rules applied

All rules live in `packages/rules`, a framework-free TypeScript module with 84 Vitest tests. Statute sets floors only, so each rule is a default that the employment settings can change.

- Annual leave is booked in half days. Allowances have no upper limit. Joining, leaving or changing hours part way through a leave year pro-rates the allowance, rounded up to the next half day (GOV.UK: employers may round up, never down). The statutory minimum (5.6 weeks, capped at 28 days) is shown as a guide.
- Bank holidays come from GOV.UK per division (England and Wales, Scotland, Northern Ireland). Per employment they are either on top of the allowance or deducted from it; a bank holiday on a part-timer's non-working day is not deducted.
- Company days (for example 24 and 31 December afternoons) repeat yearly or fall on one date, and are free or deducted.
- Carry-over has a cap and an expiry (fixed date such as 31 March, or months into the new year). Carried days are spent first, and only on dates up to their expiry. Unused carried days are flagged 60 days before expiry and shown as lost afterwards.
- Long-service awards apply in full once earned before the leave year, and pro rata from the date earned within it.
- Unpaid parental leave: 18 weeks per parent per child until the day before the 18th birthday; at most 4 weeks per child per year (configurable), where the year runs from the child's birthday; whole Monday-to-Friday weeks only unless the employer allows days or the child gets DLA, PIP or AFIP; 21 days' notice; weeks used with previous employers count towards the 18.

Assumptions that are inference rather than settled law (flagged in the code too):

- A whole parental leave week that contains a bank holiday still uses a full week, so the app warns and suggests the nearest week with no bank holiday.
- A part-timer uses a full week for a whole-week block. When booking in days, a day counts as one divided by the average days worked per week (regulation 14).
- A week that straddles a child's birthday is split across the two child-years by weekdays (for example 0.4 and 0.6).
- A 29 February birthday falls on 1 March in non-leap years.

## Install on a home server (Portainer or plain Docker)

Every push to `main` publishes an image to GitHub Container Registry as `ghcr.io/lawrenceberan/family-holiday-planner`, tagged `latest`, the version (for example `0.3.0`) and `sha-<commit>`, for amd64 and arm64. The repository is private, so the image is too: before the first pull, add `ghcr.io` as a registry with your GitHub username and a personal access token (classic) with only the `read:packages` scope. In Portainer that is Registries > Add registry > Custom registry; with plain Docker it is `docker login ghcr.io`.

1. Create the data folder and give it to the user the container runs as (1000:1000 unless you change `PUID` and `PGID`): `sudo mkdir -p /srv/holiday-planner && sudo chown 1000:1000 /srv/holiday-planner`
2. In Portainer, Stacks > Add stack > Web editor, paste [`deploy/portainer-stack.yml`](deploy/portainer-stack.yml) and set the environment variables below (see [`deploy/stack.env.example`](deploy/stack.env.example)). Deploy.
3. Open the app at the `ORIGIN` address and log in with `APP_PASSWORD`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_PASSWORD` | required | Household login password. |
| `ORIGIN` | required | The exact address you open the app at, such as `http://homeserver:3000`. Form posts from any other address are rejected. |
| `DATA_DIR` | `/srv/holiday-planner` | Host folder for `planner.db` and the copies made before a restore. |
| `HOST_PORT` | `3000` | Port on the server. |
| `PUID`, `PGID` | `1000` | User and group the app runs as; must own `DATA_DIR`. |
| `IMAGE_TAG` | `latest` | Pin a version such as `0.3.0` to update only when you choose. |

Without Portainer, run the same file with `docker compose -f deploy/portainer-stack.yml --env-file stack.env up -d`, or as a single container:

```
docker run -d --name family-holiday-planner --restart unless-stopped --user 1000:1000 -p 3000:3000 -e APP_PASSWORD=change-me -e ORIGIN=http://homeserver:3000 -v /srv/holiday-planner:/data ghcr.io/lawrenceberan/family-holiday-planner:latest
```

To update, pull the new image and recreate the container (Portainer: the stack's Update button with "Re-pull image" on). The database migrates itself on start.

### Move your data from another install

Setup > Backup and restore has **Download backup**, a single file with everything: household settings, people, working patterns, allowances, bookings, schools, terms and cover. On the new install, choose that file under **Restore from a backup file**, tick the box and press Restore. The data it replaces is saved first in the data folder as `planner-before-restore-<date>.db`, and you stay logged in. The year planner's weekday alignment is stored per browser, so tick it again there.

If the old install predates the Download button, copy its database instead: stop it, then run `node scripts/backup.mjs planner-copy.db` from its `app` folder (with `DATABASE_PATH` set if you used one), and restore `planner-copy.db` as above. Copying `planner.db` into an empty `DATA_DIR` before the first start also works, as long as the old app was stopped and the file is owned by `PUID:PGID`.

## Build and run it with Docker

```
cp .env.example .env
```

Edit `.env` to set `APP_PASSWORD` and `ORIGIN` (the address you open the app at, for example `http://homeserver:3000`), then:

```
docker compose up -d --build
```

The page footer and `/healthz` show the version, commit and build date. Docker cannot see the git history, so to show the commit there build with `GIT_SHA=$(git rev-parse --short HEAD) docker compose up -d --build` (PowerShell: `$env:GIT_SHA = git rev-parse --short HEAD` first).

Data lives in the `planner-data` volume as one SQLite file. The app needs outbound HTTPS to `www.gov.uk` to refresh bank holidays weekly; without it, it uses the snapshot bundled in the image (2025 to 2029).

Back up while it runs with Setup > Backup and restore > Download backup, or from the command line:

```
docker exec family-holiday-planner node scripts/backup.mjs /data/planner-backup.db
```

Then copy `/data/planner-backup.db` out of the volume with `docker cp`.

### Settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_PASSWORD` | none | Password for the single household login. With none set, anyone who can reach the app can use it, and the header says so. |
| `ORIGIN` | none | The public URL. SvelteKit rejects form posts from other origins. |
| `PORT` | `3000` | Port to listen on. |
| `DATABASE_PATH` | `/data/planner.db` in Docker | SQLite file. |
| `SESSION_SECRET` | generated and stored in the database | Signs login cookies. |
| `BANK_HOLIDAY_REFRESH` | on | Set to `off` to stop fetching from GOV.UK. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | none | Set behind a reverse proxy so login throttling sees the real client address. |

Expose it beyond the home network only through something like Tailscale or Cloudflare Tunnel, with `APP_PASSWORD` set.

## Develop

Needs Node 22.17 or later (Node 24 LTS recommended). Install from the repository root first: the app imports the rules package through the npm workspace, so running app commands before this gives `ERR_MODULE_NOT_FOUND` for `@fhp/rules`.

```
npm ci --ignore-scripts
npm test
npm run dev
```

To explore with invented example data, run these from the `app` folder. Set `DATABASE_PATH` in a way that suits your shell, then seed and start:

| Shell | Set the database path |
| --- | --- |
| bash or zsh | `export DATABASE_PATH=data/demo.db` |
| Windows cmd | `set DATABASE_PATH=data/demo.db` |
| PowerShell | `$env:DATABASE_PATH="data/demo.db"` |

```
npm run seed:demo
npm run dev
```

The setting lasts for that terminal window only. Without it the app uses `data/planner.db`.

Layout:

- `packages/rules`: the rules engine (dates, working patterns, annual leave, parental leave, school cover, warnings) and its tests.
- `app`: SvelteKit 3 with the Node adapter, Svelte 5, SQLite through better-sqlite3. Server code is in `app/src/lib/server`; schema migrations are in `db.ts` and run at start-up.

## Not in version 1

Phase 2 per the design spec: importing the existing workbook, iCal feeds and school iCal import, bridge-day and clean-week suggestions, Excel and PDF export. Also not yet: irregular-hours accrual (12.07%), a setting for adults who work on bank holidays (the app assumes they have them off), a phone layout, and more than one household per install.

## Disclaimer

The app applies statutory defaults. Employment contracts and workplace agreements can override them. It is not legal advice.
