import { cpSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { ROOT } from "../src/config";
import * as hostel from "../src/hostel";

beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hostel-"));
  cpSync(path.join(ROOT, "data", "seed"), dir, { recursive: true });
  process.env.HOSTEL_DATA_DIR = dir;
  process.env.HOSTEL_NOW = "2026-12-03T08:15";
  delete process.env.DEMO_FORCE_LOOP;
});

it("refuses when the kitchen is closed", () => {
  process.env.HOSTEL_NOW = "2026-12-03T16:00";
  const r = hostel.placeOrder("G001", "305", { Coffee: 1 });
  expect(r.error).toBe("KITCHEN_CLOSED");
  expect(r.message).toContain("Dinner starts at 19:00");
});

it("refuses an out-of-stock item", () => {
  expect(hostel.placeOrder("G001", "305", { "Fresh Orange Juice": 1 }).error).toBe("OUT_OF_STOCK");
});

it("reports booking not found", () => {
  expect(hostel.getMyBooking("G999", "999").error).toBe("BOOKING_NOT_FOUND");
});

it("refuses checkout for a guest who already checked out", () => {
  expect(hostel.requestStatusChange("G004", "118", "check_out").error).toBe("NOT_ALLOWED");
});

it("refuses checkout after the booked checkout date", () => {
  expect(hostel.requestStatusChange("G001", "305", "check_out", "2026-12-10T07:00").error).toBe("NOT_ALLOWED");
});

it("dry run does not change anything", () => {
  const r = hostel.requestStatusChange("G001", "305", "check_out", "2026-12-04T07:00", true);
  expect(r.dry_run).toBe(true);
  expect(hostel.getMyBooking("G001", "305").booking.scheduled_checkout).toBeNull();
});

it("schedules a valid checkout", () => {
  const r = hostel.requestStatusChange("G001", "305", "check_out", "2026-12-04T07:00");
  expect(r.ok).toBe(true);
  expect(hostel.getMyBooking("G001", "305").booking.scheduled_checkout).toBe("2026-12-04T07:00");
});

it("places a valid order, totals it and reduces stock", () => {
  const r = hostel.placeOrder("G001", "305", { "Veg Sandwich": 1, Coffee: 1 });
  expect(r.ok).toBe(true);
  expect(r.order.total).toBe(180);
  expect(r.order.order_id).toBe("ORD-001");
  const sandwich = hostel.getMenuAndStatus().menu.find((m: any) => m.id === "M01");
  expect(sandwich.stock).toBe(9);
});
