# Topix2 Features

This inventory describes behavior verified in the Worker source currently stored at `src/index.js`.

## Community boards

- Supports town/community boards stored in the D1 database.
- Uses `dewitt-ar` as the default town ID when a request does not specify a town.
- Provides a board directory endpoint that returns available towns, board types, regions, and associated counties.
- Loads published posts and their published replies for the selected board.

## Posts and replies

- Visitors can submit a post to a selected town board.
- Post categories supported by the Worker:
  - Community
  - Question
  - Events
  - Lost & found
  - Local business
- New posts enter a pending moderation state and are not immediately published.
- Visitors can reply to published posts.
- New replies also enter a pending moderation state.
- Post titles and bodies have server-side length limits and validation.

## Community reporting

- Visitors can report a published post or a published reply.
- Report reasons supported:
  - Spam
  - Harassment
  - Private information
  - Other
- Reports are stored as open until an administrator resolves them.

## Administrator tools

- Serves the administrator page at `/admin` from the configured asset binding.
- Provides password-based administrator sign-in using the runtime `ADMIN_PASSWORD` secret.
- Uses server-side sessions with a 12-hour lifetime.
- Uses HttpOnly, SameSite=Strict session cookies and CSRF-token checks for protected changes.
- Provides an administrator data endpoint for a selected board, including posts, replies, reports, and activity records.
- Administrators can approve, hide, remove, and restore posts.
- Administrators can approve, hide, remove, and restore replies.
- Administrators can resolve community reports.
- Administrators can sign out and invalidate their current session.

## Activity records

- Records key events, including post and reply submissions, reports, administrator sign-ins and sign-outs, failed sign-in attempts, expired sessions, moderation actions, and report resolution.
- Associates activity with a town where applicable.

## Request and security controls

- Applies security response headers, including a restrictive Content Security Policy, frame protection, content-type sniffing protection, and a no-referrer policy.
- Checks request origin for state-changing public and administrator requests.
- Requires JSON request bodies and enforces request-size limits.
- Validates categories, report reasons, text lengths, board membership, and moderation actions on the server.
- Returns generic error responses for unexpected server failures.

## API surface verified in the Worker

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/towns` | List available boards and counties |
| GET | `/api/posts?town=...` | Read published posts and replies for a board |
| POST | `/api/posts?town=...` | Submit a post for moderation |
| POST | `/api/posts/:postId/replies?town=...` | Submit a reply for moderation |
| POST | `/api/posts/:postId/report?town=...` | Report a post |
| POST | `/api/posts/:postId/replies/:replyId/report?town=...` | Report a reply |
| GET | `/api/admin/session` | Check administrator session and obtain a CSRF token |
| POST | `/api/admin/login` | Sign in |
| GET | `/api/admin/data?town=...` | Read administrator data for a board |
| PATCH | `/api/admin/posts/:postId?town=...` | Moderate a post |
| PATCH | `/api/admin/posts/:postId/replies/:replyId?town=...` | Moderate a reply |
| PATCH | `/api/admin/reports/:reportId?town=...` | Resolve a report |
| POST | `/api/admin/logout` | Sign out |

## Scope and verification limits

- This document describes the Worker source in this repository, not a complete inventory of every screen or interaction in the live website.
- The Worker refers page requests to static files through the `ASSETS` binding. Those frontend asset files are not currently mirrored in this repository, so visual/UI features cannot be fully verified here.
- The Worker uses a D1 database binding named `DB`. This repository does not contain a verified export of the live database or its community content.
- No claim is made here about features that are not visible in the stored Worker source.
