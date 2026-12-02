import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config";

const DIR = path.join(ROOT, "traces");
const FILE = path.join(DIR, `session-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.jsonl`);

/** Writes one JSON line per event to traces/session-<time>.jsonl and prints a short line to the console. */
export function trace(agent: string, event: string, data: Record<string, unknown> = {}): void {
  if (process.env.VITEST) return;                       // keep test runs quiet
  mkdirSync(DIR, { recursive: true });
  const rec = { t: new Date().toLocaleTimeString("en-GB"), agent, event, ...data };
  appendFileSync(FILE, JSON.stringify(rec) + "\n");
  if ((process.env.TRACE_PRINT ?? "1") === "1") {
    console.log(`   · [${agent.padEnd(12)}] ${event.padEnd(22)} ${JSON.stringify(data).slice(0, 220)}`);
  }
}
