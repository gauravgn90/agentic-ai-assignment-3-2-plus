import { Agent, type Decision, type LLM, type Pause } from "./agent";
import { nowLabel, type Settings } from "./config";
import type { GuestContext } from "./context";
import { LimitExceeded } from "./errors";
import type { ToolSchema } from "./gateway";
import { orchestratorPrompt } from "./prompts";
import { trace } from "./tracing";

const specTool = (name: string, description: string): ToolSchema => ({
  type: "function",
  function: {
    name, description,
    parameters: {
      type: "object", required: ["instruction"],
      properties: { instruction: { type: "string",
        description: "A complete, self-contained instruction. The specialist cannot see the chat." } },
    },
  },
});

/** The orchestrator's ONLY tools are the two specialists. It has no business tools. */
export const SPECIALIST_TOOLS: ToolSchema[] = [
  specTool("ask_booking_specialist", "Booking specialist: guest's room, dates, status, check-in/checkout requests."),
  specTool("ask_kitchen_specialist", "Kitchen specialist: menu, stock, allergens, opening hours, room-service orders."),
];

export class Concierge {
  readonly history: any[];                                 // SHORT-TERM MEMORY
  private readonly agent: Agent;
  private readonly specialists: Record<string, Agent>;
  private mark = 0;

  constructor(private readonly ctx: GuestContext, settings: Settings, llm: LLM, model: string,
              booking: Agent, kitchen: Agent) {
    this.specialists = { ask_booking_specialist: booking, ask_kitchen_specialist: kitchen };
    const prompt = orchestratorPrompt(nowLabel());
    this.history = [{ role: "system", content: prompt }];
    this.agent = new Agent({
      name: "orchestrator", systemPrompt: prompt, tools: SPECIALIST_TOOLS,
      execute: this.delegate, llm, model, limits: settings.limits.orchestrator,
    });
  }

  /** THE DELEGATION POINT: a specialist is called exactly like a tool. */
  private delegate = async (name: string, args: Record<string, unknown>, ctx: GuestContext): Promise<string> => {
    const specialist = this.specialists[name];
    const instruction = String(args.instruction ?? "").trim();
    if (!instruction) return JSON.stringify({ ok: false, error: "EMPTY_INSTRUCTION" });
    trace("orchestrator", "DELEGATE", { to: name, instruction });
    return specialist.run(specialist.newState(instruction, ctx));   // context handed down
  };

  ask(text: string): Promise<string> {
    this.history.push({ role: "user", content: text });
    this.mark = this.history.length;
    return this.guard(this.agent.run({
      messages: this.history, ctx: this.ctx, pendingCalls: [], modelCalls: 0, toolCounts: {}, decisions: {},
    }));
  }

  decide(pause: Pause, decision: Decision): Promise<string> {
    return this.guard(this.agent.resume(pause, decision));
  }

  private async guard(p: Promise<string>): Promise<string> {
    try {
      return await p;
    } catch (e) {
      if (!(e instanceof LimitExceeded)) throw e;          // ApprovalPending passes through
      this.history.splice(this.mark);                      // drop half-finished tool calls
      const reply = `Sorry, I had to stop: ${e.message} Please try again or contact reception.`;
      this.history.push({ role: "assistant", content: reply });
      return reply;
    }
  }
}
