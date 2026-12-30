// src/tools.js
//
// Registers the read-only BNPL tools on a McpServer. Each tool maps 1:1 to a
// bnpl-server GET endpoint; role scoping (buyer vs merchant) is enforced by the
// server, not here. `client` is an apiClient bound to one user's PAT.

import { z } from "zod";

import { ApiError } from "./apiClient.js";

export function registerTools(server, client) {
  // Wrap a GET-backed tool so API errors come back as readable tool errors
  // instead of crashing the request.
  function tool(name, config, run) {
    server.registerTool(name, config, async (args) => {
      try {
        const data = await run(args ?? {});
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      } catch (err) {
        const text =
          err instanceof ApiError
            ? `Request failed (${err.status || "network"}): ${err.message}`
            : `Unexpected error: ${err.message}`;
        return { content: [{ type: "text", text }], isError: true };
      }
    });
  }

  // ── Identity ────────────────────────────────────────────────────────────────
  tool(
    "whoami",
    {
      title: "Who am I",
      description:
        "Return the signed-in BNPL user's identity and role (MERCHANT or BUYER). " +
        "Call this first to decide which other tools apply: buyer tools vs merchant tools.",
      inputSchema: {},
    },
    () => client.apiGet("/api/pat/whoami"),
  );

  // ── Shared ────────────────────────────────────────────────────────────────
  tool(
    "get_my_orders",
    {
      title: "My orders",
      description:
        "List the signed-in user's orders. Works for both buyers (their purchases) " +
        "and merchants (orders placed with them). Optionally filter by status.",
      inputSchema: {
        status: z
          .string()
          .optional()
          .describe("Optional order status filter, e.g. PENDING, CONFIRMED, CANCELLED."),
      },
    },
    ({ status }) => client.apiGet("/api/order/my", { status }),
  );

  tool(
    "list_products",
    {
      title: "List products",
      description: "List all products available on the platform.",
      inputSchema: {},
    },
    () => client.apiGet("/api/product/all"),
  );

  tool(
    "get_product",
    {
      title: "Get product",
      description: "Get a single product by its numeric id.",
      inputSchema: {
        productId: z.number().int().describe("The product's numeric id."),
      },
    },
    ({ productId }) => client.apiGet(`/api/product/${productId}`),
  );

  // ── Buyer ─────────────────────────────────────────────────────────────────
  tool(
    "get_my_buyer_profile",
    {
      title: "My buyer profile",
      description:
        "Buyer accounts only. Return the buyer's profile, company details, and the " +
        "payment plans they are eligible for. Returns an error for non-buyer accounts.",
      inputSchema: {},
    },
    () => client.apiGet("/api/buyer/me"),
  );

  tool(
    "browse_marketplace",
    {
      title: "Browse marketplace",
      description:
        "Buyer accounts only. List the merchants a buyer can browse in the marketplace.",
      inputSchema: {},
    },
    () => client.apiGet("/api/buyer/marketplace"),
  );

  tool(
    "get_marketplace_merchant",
    {
      title: "Marketplace merchant",
      description:
        "Buyer accounts only. Get one marketplace merchant and its products by merchant id.",
      inputSchema: {
        merchantId: z.number().int().describe("The merchant's numeric id."),
      },
    },
    ({ merchantId }) => client.apiGet(`/api/buyer/marketplace/${merchantId}`),
  );

  // ── Merchant ────────────────────────────────────────────────────────────────
  tool(
    "get_my_products",
    {
      title: "My products",
      description:
        "Merchant accounts only. List the products owned by the signed-in merchant.",
      inputSchema: {},
    },
    () => client.apiGet("/api/product/my"),
  );

  tool(
    "get_my_buyers",
    {
      title: "My buyers",
      description:
        "Merchant accounts only. List the buyers associated with the signed-in merchant.",
      inputSchema: {},
    },
    () => client.apiGet("/api/buyer/merchant/buyers"),
  );
}
