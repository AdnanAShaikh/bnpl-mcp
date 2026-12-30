#!/usr/bin/env node
// src/index.js
//
// bnpl-mcp — a read-only MCP server that lets Claude answer questions about a
// merchant's or buyer's BNPL data without them opening the web app.
//
// Two transports:
//   • http  (default)  — for hosting (e.g. Render). Multi-user: each request
//                        carries the user's PAT in the Authorization header,
//                        which is forwarded to bnpl-server. Endpoint: POST /mcp
//   • stdio (--stdio)  — for local dev / a single-user desktop connector. The
//                        PAT comes from the BNPL_PAT env var.
//
// Pick with MCP_TRANSPORT=stdio|http, or the --stdio flag. Default is http.
//
// Every tool is a GET; bnpl-server rejects any write made with a PAT, so this
// whole surface is read-only regardless of transport.

import express from "express";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { createApiClient, DEFAULT_BASE_URL } from "./apiClient.js";
import { registerTools } from "./tools.js";

const BASE_URL = process.env.BNPL_API_URL || DEFAULT_BASE_URL;
const MCP_PATH = "/mcp";

// Build a fresh MCP server bound to one user's API client. In HTTP mode we make
// a new one per request (stateless, multi-user); in stdio mode, one for the
// process.
function buildServer(client) {
  const server = new McpServer({ name: "bnpl-mcp", version: "0.2.0" });
  registerTools(server, client);
  return server;
}

function jsonRpcError(code, message) {
  return { jsonrpc: "2.0", error: { code, message }, id: null };
}

const transport =
  process.env.MCP_TRANSPORT || (process.argv.includes("--stdio") ? "stdio" : "http");

if (transport === "stdio") {
  // ── Local / single-user: PAT from env ────────────────────────────────────────
  const client = createApiClient({ baseUrl: BASE_URL, pat: process.env.BNPL_PAT });
  const server = buildServer(client);
  await server.connect(new StdioServerTransport());
  // stdout is the protocol channel in stdio mode — log only to stderr.
  console.error(`bnpl-mcp running on stdio (api: ${BASE_URL})`);
} else {
  // ── Hosted / multi-user: PAT from each request's Authorization header ────────
  const app = express();
  app.use(express.json());

  const PORT = Number(process.env.PORT) || 3000;

  // Health check (Render pings this; also a friendly landing response).
  app.get("/", (_req, res) => res.status(200).send("bnpl-mcp running"));

  app.post(MCP_PATH, async (req, res) => {
    const authHeader = req.headers.authorization;
    const pat = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (!pat) {
      return res
        .status(401)
        .json(jsonRpcError(-32001, "Missing credentials. Send 'Authorization: Bearer <token>'."));
    }

    // Stateless: a fresh server + transport per request, bound to this user's PAT.
    const client = createApiClient({ baseUrl: BASE_URL, pat });
    const server = buildServer(client);
    const httpTransport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

    res.on("close", () => {
      httpTransport.close();
      server.close();
    });

    try {
      await server.connect(httpTransport);
      await httpTransport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("Error handling MCP request:", err);
      if (!res.headersSent) {
        res.status(500).json(jsonRpcError(-32603, "Internal server error"));
      }
    }
  });

  // Stateless servers don't use the GET (server->client stream) or DELETE
  // (session teardown) methods.
  const methodNotAllowed = (_req, res) =>
    res.status(405).json(jsonRpcError(-32000, "Method not allowed. Use POST."));
  app.get(MCP_PATH, methodNotAllowed);
  app.delete(MCP_PATH, methodNotAllowed);

  app.listen(PORT, () => {
    console.error(`bnpl-mcp (http) listening on :${PORT}${MCP_PATH} (api: ${BASE_URL})`);
  });
}
