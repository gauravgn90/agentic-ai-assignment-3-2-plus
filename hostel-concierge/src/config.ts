import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

export interface Limits { max_model_calls: number; max_calls_per_tool: number }
export interface Settings {
  allowed_tools: Record<"booking" | "kitchen", string[]>;
  approval_required: string[];
  limits: Record<"orchestrator" | "booking" | "kitchen", Limits>;
}

export function loadSettings(): Settings {
  return YAML.parse(readFileSync(path.join(ROOT, "config", "settings.yaml"), "utf8"));
}

/** Current time, or the fake clock from HOSTEL_NOW (e.g. 2026-12-03T08:15, local time). */
export function now(): Date {
  const fake = process.env.HOSTEL_NOW;
  return fake ? new Date(fake) : new Date();
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoMinute = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const ymd = (d: Date) => isoMinute(d).slice(0, 10);
export const hhmm = (d: Date) => isoMinute(d).slice(11);
export const nowLabel = () =>
  `${isoMinute(now()).replace("T", " ")} (${now().toLocaleDateString("en-GB", { weekday: "long" })})`;
