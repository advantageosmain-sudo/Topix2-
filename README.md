# Topix2

Topix2 is a community discussion board application. This repository tracks the application source mirrored from the deployed Cloudflare Worker.

## Current deployment

- Worker: `topix2-dewitt`
- Worker URL: https://topix2-dewitt.advantage-os-main.workers.dev
- Default town ID in the Worker: `dewitt-ar`
- Runtime bindings observed: `ASSETS` (static assets) and `DB` (Cloudflare D1)
- Admin password is read at runtime from the Cloudflare `ADMIN_PASSWORD` secret binding. Do not put secret values in this repository.

## Repository scope

- `src/index.js` is the Worker JavaScript source retrieved from Cloudflare.
- `public/index.html`, `public/admin.html`, `public/styles.css`, `public/app.js`, and `public/admin.js` are read-only copies retrieved from the deployed `ASSETS` binding. They were added for source backup; no live deployment was changed.
- A reproducible deployment configuration has not been added yet because the exact asset inventory and D1 resource identifier still need to be captured.
- This repository is public. Do not commit passwords, API tokens, session values, private user data, database exports, or other secrets.

## Important

This repository is a source-control starting point, not a deployment pipeline. Changes committed here do not automatically change the live Cloudflare Worker. Keep production changes separate until the source, assets, bindings, and deployment process are fully verified.
