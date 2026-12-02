/** MCP server (stdio). Never write to stdout here, because stdout carries the MCP protocol. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as hostel from "./hostel";

const server = new McpServer({ name: "sunrise-hostel", version: "1.0.0" });
const reply = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });

// ---- Booking tools ----
server.registerTool("booking_get_my_booking", {
  description: "Show the logged-in guest's booking: name, room, check-in date, checkout date, status.",
  inputSchema: { guest_id: z.string(), room: z.string() },
}, async ({ guest_id, room }) => reply(hostel.getMyBooking(guest_id, room)));

server.registerTool("booking_request_status_change", {
  description: "Request a check-in or checkout for the logged-in guest. Needs guest approval. " +
    "action: 'check_in' or 'check_out'. requested_time: ISO like 2026-12-04T07:00 (empty = now).",
  inputSchema: {
    guest_id: z.string(), room: z.string(),
    action: z.enum(["check_in", "check_out"]),
    requested_time: z.string().optional(),
    dry_run: z.boolean().optional(),
  },
}, async (a) => reply(hostel.requestStatusChange(a.guest_id, a.room, a.action, a.requested_time ?? "", a.dry_run ?? false)));

// ---- Kitchen tools ----
server.registerTool("kitchen_get_menu_and_status", {
  description: "Show the menu (price, allergens, stock), kitchen hours, and whether the kitchen is open now.",
  inputSchema: {},
}, async () => reply(hostel.getMenuAndStatus()));

server.registerTool("kitchen_place_order", {
  description: "Place a food order delivered to the guest's room. Needs guest approval. " +
    'items: map of exact menu item name to quantity, e.g. {"Veg Sandwich": 1, "Coffee": 1}.',
  inputSchema: {
    guest_id: z.string(), room: z.string(),
    items: z.record(z.string(), z.number().int()),
    dry_run: z.boolean().optional(),
  },
}, async (a) => reply(hostel.placeOrder(a.guest_id, a.room, a.items, a.dry_run ?? false)));

await server.connect(new StdioServerTransport());
console.error("sunrise-hostel MCP server running on stdio");
