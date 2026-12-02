/** Sits between a specialist and the MCP server. All safety checks here are CODE, not prompt. */
import type { GuestContext } from "./context";
import { ToolNotAllowed } from "./errors";
import { trace } from "./tracing";

/** The subset of the MCP Client we use, so tests can pass a fake. */
export interface McpLike {
  listTools(): Promise<{ tools: { name: string; description?: string; inputSchema: any }[] }>;
  callTool(req: { name: string; arguments: Record<string, unknown> }): Promise<any>;
}

export interface ToolSchema {
  type: "function";
  function: { name: string; description: string; parameters: any };
}

type Args = Record<string, unknown>;
const CONTEXT_PARAMS = ["guest_id", "room"];
const HIDDEN_PARAMS = [...CONTEXT_PARAMS, "dry_run"];   // the LLM never sees these

export class ToolGateway {
  readonly schemas: ToolSchema[] = [];
  private readonly allowed: Set<string>;
  private readonly params = new Map<string, Set<string>>();

  constructor(private readonly agentName: string, private readonly session: McpLike, allowed: string[]) {
    this.allowed = new Set(allowed);
  }

  /** Loads tools from the MCP server and keeps ONLY the ones on this specialist's allow-list. */
  async load(): Promise<this> {
    const { tools } = await this.session.listTools();
    for (const t of tools) {
      if (!this.allowed.has(t.name)) continue;          // <-- ALLOW-LIST: other tools are dropped
      const schema = structuredClone(t.inputSchema ?? { type: "object" });
      delete schema.$schema;
      schema.properties ??= {};
      const original = new Set<string>(Object.keys(schema.properties));
      this.params.set(t.name, original);
      for (const p of HIDDEN_PARAMS) delete schema.properties[p];
      schema.required = (schema.required ?? []).filter((r: string) => !HIDDEN_PARAMS.includes(r));
      if (CONTEXT_PARAMS.some((p) => original.has(p))) {
        schema.properties.requested_room = {
          type: "string",
          description: "Only if the guest explicitly names a room number. The system verifies it.",
        };
      }
      this.schemas.push({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: schema } });
    }
    trace(this.agentName, "tools_loaded", { tools: [...this.params.keys()] });
    return this;
  }

  private prepare(name: string, args: Args, ctx: GuestContext): { args?: Args; blocked?: object } {
    const params = this.params.get(name);
    if (!this.allowed.has(name) || !params) {
      throw new ToolNotAllowed(`'${this.agentName}' is not allowed to use tool '${name}'`);
    }
    const a: Args = { ...args };
    const askedRooms = ["requested_room", "room"]
      .filter((k) => a[k] !== undefined && a[k] !== null && a[k] !== "")
      .map((k) => String(a[k]));
    const askedGuest = a.guest_id;
    for (const k of ["requested_room", "room", "guest_id", "dry_run"]) delete a[k];

    if (askedRooms.some((r) => r !== ctx.room) || (askedGuest && askedGuest !== ctx.guestId)) {
      trace(this.agentName, "BLOCKED_BY_CONTEXT", { tool: name, askedRooms, yourRoom: ctx.room });
      return { blocked: { ok: false, error: "ACCESS_DENIED",
        message: `For privacy, I can only access the booking and orders for your own room (${ctx.room}).` } };
    }
    if (params.has("guest_id")) a.guest_id = ctx.guestId;    // <-- CONTEXT INJECTION
    if (params.has("room")) a.room = ctx.room;
    return { args: a };
  }

  private async callRaw(name: string, args: Args): Promise<string> {
    const res = await this.session.callTool({ name, arguments: args });
    return (res.content ?? []).map((c: any) => c.text ?? "").join("");
  }

  /** Arrow functions so they can be passed around as plain callbacks. */
  call = async (name: string, args: Args, ctx: GuestContext): Promise<string> => {
    const p = this.prepare(name, args, ctx);
    if (p.blocked) return JSON.stringify(p.blocked);
    return this.callRaw(name, p.args!);
  };

  /** Dry-run a gated tool so business-rule refusals happen BEFORE asking the guest. */
  preview = async (name: string, args: Args, ctx: GuestContext): Promise<[boolean, string]> => {
    const p = this.prepare(name, args, ctx);
    if (p.blocked) return [false, JSON.stringify(p.blocked)];
    if (!this.params.get(name)!.has("dry_run")) return [true, JSON.stringify(p.args)];
    const text = await this.callRaw(name, { ...p.args, dry_run: true });
    try {
      return [Boolean(JSON.parse(text).ok), text];
    } catch {
      return [false, text];
    }
  };
}
