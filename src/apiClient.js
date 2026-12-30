// src/apiClient.js
//
// Thin wrapper around the bnpl-server REST API. The MCP server never talks to
// the database directly — it calls the same endpoints the web apps use, so all
// identity scoping and role gating in the server is reused as-is.
//
// Auth is a Personal Access Token (PAT) sent as `Authorization: Bearer <pat>`.
// The server only honours PATs on GET requests, so this client is read-only by
// construction.
//
// A client is bound to ONE token. In HTTP (multi-user) mode a fresh client is
// created per request from that request's Authorization header; in stdio mode
// a single client is created from the BNPL_PAT env var.

export const DEFAULT_BASE_URL = "https://bnpl-server.onrender.com";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function createApiClient({ baseUrl, pat }) {
  const base = (baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");

  // GET a path (e.g. "/api/order/my") with optional query params.
  // Returns the parsed JSON body. Throws ApiError on a non-2xx response.
  async function apiGet(path, query) {
    if (!pat) {
      throw new ApiError(
        401,
        "No access token provided. Supply a personal access token via the Authorization header (HTTP) or the BNPL_PAT env var (stdio).",
      );
    }

    const url = new URL(base + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }

    let res;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${pat}`,
          Accept: "application/json",
        },
      });
    } catch (err) {
      throw new ApiError(0, `Could not reach BNPL API at ${base}: ${err.message}`);
    }

    const raw = await res.text();
    let body;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = raw;
    }

    if (!res.ok) {
      const msg = (body && typeof body === "object" && body.message) || raw || res.statusText;
      throw new ApiError(res.status, msg);
    }

    return body;
  }

  return { apiGet };
}
