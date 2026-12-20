# Topix2

Topix2 is a community discussion board application for DeWitt, Arkansas, and other Arkansas towns. This repository tracks the whole site: the Cloudflare Worker code, the page files, and the deploy setup.

## Current deployment

* Worker: `topix2-dewitt`
* Worker URL: https://topix2-dewitt.advantage-os-main.workers.dev
* Default town ID in the Worker: `dewitt-ar`
* Runtime bindings: `ASSETS` (static page files) and `DB` (Cloudflare D1 database)
* Admin password: read at runtime from the Cloudflare `ADMIN_PASSWORD` secret. It must be 12 to 256 characters. Do not put secret values in this repository.

## Repository layout

* `src/index.js` — Worker code: page routing, public API, admin login, and moderation.
* `public/` — page files served as static assets. Copied byte for byte from the live site on 2026-12-20:
  * `index.html` — public board page (served at `/`)
  * `styles.css` — styles for the public board and admin pages
  * `app.js` — browser code for the public board
  * `admin.html` — admin page (served at `/admin`)
  * `admin.js` — browser code for the admin page
  * `robots.txt` — crawler notes
* `migrations/` — database setup for Cloudflare D1:
  * `0001_schema.sql` — the tables used by the Worker: `towns`, `counties`, `board_counties`, `posts`, `replies`, `reports`, `activity`, `admin_sessions`
  * `0002_seed_boards.sql` — the 75 Arkansas county boards and 500 town boards, copied from the public `/api/towns` list of the live site on 2026-12-20
* `wrangler.jsonc` — Cloudflare deploy configuration.
* `package.json` — commands and the Wrangler tool.

## What is not known from the live site

* **D1 database id and name.** They are not visible from GitHub or the public site. `wrangler.jsonc` has a placeholder id (`00000000-0000-0000-0000-000000000000`) and the name `topix2`. Set the real values from your Cloudflare account before a deploy.
* **The exact live table definitions.** `migrations/0001_schema.sql` was rebuilt from the SQL queries in `src/index.js`. It was not exported from the live database. Column types and indexes may differ from the live database.
* **Live user data.** Posts, replies, reports, admin sessions, and activity records are not in this repository. Do not commit private user data or database exports.

## Deploy setup

**Warning:** the Worker name in `wrangler.jsonc` is `topix2-dewitt`, the live Worker. A deploy with this setup updates the live site. The database migration steps are only for a new, empty database. Do not run them against the live database.

1. Install the tool: `npm install`
2. Sign in to Cloudflare: `npx wrangler login`
3. Find the D1 database id: `npx wrangler d1 list`
4. Put the real id and name in `wrangler.jsonc` (`database_id`, `database_name`).
5. Set the admin password (only if it is not set): `npx wrangler secret put ADMIN_PASSWORD`
6. For a new, empty database only: `npx wrangler d1 migrations apply DB --remote`
7. Deploy: `npx wrangler deploy`

## Local development

1. `npm install`
2. `npx wrangler d1 migrations apply DB --local`
3. `npm run dev`
4. To try admin sign-in locally, create a `.dev.vars` file with `ADMIN_PASSWORD=your-test-password`. Never commit `.dev.vars`.

## Repository scope

Changes committed here do not automatically change the live Cloudflare Worker. A deploy is a separate step.

This repository is public. Do not commit passwords, API tokens, session values, private user data, database exports, or other secrets.
