# Topix2

Topix2 is a community discussion board application for DeWitt, Arkansas, and other Arkansas towns. This repository tracks the whole site: the Cloudflare Worker code, the page files, and the deploy setup.

## Current deployment

* Worker: `topix2-dewitt`
* Worker URL: https://topix2-dewitt.advantage-os-main.workers.dev
* Default town ID in the Worker: `dewitt-ar`
* Runtime bindings: `ASSETS` (static page files from `./public`) and `DB` (Cloudflare D1 database `topix2-dewitt`)
* Admin password: read at runtime from the Cloudflare `ADMIN_PASSWORD` secret. It must be 12 to 256 characters. Do not put secret values in this repository.

## Repository layout

* `src/index.js` — Worker code: page routing, public API, admin login, and moderation.
* `public/` — page files served as static assets. They are byte-for-byte copies of the files the live site sends (copied on 2026-12-20, checked against the live site again on 2026-12-22):
  * `index.html` — public board page (served at `/`)
  * `styles.css` — styles for the public board and admin pages
  * `app.js` — browser code for the public board
  * `admin.html` — admin page (served at `/admin`)
  * `admin.js` — browser code for the admin page
  * `robots.txt` — crawler notes
* `wrangler.jsonc` — Cloudflare deploy configuration:
  * Worker name `topix2-dewitt`, entry file `src/index.js`, compatibility date `2026-12-01`
  * Static assets from `./public` with binding `ASSETS`; the Worker runs first for `/admin`, `/admin/*`, and `/api/*`
  * D1 binding `DB`, database name `topix2-dewitt`, database id `8e1216bb-47c1-4c62-ad67-9e9229ef3f60`
* `migrations/` — database setup for Cloudflare D1:
  * `0001_schema.sql` — the tables used by the Worker: `towns`, `counties`, `board_counties`, `posts`, `replies`, `reports`, `activity`, `admin_sessions`
  * `0002_seed_boards.sql` — the 75 Arkansas county boards and 500 town boards, copied from the public `/api/towns` list of the live site on 2026-12-20
* `package.json` — commands (`npm run dev`, `npm run deploy`) and the Wrangler tool.
* `.gitignore` — keeps local tool files and secret files out of the repository.
* `FEATURES.md` — notes on the site features.

## What is not in this repository

* **The exact live table definitions.** `migrations/0001_schema.sql` was rebuilt from the SQL queries in `src/index.js`. It was not exported from the live database. Column types and indexes may differ from the live database.
* **Live user data.** Posts, replies, reports, admin sessions, and activity records are not in this repository. Do not commit private user data or database exports.

## Deploy setup

**Warning:** the Worker name in `wrangler.jsonc` is `topix2-dewitt`, the live Worker. A deploy with this setup updates the live site. The database migration steps are only for a new, empty database. Do not run them against the live database.

The database name and id are already set in `wrangler.jsonc` (`topix2-dewitt`, binding `DB`). If you ever point the Worker at a different database, run `npx wrangler d1 list` to get its name and id, then update `database_name` and `database_id` in `wrangler.jsonc`.

1. Install the tool: `npm install`
2. Sign in to Cloudflare: `npx wrangler login`
3. Set the admin password (only if it is not set): `npx wrangler secret put ADMIN_PASSWORD`
4. For a new, empty database only: `npx wrangler d1 migrations apply DB --remote`
5. Check the setup without changing the live site: `npx wrangler deploy --dry-run`
6. Deploy: `npx wrangler deploy`

## Local development

1. `npm install`
2. `npx wrangler d1 migrations apply DB --local`
3. `npm run dev`
4. To try admin sign-in locally, create a `.dev.vars` file with `ADMIN_PASSWORD=your-test-password`. Never commit `.dev.vars`.

## Repository scope

Changes committed here do not automatically change the live Cloudflare Worker. A deploy is a separate step.

This repository is public. The D1 database id is not a secret, but do not commit passwords, API tokens, session values, private user data, database exports, or other secrets.
