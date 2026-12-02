/** One reusable agent loop used by the orchestrator AND both specialists. */
import type { Limits } from "./config";
import type { GuestContext } from "./context";
import { LimitExceeded, ToolNotAllowed } from "./errors";
import type { ToolSchema } from "./gateway";
import { trace } from "./tracing";

export type Decision = "approve" | "reject";
type Args = Record<string, unknown>;

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string } }

/** Everything needed to pause and resume one request. */
export interface RunState {
  messages: any[];
  ctx: GuestContext;
  pendingCalls: ToolCall[];
  modelCalls: number;
  toolCounts: Record<string, number>;
  decisions: Record<string, Decision>;                       // toolCallId -> decision
  resumeChild?: { callId: string; child: Pause; decision: Decision };
}

export class Pause {
  constructor(
    public readonly agent: Agent,
    public readonly state: RunState,
    public readonly call: ToolCall,
    public readonly preview = "",
    public readonly child?: Pause,
  ) {}
  /** The innermost pause = the real tool awaiting approval. */
  get leaf(): Pause {
    let p: Pause = this;
    while (p.child) p = p.child;
    return p;
  }
}

export class ApprovalPending extends Error {
  constructor(public readonly pause: Pause) { super("approval pending"); }
}

export type Executor = (name: string, args: Args, ctx: GuestContext) => Promise<string>;
export type Previewer = (name: string, args: Args, ctx: GuestContext) => Promise<[boolean, string]>;
/** Anything shaped like the OpenAI client (the real one, or a fake in tests). */
export interface LLM { chat: { completions: { create(body: any): Promise<any> } } }

export interface AgentOptions {
  name: string;
  systemPrompt: string;
  tools: ToolSchema[];
  execute: Executor;
  llm: LLM;
  model: string;
  limits: Limits;
  needsApproval?: (toolName: string) => boolean;
  preview?: Previewer;
}

export class Agent {
  readonly name: string;
  private readonly toolNames: Set<string>;

  constructor(private readonly o: AgentOptions) {
    this.name = o.name;
    this.toolNames = new Set(o.tools.map((t) => t.function.name));
  }

  newState(userText: string, ctx: GuestContext): RunState {
    return {
      messages: [{ role: "system", content: this.o.systemPrompt }, { role: "user", content: userText }],
      ctx, pendingCalls: [], modelCalls: 0, toolCounts: {}, decisions: {},
    };
  }

  run(state: RunState): Promise<string> {
    return this.loop(state);
  }

  resume(pause: Pause, decision: Decision): Promise<string> {
    if (!pause.child) pause.state.decisions[pause.call.id] = decision;
    else pause.state.resumeChild = { callId: pause.call.id, child: pause.child, decision };
    return this.loop(pause.state);
  }

  private async loop(state: RunState): Promise<string> {
    while (true) {
      // finish tool calls left over from the last LLM turn (may throw ApprovalPending)
      while (state.pendingCalls.length) {
        const call = state.pendingCalls[0];
        const result = await this.executeCall(call, state);
        state.messages.push({ role: "tool", tool_call_id: call.id, content: result });
        state.pendingCalls.shift();
      }

      const cap = this.o.limits.max_model_calls;            // <-- MODEL-CALL LIMIT
      if (state.modelCalls >= cap) {
        trace(this.name, "LIMIT_MODEL_CALLS", { cap });
        throw new LimitExceeded(`the ${this.name} agent reached its limit of ${cap} model calls for this request.`);
      }
      state.modelCalls++;

      const body: any = { model: this.o.model, messages: state.messages };
      if (this.o.tools.length) body.tools = this.o.tools;
      const resp = await this.o.llm.chat.completions.create(body);
      const msg = resp.choices[0].message;

      const toolCalls: ToolCall[] = (msg.tool_calls ?? []).map((tc: any) => ({
        id: tc.id, type: "function",
        function: { name: tc.function.name, arguments: tc.function.arguments || "{}" },
      }));
      const entry: any = { role: "assistant", content: msg.content ?? "" };
      if (toolCalls.length) entry.tool_calls = toolCalls;
      state.messages.push(entry);
      trace(this.name, "llm_reply", { text: entry.content, toolCalls: toolCalls.map((c) => c.function.name) });

      if (!toolCalls.length) return entry.content;
      state.pendingCalls = [...toolCalls];
    }
  }

  private async executeCall(call: ToolCall, state: RunState): Promise<string> {
    const name = call.function.name;
    let args: Args;
    try {
      args = JSON.parse(call.function.arguments || "{}");
    } catch {
      return JSON.stringify({ ok: false, error: "BAD_ARGUMENTS" });
    }

    // 1) resuming a paused specialist
    if (state.resumeChild && state.resumeChild.callId === call.id) {
      const { child, decision } = state.resumeChild;
      state.resumeChild = undefined;
      try {
        return await child.agent.resume(child, decision);
      } catch (e) {
        if (e instanceof ApprovalPending) throw new ApprovalPending(new Pause(this, state, call, "", e.pause));
        throw e;
      }
    }

    // 2) the guest already decided on this gated call
    if (call.id in state.decisions) {
      const decision = state.decisions[call.id];
      delete state.decisions[call.id];
      trace(this.name, "GUEST_DECISION", { tool: name, decision });
      if (decision !== "approve") {
        return JSON.stringify({ ok: false, status: "REJECTED_BY_GUEST",
          message: "The guest rejected this action. Nothing was changed." });
      }
      return this.runTool(call, name, args, state);
    }

    // 3) unknown / not-allowed tool
    if (!this.toolNames.has(name)) {
      trace(this.name, "TOOL_NOT_ALLOWED", { tool: name });
      return JSON.stringify({ ok: false, error: "TOOL_NOT_ALLOWED", message: `No tool named ${name}.` });
    }

    // 4) per-tool limit                                   <-- TOOL-CALL LIMIT
    const cap = this.o.limits.max_calls_per_tool;
    const used = state.toolCounts[name] ?? 0;
    if (used >= cap) {
      trace(this.name, "LIMIT_TOOL_CALLS", { tool: name, cap });
      throw new LimitExceeded(`the ${this.name} agent tried to use '${name}' more than ${cap} times in one request.`);
    }
    state.toolCounts[name] = used + 1;

    // 5) approval gate, decided by CONFIG                 <-- HUMAN APPROVAL IN CODE
    if (this.o.needsApproval?.(name)) {
      const [ok, preview] = this.o.preview
        ? await this.o.preview(name, args, state.ctx)
        : [true, JSON.stringify(args)];
      if (!ok) {                                         // e.g. kitchen closed: refuse, no need to ask
        trace(this.name, "refused_before_approval", { tool: name, result: preview });
        return preview;
      }
      trace(this.name, "APPROVAL_REQUIRED", { tool: name, preview });
      throw new ApprovalPending(new Pause(this, state, call, preview));
    }

    return this.runTool(call, name, args, state);
  }

  private async runTool(call: ToolCall, name: string, args: Args, state: RunState): Promise<string> {
    try {
      const result = await this.o.execute(name, args, state.ctx);
      trace(this.name, "tool_result", { tool: name, args, result });
      return result;
    } catch (e) {
      if (e instanceof ApprovalPending) {                // a specialist paused: wrap and bubble up
        throw new ApprovalPending(new Pause(this, state, call, "", e.pause));
      }
      if (e instanceof ToolNotAllowed) {
        trace(this.name, "TOOL_NOT_ALLOWED", { tool: name });
        return JSON.stringify({ ok: false, error: "TOOL_NOT_ALLOWED", message: e.message });
      }
      throw e;
    }
  }
}
