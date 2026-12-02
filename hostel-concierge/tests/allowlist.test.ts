import { describe, expect, it } from "vitest";
import { loadSettings } from "../src/config";
import { makeContext } from "../src/context";
import { ToolNotAllowed } from "../src/errors";
import { ToolGateway } from "../src/gateway";
import { FakeSession } from "./fakes";

const ALLOWED = loadSettings().allowed_tools;
const CTX = makeContext("G001", "305");
const names = (gw: ToolGateway) => new Set(gw.schemas.map((s) => s.function.name));

describe("tool allow-lists (enforced in code)", () => {
  it("Kitchen specialist cannot get a Booking tool", async () => {
    const gw = await new ToolGateway("kitchen", new FakeSession(), ALLOWED.kitchen).load();
    expect(names(gw)).toEqual(new Set(["kitchen_get_menu_and_status", "kitchen_place_order"]));
    await expect(gw.call("booking_get_my_booking", {}, CTX)).rejects.toBeInstanceOf(ToolNotAllowed);
  });

  it("Booking specialist cannot get a Kitchen tool", async () => {
    const gw = await new ToolGateway("booking", new FakeSession(), ALLOWED.booking).load();
    expect(names(gw)).toEqual(new Set(["booking_get_my_booking", "booking_request_status_change"]));
    await expect(gw.call("kitchen_place_order", {}, CTX)).rejects.toBeInstanceOf(ToolNotAllowed);
  });
});
