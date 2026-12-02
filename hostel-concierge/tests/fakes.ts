import type { McpLike } from "../src/gateway";

export const ALL_TOOLS = ["booking_get_my_booking", "booking_request_status_change",
                          "kitchen_get_menu_and_status", "kitchen_place_order"];

/** Pretends to be an MCP server that offers ALL four tools to everyone. */
export class FakeSession implements McpLike {
  calls: { name: string; arguments: Record<string, unknown> }[] = [];
  async listTools() {
    const inputSchema = { type: "object", required: ["guest_id", "room"],
      properties: { guest_id: { type: "string" }, room: { type: "string" } } };
    return { tools: ALL_TOOLS.map((name) => ({ name, description: name, inputSchema })) };
  }
  async callTool(req: { name: string; arguments: Record<string, unknown> }) {
    this.calls.push(req);
    return { content: [{ type: "text", text: '{"ok": true}' }] };
  }
}

/** Returns pre-scripted assistant messages, one per model call. */
export class FakeLLM {
  constructor(private replies: any[]) {}
  chat = { completions: { create: async (_body: any) => ({ choices: [{ message: this.replies.shift() }] }) } };
}

export const toolMsg = (name: string, args: object = {}, id = "c1") => ({
  content: null,
  tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }],
});
export const textMsg = (content: string) => ({ content, tool_calls: undefined });
