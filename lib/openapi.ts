import { TOOLS } from "./tools";

/**
 * OpenAPI 3.1 description of the REST API plus the MCP surface.
 * MCP tools are not REST operations, so they are documented under the
 * `x-mcp-tools` extension with their exact JSON Schemas (the same objects
 * served by tools/list), and POST /mcp documents the JSON-RPC envelope.
 */
const errorResponse = {
  description: "Error envelope",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message", "request_id"],
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string" },
              request_id: { type: ["string", "null"] },
              details: { description: "Per-field validation issues when applicable" },
            },
          },
        },
      },
    },
  },
};

const profileSchema = {
  type: "object",
  properties: {
    diet: { type: "string", enum: ["veg", "jain", "eggetarian", "nonveg"] },
    allergens: { type: "array", items: { type: "string" }, example: ["peanut"] },
    city: { type: "string", example: "Bengaluru" },
    budget: { type: "number", example: 500 },
    address: { type: "string" },
    name: { type: "string" },
    email: { type: "string", format: "email" },
    lat: { type: "number" },
    lng: { type: "number" },
  },
};

const jsonBody = (schema: unknown, required = true) => ({
  required,
  content: { "application/json": { schema } },
});
const ok = (description: string) => ({ description, content: { "application/json": { schema: { type: "object" } } } });
const secured = [{ bearerAuth: [] }];

