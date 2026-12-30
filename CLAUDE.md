# CLAUDE.md

Guidance for Claude Code when working in `bnpl-mcp`.

## What this is

A **read-only MCP server** that exposes BNPL data to Claude for a merchant or
buyer, authenticated by a **personal access token (PAT)**. It is a thin proxy
over the `bnpl-server` REST API — it never touches Postgres and holds no
business logic. See the workspace root `CLAUDE.md` for how the repos fit
together.

Two transports (`src/index.js`), chosen by `MCP_TRANSPORT` or `--stdio`:
- **http** (default) — hosted/multi-user. `POST /mcp`; the PAT is read from each
  request's `Authorization: Bearer` header and forwarded to bnpl-server. A fresh
  stateless `McpServer` + transport is built per request, bound to that token.
- **stdio** (`--stdio`) — local/single-user. PAT from the `BNPL_PAT` env var.

`src/tools.js` registers the tools against an `apiClient` bound to one token;
`src/apiClient.js` is a per-caller factory (`createApiClient({ baseUrl, pat })`).

## Golden rules

- **Read-only.** Every tool is a `GET`. The server rejects any non-GET made with
  a PAT (`protect()` in `bnpl-server/src/middlewares/authMiddleware.js`). Do not
  add write tools here without first adding a server-side write path and an
  explicit confirmation design — and revisit the read-only PAT guarantee.
- **Don't re-implement authz.** Role scoping (buyer vs merchant) is enforced by
  the server's `requireRole`. Tools just call the endpoint and surface the
  result or the server's error; they must not decide access themselves.
- **One token = one user.** The PAT identifies the caller. There is no way to
  "act as" another user.
- **stdout is sacred in stdio mode.** It is the protocol channel — never
  `console.log`; use `console.error` for all logs (http mode uses it too).
- **PAT per request in http mode.** Never cache or share a token across
  requests, and never fall back to `BNPL_PAT` in http mode — each request's
  header identifies a different user.

## Contract with bnpl-server

Tools map 1:1 to endpoints (see README table). If a route's path or response
shape changes in `bnpl-server`, update the matching tool in `src/index.js`. New
self-serve read endpoints there are candidates for new tools here.

The PAT flow lives in `bnpl-server`: `utils/pat.js`, `controllers/patController.js`,
`routes/patRoutes.js` (`/api/pat`), and the Bearer branch of `protect()`.

## Config

Env vars (no `.env` auto-load in code; pass via client config, Render env, or
`node --env-file`):
- `MCP_TRANSPORT` — `http` (default) or `stdio`.
- `BNPL_API_URL` — backend base URL (default `https://bnpl-server.onrender.com`).
- `PORT` — http mode only; injected by Render.
- `BNPL_PAT` — stdio mode only (the single user's token).

## Commands

- `npm start` — http mode (Render start command).
- `npm run dev:stdio` — stdio with `--watch --env-file=.env`.
- `npm run inspect` — MCP Inspector (stdio) for manual tool testing.
