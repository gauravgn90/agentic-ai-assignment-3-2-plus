/** Starts the REAL MCP server over stdio, exactly like the app does, and checks the specialists' view of it. */
import { cpSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ROOT, loadSettings } from "../src/config";
import { makeContext } from "../src/context";
import { ToolGateway } from "../src/gateway";

const CTX = makeContext("G001", "305");
const settings = loadSettings();
let client: Client;

beforeAll(async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hostel-mcp-"));
  cpSync(path.join(ROOT, "data", "seed"), dir, { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string>;
  client = new Client({ name: "integration-test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", path.join(ROOT, "src", "mcpServer.ts")],
    cwd: ROOT,
    env: { ...env, HOSTEL_DATA_DIR: dir, HOSTEL_NOW: "2026-12-03T08:15", DEMO_FORCE_LOOP: "" },
  }));
}, 30_000);

afterAll(async () => {
  await client?.close();
});

it("server exposes all four tools", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    "booking_get_my_booking", "booking_request_status_change",
    "kitchen_get_menu_and_status", "kitchen_place_order",
  ]);
});

it("kitchen specialist only sees kitchen tools, and reads the menu with context injected", async () => {
  const gw = await new ToolGateway("kitchen", client as any, settings.allowed_tools.kitchen).load();
  expect(gw.schemas.map((s) => s.function.name).sort()).toEqual(["kitchen_get_menu_and_status", "kitchen_place_order"]);
  const order = gw.schemas.find((s) => s.function.name === "kitchen_place_order")!;
  expect(Object.keys(order.function.parameters.properties).sort()).toEqual(["items", "requested_room"]);
  const menu = JSON.parse(await gw.call("kitchen_get_menu_and_status", {}, CTX));
  expect(menu.kitchen.open).toBe(true);
});

it("dry-run preview of an order works over MCP and changes nothing", async () => {
  const gw = await new ToolGateway("kitchen", client as any, settings.allowed_tools.kitchen).load();
  const [ok, text] = await gw.preview("kitchen_place_order", { items: { "Veg Sandwich": 1, Coffee: 1 } }, CTX);
  expect(ok).toBe(true);
  expect(JSON.parse(text).order.total).toBe(180);
});

it("booking specialist reads own booking; room 204 is blocked", async () => {
  const gw = await new ToolGateway("booking", client as any, settings.allowed_tools.booking).load();
  const mine = JSON.parse(await gw.call("booking_get_my_booking", {}, CTX));
  expect(mine.booking.room).toBe("305");
  const other = JSON.parse(await gw.call("booking_get_my_booking", { requested_room: "204" }, CTX));
  expect(other.error).toBe("ACCESS_DENIED");
});
