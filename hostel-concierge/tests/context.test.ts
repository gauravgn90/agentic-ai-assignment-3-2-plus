import { expect, it } from "vitest";
import { makeContext } from "../src/context";
import { ToolGateway } from "../src/gateway";
import { FakeSession } from "./fakes";

const CTX = makeContext("G001", "305");

it("blocks another room's booking before it reaches the MCP server", async () => {
  const s = new FakeSession();
  const gw = await new ToolGateway("booking", s, ["booking_get_my_booking"]).load();
  const out = JSON.parse(await gw.call("booking_get_my_booking", { requested_room: "204" }, CTX));
  expect(out.error).toBe("ACCESS_DENIED");
  expect(s.calls).toHaveLength(0);
});

it("ignores an LLM-supplied guest_id that differs from the logged-in guest", async () => {
  const s = new FakeSession();
  const gw = await new ToolGateway("booking", s, ["booking_get_my_booking"]).load();
  const out = JSON.parse(await gw.call("booking_get_my_booking", { guest_id: "G002" }, CTX));
  expect(out.error).toBe("ACCESS_DENIED");
  expect(s.calls).toHaveLength(0);
});

it("hides guest_id/room from the LLM and injects them from context", async () => {
  const s = new FakeSession();
  const gw = await new ToolGateway("booking", s, ["booking_get_my_booking"]).load();
  const props = gw.schemas[0].function.parameters.properties;
  expect(props.guest_id).toBeUndefined();
  expect(props.room).toBeUndefined();
  await gw.call("booking_get_my_booking", {}, CTX);
  expect(s.calls[0].arguments).toEqual({ guest_id: "G001", room: "305" });
});
