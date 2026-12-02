/** Business rules for Sunrise Hostel. Checked HERE, in code, not in prompts. */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, now, isoMinute, ymd, hhmm } from "./config";

type Json = Record<string, any>;

const dataDir = () => process.env.HOSTEL_DATA_DIR ?? path.join(ROOT, "data");
const load = (name: string): any => JSON.parse(readFileSync(path.join(dataDir(), name), "utf8"));
const save = (name: string, obj: unknown) =>
  writeFileSync(path.join(dataDir(), name), JSON.stringify(obj, null, 2));
const findGuest = (guests: Json[], guestId: string, room: string) =>
  guests.find((g) => g.guest_id === guestId && g.room === room);

const fail = (error: string, message: string): Json => ({ ok: false, error, message });
const NOT_FOUND = fail("BOOKING_NOT_FOUND", "I couldn't find a booking for you.");

export function kitchenStatus(at: Date): Json {
  const hours: Record<string, { open: string; close: string }> = load("kitchen_hours.json");
  const t = hhmm(at);
  for (const [meal, h] of Object.entries(hours)) {
    if (h.open <= t && t < h.close) return { open: true, current_meal: meal, closes_at: h.close };
  }
  const byOpen = Object.entries(hours)
    .map(([meal, h]) => ({ meal, opens: h.open }))
    .sort((a, b) => a.opens.localeCompare(b.opens));
  const next = byOpen.find((x) => x.opens > t) ?? byOpen[0];
  return { open: false, next_meal: next.meal, opens_at: next.opens };
}

// ---------------- Booking ----------------
export function getMyBooking(guestId: string, room: string): Json {
  const g = findGuest(load("guests.json"), guestId, room);
  if (!g) return NOT_FOUND;
  return {
    ok: true,
    booking: {
      name: g.name, room: g.room, check_in: g.check_in, check_out: g.check_out,
      status: g.status, scheduled_checkout: g.scheduled_checkout ?? null,
    },
  };
}

export function requestStatusChange(
  guestId: string, room: string, action: string, requestedTime = "", dryRun = false,
): Json {
  const guests: Json[] = load("guests.json");
  const g = findGuest(guests, guestId, room);
  if (!g) return NOT_FOUND;
  if (action !== "check_in" && action !== "check_out") {
    return fail("UNCLEAR_ACTION", "Please say whether you want to check in or check out.");
  }
  const current = now();
  current.setSeconds(0, 0);
  const when = requestedTime ? new Date(requestedTime) : current;
  if (Number.isNaN(when.getTime())) return fail("BAD_TIME", "Time must look like 2026-12-04T07:00.");
  if (when < current) return fail("TIME_IN_PAST", "That time is already in the past.");

  if (action === "check_out") {
    if (g.status !== "checked-in")
      return fail("NOT_ALLOWED", `Checkout isn't possible: your booking status is '${g.status}'.`);
    if (ymd(when) > g.check_out)
      return fail("NOT_ALLOWED", `That is after your booked checkout date (${g.check_out}). Please contact reception to extend.`);
  } else {
    if (g.status !== "booked")
      return fail("NOT_ALLOWED", `Check-in isn't possible: your booking status is '${g.status}'.`);
    if (ymd(when) < g.check_in)
      return fail("NOT_ALLOWED", `Your booking starts on ${g.check_in}.`);
  }

  const proposal = { action, room, time: isoMinute(when) };
  if (dryRun) return { ok: true, dry_run: true, proposal };
  if (action === "check_in") g.status = "checked-in";
  else g.scheduled_checkout = proposal.time;
  save("guests.json", guests);
  return { ok: true, done: proposal };
}

// ---------------- Kitchen ----------------
export function getMenuAndStatus(): Json {
  if (process.env.DEMO_FORCE_LOOP === "1") {          // used only to demo the limit
    return fail("TEMPORARY_GLITCH", "Menu service busy, please retry.");
  }
  const at = now();
  return {
    ok: true, now: isoMinute(at), kitchen: kitchenStatus(at),
    hours: load("kitchen_hours.json"), menu: load("menu.json"),
  };
}

export function placeOrder(
  guestId: string, room: string, items: Record<string, number>, dryRun = false,
): Json {
  const g = findGuest(load("guests.json"), guestId, room);
  if (!g) return NOT_FOUND;
  if (g.status !== "checked-in") return fail("NOT_ALLOWED", "Room service is only for guests who are checked in.");
  if (!items || Object.keys(items).length === 0) return fail("NO_ITEMS", "What would you like to order?");

  const status = kitchenStatus(now());
  if (!status.open) {
    const meal: string = status.next_meal;
    return fail("KITCHEN_CLOSED", `The kitchen is closed. ${meal[0].toUpperCase() + meal.slice(1)} starts at ${status.opens_at}.`);
  }

  const menu: Json[] = load("menu.json");
  const lines: Json[] = [];
  let total = 0;
  for (const [key, rawQty] of Object.entries(items)) {
    const qty = Number(rawQty);
    const k = key.trim().toLowerCase();
    const m = menu.find((x) => x.id.toLowerCase() === k || x.name.toLowerCase() === k);
    if (!m) return fail("ITEM_NOT_FOUND", `'${key}' is not on the menu.`);
    if (!Number.isInteger(qty) || qty < 1) return fail("BAD_QTY", `Quantity for ${m.name} must be at least 1.`);
    if (m.stock < qty) return fail("OUT_OF_STOCK", `Sorry, ${m.name} is out of stock (available: ${m.stock}).`);
    lines.push({ id: m.id, name: m.name, qty, price: m.price, allergens: m.allergens });
    total += m.price * qty;
  }

  const order: Json = { room, lines, total };
  if (dryRun) return { ok: true, dry_run: true, order };

  for (const line of lines) menu.find((x) => x.id === line.id)!.stock -= line.qty;
  save("menu.json", menu);
  const orders: Json[] = load("orders.json");
  order.order_id = `ORD-${String(orders.length + 1).padStart(3, "0")}`;
  order.placed_at = isoMinute(now());
  orders.push(order);
  save("orders.json", orders);
  return { ok: true, order };
}
