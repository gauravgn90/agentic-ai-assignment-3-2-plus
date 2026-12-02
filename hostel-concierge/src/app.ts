import "dotenv/config";
import path from "node:path";
import { parseArgs } from "node:util";
import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import OpenAI from "openai";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Agent, ApprovalPending, type Decision, type LLM } from "./agent";
import { ROOT, loadSettings, nowLabel, type Settings } from "./config";
import { makeContext } from "./context";
import { ToolGateway } from "./gateway";
import { Concierge } from "./orchestrator";
import { bookingPrompt, kitchenPrompt } from "./prompts";

/** Each specialist gets its OWN MCP client connection to the server. */
async function openSession(clientName: string): Promise<Client> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined)) as Record<string, string>;
  const transport = new StdioClientTransport({
    command: process.execPath,                             // the current `node`
    args: ["--import", "tsx", path.join(ROOT, "src", "mcpServer.ts")],
    cwd: ROOT,
    env,                                                   // pass HOSTEL_NOW etc. to the server
  });
  const client = new Client({ name: clientName, version: "1.0.0" });
  await client.connect(transport);
  return client;
}

async function buildSpecialist(kind: "booking" | "kitchen", session: Client, settings: Settings,
                               llm: LLM, model: string): Promise<Agent> {
  const gw = await new ToolGateway(kind, session as any, settings.allowed_tools[kind]).load();
  const gated = new Set(settings.approval_required);
  return new Agent({
    name: kind,
    systemPrompt: (kind === "booking" ? bookingPrompt : kitchenPrompt)(nowLabel()),
    tools: gw.schemas, execute: gw.call, preview: gw.preview,
    llm, model, limits: settings.limits[kind],
    needsApproval: (n) => gated.has(n),
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    guest: { type: "string", default: "G001" },
    room: { type: "string", default: "305" },
  } });
  const ctx = makeContext(values.guest!, values.room!);   // "the app already knows who the guest is"
  const settings = loadSettings();
  if (!process.env.LLM_API_KEY || !process.env.LLM_MODEL) {
    console.error("Missing LLM_API_KEY or LLM_MODEL. Copy .env.example to .env and fill it in.");
    process.exit(1);
  }
  const llm = new OpenAI({ apiKey: process.env.LLM_API_KEY, baseURL: process.env.LLM_BASE_URL || undefined });
  const model = process.env.LLM_MODEL;

  const bookingClient = await openSession("booking-specialist");
  const kitchenClient = await openSession("kitchen-specialist");
  const booking = await buildSpecialist("booking", bookingClient, settings, llm, model);
  const kitchen = await buildSpecialist("kitchen", kitchenClient, settings, llm, model);
  const concierge = new Concierge(ctx, settings, llm, model, booking, kitchen);

  const rl = readline.createInterface({ input: stdin, output: stdout });
  console.log(`\n🏨 Sunrise Hostel concierge. Logged in as ${ctx.guestId}, room ${ctx.room}. Type 'quit' to exit.`);

  while (true) {
    const text = (await rl.question("\nYou: ")).trim();
    if (["quit", "exit"].includes(text.toLowerCase())) break;
    if (!text) continue;

    let reply = "";
    try {
      reply = await concierge.ask(text);
    } catch (e) {
      if (!(e instanceof ApprovalPending)) throw e;
      let pending: ApprovalPending = e;
      while (true) {                                       // the whole conversation is paused here
        const leaf = pending.pause.leaf;
        console.log("\n⏸  APPROVAL NEEDED: the conversation is paused");
        console.log(`   ${leaf.agent.name} wants to run: ${leaf.call.function.name}`);
        console.log(`   Details: ${leaf.preview}`);
        let answer = "";
        while (answer !== "approve" && answer !== "reject") {
          answer = (await rl.question("   Type 'approve' or 'reject': ")).trim().toLowerCase();
        }
        try {
          reply = await concierge.decide(pending.pause, answer as Decision);
          break;
        } catch (again) {
          if (!(again instanceof ApprovalPending)) throw again;
          pending = again;
        }
      }
    }
    console.log(`\nConcierge: ${reply}`);
  }

  rl.close();
  await bookingClient.close();
  await kitchenClient.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
