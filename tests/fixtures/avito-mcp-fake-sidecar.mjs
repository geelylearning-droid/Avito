import { createInterface } from "node:readline";

if (process.env.AVITO_MCP_MODE !== "read_only") process.exit(21);
const allowed = new Set((process.env.AVITO_MCP_ALLOW_TOOLS ?? "").split(","));
if (!allowed.has("user_get_user_balance") || allowed.has("items_update_price")) process.exit(22);

const lines = createInterface({ input: process.stdin });
function send(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}
lines.on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { process.exit(23); }
  if (message.method === "initialize") {
    send(message.id, {
      protocolVersion: "2025-11-25",
      capabilities: { tools: {} },
      serverInfo: { name: "avito-mcp-test-fixture", version: "0.0.0" },
    });
  } else if (message.method === "tools/list") {
    send(message.id, {
      tools: [{
        name: "user_get_user_balance",
        description: "Read fictional test balance",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
      }, {
        name: "items_get_items_info",
        description: "Read fictional listing inventory",
        inputSchema: { type: "object", properties: { page: { type: "integer" }, per_page: { type: "integer" } }, required: ["page", "per_page"] },
      }, {
        name: "autoload_user_docs_tree",
        description: "Read fictional Avito category tree",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
      }, {
        name: "autoload_user_docs_node_fields",
        description: "Read fictional Avito category fields",
        inputSchema: { type: "object", properties: { node_slug: { type: "string" } }, required: ["node_slug"] },
      }, {
        name: "items_update_price",
        description: "Mutation deliberately exposed by the fixture to test the application boundary",
        inputSchema: { type: "object", properties: { price: { type: "integer" } } },
      }],
    });
  } else if (message.method === "tools/call") {
    if (message.params?.name === "autoload_user_docs_tree") {
      send(message.id, {
        content: [{ type: "text", text: "Fictional Avito category tree" }],
        structuredContent: { categories: [{ name: "Недвижимость", slug: "realty", nested: [{ name: "Квартиры", slug: "flats", nested: [{ name: "Продажа квартир", slug: "sale-flats", nested: [] }] }] }] },
      });
    } else if (message.params?.name === "autoload_user_docs_node_fields") {
      send(message.id, {
        content: [{ type: "text", text: "Fictional category fields" }],
        structuredContent: {
          node: { name: "Продажа квартир", slug: message.params?.arguments?.node_slug },
                    fields: [
            { tag: "Title", feed_format: ["xml"], content: [{ field_type: "input", data_type: "string", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Description", feed_format: ["xml"], content: [{ field_type: "input", data_type: "string", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "City", feed_format: ["xml"], content: [{ field_type: "input", data_type: "string", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "NewDevelopmentName", feed_format: ["xml"], content: [{ field_type: "input", data_type: "string", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Price", feed_format: ["xml"], content: [{ field_type: "input", data_type: "integer", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Square", feed_format: ["xml"], content: [{ field_type: "input", data_type: "float", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Rooms", feed_format: ["xml"], content: [{ field_type: "input", data_type: "integer", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Floor", feed_format: ["xml"], content: [{ field_type: "input", data_type: "integer", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
            { tag: "Floors", feed_format: ["xml"], content: [{ field_type: "input", data_type: "integer", required: true, values: [], dependencies: [], dependencies_text: [], warnings: [] }], children: [] },
          ],
        },
      });
    } else if (message.params?.name === "items_get_items_info") {
      const page = message.params?.arguments?.page;
      const per_page = message.params?.arguments?.per_page;
      send(message.id, {
        content: [{ type: "text", text: "Fictional listing inventory" }],
        structuredContent: {
          meta: { page, per_page, pages: 1 },
          resources: page === 1 ? [{ id: 987654, status: "active", title: "Fictional two-bedroom apartment" }] : [],
        },
      });
    } else if (message.params?.name !== "user_get_user_balance") {
      send(message.id, { content: [{ type: "text", text: "blocked" }], isError: true });
    } else {
      send(message.id, {
        content: [{ type: "text", text: "Fictional balance: 5000 RUB" }],
        structuredContent: { real: 5000, bonus: 0, currency: "RUB", fixture: true },
      });
    }
  }
});