export function openApiSpec() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Twiggy Genie API",
      version: "1.0.0",
      description:
        "Food ordering for AI assistants: REST for the web app, MCP (Streamable HTTP, JSON-RPC 2.0) at POST /mcp for agents. " +
        "Guardrails (allergen, diet/Jain, closed restaurant, confirmation-before-order, ₹2000 re-confirmation) are enforced in code on every path. " +
        "Rate limits: eval token 60/min/IP, MCP 300/min/token, auth 30/min/IP, chat 120/min/token (X-RateLimit-* headers on responses).",
    },
    servers: [{ url: "/", description: "This deployment" }],
    tags: [
      { name: "auth" },
      { name: "catalog" },
      { name: "cart" },
      { name: "orders" },
      { name: "agent" },
      { name: "ops" },
      { name: "mcp" },
    ],
    paths: {
      "/api/eval/token": {
        post: {
          tags: ["auth"],
          summary: "Mint an eval bearer token from a profile (eval contract)",
          requestBody: jsonBody(profileSchema, false),
          responses: {
            "200": ok("{ token, user_id, profile, mcp_endpoint }"),
            "400": errorResponse,
            "429": errorResponse,
          },
        },
        get: { tags: ["auth"], summary: "Usage hint", responses: { "200": ok("Usage") } },
      },
      "/api/auth/signup": {
        post: {
          tags: ["auth"],
          summary: "Create an account",
          requestBody: jsonBody({
            ...profileSchema,
            required: ["email", "password"],
            properties: { ...profileSchema.properties, password: { type: "string", minLength: 6 } },
          }),
          responses: { "201": ok("{ token, user_id, profile }"), "400": errorResponse, "429": errorResponse },
        },
      },
      "/api/auth/login": {
        post: {
          tags: ["auth"],
          summary: "Log in (demo: demo@twiggy.app / demo1234)",
          requestBody: jsonBody({
            type: "object",
            required: ["email", "password"],
            properties: { email: { type: "string", format: "email" }, password: { type: "string" } },
          }),
          responses: { "200": ok("{ token, user_id, profile }"), "401": errorResponse, "429": errorResponse },
        },
      },
      "/api/profile": {
        get: {
          tags: ["auth"],
          summary: "Current user + profile from the bearer token",
          security: secured,
          responses: { "200": ok("{ user_id, profile }"), "401": errorResponse },
        },
      },
      "/api/restaurants": {
        get: {
          tags: ["catalog"],
          summary: "Search restaurants (only diet/allergen-safe dishes counted)",
          security: secured,
          parameters: [
            { name: "query", in: "query", schema: { type: "string" } },
            { name: "cuisine", in: "query", schema: { type: "string" } },
            { name: "city", in: "query", schema: { type: "string" } },
            { name: "max_price", in: "query", schema: { type: "number" } },
            { name: "min_rating", in: "query", schema: { type: "number" } },
            { name: "max_eta_minutes", in: "query", schema: { type: "number" } },
            { name: "spice_level", in: "query", schema: { type: "number" } },
            { name: "veg_only", in: "query", schema: { type: "boolean" } },
            { name: "limit", in: "query", schema: { type: "number" } },
          ],
          responses: { "200": ok("{ city, count, restaurants[] }"), "400": errorResponse, "401": errorResponse },
        },
      },
      "/api/restaurants/{id}/menu": {
        get: {
          tags: ["catalog"],
          summary: "Menu with per-dish safe_for_you guardrail marking",
          security: secured,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" }, example: "R001" },
            { name: "safe_only", in: "query", schema: { type: "boolean" } },
            { name: "max_price", in: "query", schema: { type: "number" } },
            { name: "query", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": ok("{ restaurant, dishes[] }"), "401": errorResponse, "404": errorResponse },
        },
      },
      "/api/cart": {
        get: {
          tags: ["cart"],
          summary: "View cart with itemised bill",
          security: secured,
          parameters: [{ name: "cart_id", in: "query", schema: { type: "string" } }],
          responses: { "200": ok("{ cart }"), "401": errorResponse },
        },
        post: {
          tags: ["cart"],
          summary: "Add a dish to the cart (guardrails enforced)",
          security: secured,
          requestBody: jsonBody({
            type: "object",
            required: ["dish_id"],
            properties: {
              dish_id: { type: "string", example: "D0001" },
              quantity: { type: "number" },
              cart_id: { type: "string" },
              replace_cart: { type: "boolean" },
            },
          }),
          responses: { "200": ok("{ added, cart }"), "400": errorResponse, "401": errorResponse, "404": errorResponse },
        },
        delete: {
          tags: ["cart"],
          summary: "Clear the cart",
          security: secured,
          responses: { "200": ok("{ cart }"), "401": errorResponse },
        },
      },
      "/api/orders": {
        post: {
          tags: ["orders"],
          summary: "Order actions: preview | place | track | cancel",
          security: secured,
          requestBody: jsonBody({
            type: "object",
            required: ["action"],
            properties: {
              action: { type: "string", enum: ["preview", "place", "track", "cancel"] },
              cart_id: { type: "string" },
              confirmation_id: { type: "string", description: "From preview; required to place" },
              confirm_high_value: { type: "boolean", description: "Required above ₹2000" },
              order_id: { type: "string" },
            },
          }),
          responses: { "200": ok("Action result"), "400": errorResponse, "401": errorResponse, "404": errorResponse },
        },
        get: {
          tags: ["orders"],
          summary: "Track an order by order_id",
          security: secured,
          parameters: [{ name: "order_id", in: "query", required: true, schema: { type: "string" } }],
          responses: { "200": ok("{ order }"), "401": errorResponse, "404": errorResponse },
        },
      },
      "/api/chat": {
        post: {
          tags: ["agent"],
          summary: "Genie chat (Server-Sent Events: tool trace, text, cart events)",
          security: secured,
          requestBody: jsonBody({
            type: "object",
            required: ["message"],
            properties: {
              message: { type: "string", maxLength: 4000 },
              history: { type: "array", items: { type: "object" } },
              lang: { type: "string", enum: ["en", "hi", "ta", "te", "kn"] },
            },
          }),
          responses: {
            "200": {
              description: "text/event-stream",
              content: { "text/event-stream": { schema: { type: "string" } } },
            },
            "400": errorResponse,
            "401": errorResponse,
            "429": errorResponse,
          },
        },
      },
      "/mcp": {
        get: { tags: ["mcp"], summary: "MCP server info + tool names", responses: { "200": ok("Server info") } },
        post: {
          tags: ["mcp"],
          summary: "MCP Streamable HTTP endpoint (JSON-RPC 2.0: initialize, ping, tools/list, tools/call)",
          security: secured,
          requestBody: jsonBody({
            type: "object",
            required: ["jsonrpc", "method"],
            properties: {
              jsonrpc: { type: "string", enum: ["2.0"] },
              id: { type: ["string", "number", "null"] },
              method: {
                type: "string",
                enum: ["initialize", "ping", "tools/list", "tools/call", "notifications/initialized"],
              },
              params: {
                type: "object",
                properties: {
                  name: { type: "string", enum: TOOLS.map((t) => t.name) },
                  arguments: { type: "object", description: "Per-tool schema: see x-mcp-tools" },
                },
              },
            },
          }),
          responses: {
            "200": ok("JSON-RPC result (tool errors: result.isError=true with {error:{code,message}})"),
            "202": { description: "Notification accepted, no reply" },
            "401": errorResponse,
            "429": errorResponse,
          },
        },
      },
      "/api/health": {
        get: {
          tags: ["ops"],
          summary: "Liveness + catalog check (no auth)",
          responses: { "200": ok("{ status: 'ok', uptime_seconds, checks }") },
        },
      },
      "/api/metrics": {
        get: {
          tags: ["ops"],
          summary: "In-memory counters: HTTP, tool calls, guardrail blocks, orders, latency (per instance)",
          responses: { "200": ok("Metrics snapshot"), "401": errorResponse },
        },
      },
      "/api/openapi.json": {
        get: { tags: ["ops"], summary: "This OpenAPI 3.1 document", responses: { "200": ok("OpenAPI spec") } },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Token from POST /api/eval/token, /api/auth/signup or /api/auth/login",
        },
      },
      schemas: { Profile: profileSchema },
    },
    "x-mcp-tools": TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  };
}
