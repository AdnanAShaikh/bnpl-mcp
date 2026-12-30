# bnpl-mcp

A small **read-only** [MCP](https://modelcontextprotocol.io) server that lets Claude
answer questions about a BNPL merchant's or buyer's data — orders, products,
buyers, marketplace — **without opening the web app**.

It does not touch the database. Every tool calls the existing `bnpl-server`

REST API with a **personal access token (PAT)**, so all identity and role
scoping on the server is reused. The server only accepts a PAT on `GET`
requests, so this connector cannot change anything.

```
Claude ──(MCP tools)──▶ bnpl-mcp ──(Authorization: Bearer <PAT>)──▶ bnpl-server ──▶ Postgres
```

## Two transports

| Mode | Use | How it gets the PAT | Endpoint |
|---|---|---|---|
| **http** (default) | Hosted (Render) — many users | Each request's `Authorization` header | `POST /mcp` |
| **stdio** (`--stdio`) | Local / single user | `BNPL_PAT` env var | — |

Select with `MCP_TRANSPORT=http|stdio` or the `--stdio` flag.

## 1. Get a token

While logged into the BNPL web app (as a MERCHANT or BUYER), create a token:

```
POST /api/pat          { "name": "Claude MCP" }   // optional: "expiresInDays": 90
→ { "token": "bnpl_pat_…", ... }                  // shown ONCE — copy it
```

Manage tokens: `GET /api/pat` (list), `DELETE /api/pat/:id` (revoke).
One token = one user; each merchant/buyer uses their own.

## 2. Install

```bash
cd bnpl-mcp
npm install
```

## 3a. Run hosted (Render)

Deploy as a **Web Service**:

- Build command: `npm install`
- Start command: `npm start`   _(http mode is the default)_
- Env: `BNPL_API_URL=https://bnpl-server.onrender.com` _(PORT is injected by Render — don't set it)_

Health check path: `/`. Your MCP endpoint will be `https://<service>.onrender.com/mcp`.

> **Free tier sleeps when idle** → the first request after a nap can take 30–60s
> and may time out the connection. Use a paid instance or a keep-warm ping for
> anything real.

Then add it in Claude → **Settings → Connectors → Add custom connector**:

- URL: `https://<service>.onrender.com/mcp`
- Request header: `Authorization` = `Bearer bnpl_pat_…`

  (Request-header auth is still rolling out in Claude. If you don't see a header
  field, that account is OAuth-only — see "Next steps" below.)

Or from **Claude Code**:

```bash
claude mcp add --transport http bnpl https://<service>.onrender.com/mcp \
  --header "Authorization: Bearer bnpl_pat_…"
```

## 3b. Run locally (stdio)

```bash
cp .env.example .env     # set BNPL_PAT (+ BNPL_API_URL for localhost)
npm run dev:stdio        # node --watch --env-file=.env ... --stdio
npm run inspect          # or: MCP Inspector for manual tool testing
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "bnpl": {
      "command": "node",
      "args": ["/Users/adnan/Desktop/work/bnpl-project/bnpl-mcp/src/index.js", "--stdio"],
      "env": {
        "BNPL_API_URL": "https://bnpl-server.onrender.com",
        "BNPL_PAT": "bnpl_pat_…"
      }
    }
  }
}
```

## Tools (all read-only)

| Tool | For | Backing endpoint |
|---|---|---|
| `whoami` | both | `GET /api/pat/whoami` |
| `get_my_orders` | both | `GET /api/order/my` |
| `list_products` | both | `GET /api/product/all` |
| `get_product` | both | `GET /api/product/:id` |
| `get_my_buyer_profile` | buyer | `GET /api/buyer/me` |
| `browse_marketplace` | buyer | `GET /api/buyer/marketplace` |
| `get_marketplace_merchant` | buyer | `GET /api/buyer/marketplace/:id` |
| `get_my_products` | merchant | `GET /api/product/my` |
| `get_my_buyers` | merchant | `GET /api/buyer/merchant/buyers` |

Buyer-only tools return a clear error on merchant accounts and vice-versa — the
server's `requireRole` gate decides, not this client.

## Next steps (by design)

- **OAuth** — nicer "Sign in with BNPL" UX than a pasted token, and the fallback
  if an account lacks the request-header field. Would add an OAuth layer; tools
  and `apiClient` stay as-is.
- **Admin realm** — deferred; start with merchant + buyer.
- **Writes** — PATs are GET-only on the server; writes need a separate design.
