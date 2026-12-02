import { expect, it } from "vitest";
import { Agent, ApprovalPending, type Decision } from "../src/agent";
import { makeContext } from "../src/context";
import { LimitExceeded } from "../src/errors";
import { FakeLLM, textMsg, toolMsg } from "./fakes";

const CTX = makeContext("G001", "305");
const TOOLS = ["kitchen_place_order", "kitchen_get_menu_and_status"].map((name) => ({
  type: "function" as const, function: { name, description: "", parameters: { type: "object", properties: {} } },
}));

function makeAgent(replies: any[], executed: string[], limits = { max_model_calls: 5, max_calls_per_tool: 3 }) {
  return new Agent({
    name: "kitchen", systemPrompt: "sys", tools: TOOLS, model: "fake",
    llm: new FakeLLM(replies),
    limits,
    execute: async (name) => { executed.push(name); return '{"ok": true}'; },
    preview: async () => [true, '{"ok": true, "dry_run": true}'],
    needsApproval: (n) => n === "kitchen_place_order",
  });
}

it.each([
  ["approve", ["kitchen_place_order"]],
  ["reject", []],
] as [Decision, string[]][])("gated tool pauses, then respects '%s'", async (decision, expected) => {
  const executed: string[] = [];
  const agent = makeAgent([toolMsg("kitchen_place_order", { items: { Coffee: 1 } }), textMsg("done")], executed);
  let pending: ApprovalPending | undefined;
  try {
    await agent.run(agent.newState("order coffee", CTX));
  } catch (e) {
    pending = e as ApprovalPending;
  }
  expect(pending).toBeInstanceOf(ApprovalPending);
  expect(executed).toEqual([]);                    // nothing ran before the guest decided
  const final = await agent.resume(pending!.pause, decision);
  expect(executed).toEqual(expected);
  expect(final).toBe("done");
});

it("approval raised inside a specialist pauses the orchestrator too, and resumes it", async () => {
  const executed: string[] = [];
  const kitchen = makeAgent([toolMsg("kitchen_place_order", { items: { Coffee: 1 } }), textMsg("Order placed")], executed);
  const orchestrator = new Agent({
    name: "orchestrator", systemPrompt: "sys", model: "fake",
    tools: [{ type: "function", function: { name: "ask_kitchen_specialist", description: "", parameters: {} } }],
    llm: new FakeLLM([toolMsg("ask_kitchen_specialist", { instruction: "Order 1 Coffee" }, "o1"), textMsg("Your coffee is on its way")]),
    limits: { max_model_calls: 5, max_calls_per_tool: 2 },
    execute: async (_n, args, ctx) => kitchen.run(kitchen.newState(String(args.instruction), ctx)),
  });

  let pending: ApprovalPending | undefined;
  try {
    await orchestrator.run(orchestrator.newState("coffee please", CTX));
  } catch (e) {
    pending = e as ApprovalPending;
  }
  expect(pending).toBeInstanceOf(ApprovalPending);
  expect(pending!.pause.agent.name).toBe("orchestrator");
  expect(pending!.pause.leaf.agent.name).toBe("kitchen");
  expect(executed).toEqual([]);
  expect(await orchestrator.resume(pending!.pause, "approve")).toBe("Your coffee is on its way");
  expect(executed).toEqual(["kitchen_place_order"]);
});

it("per-tool limit stops a loop", async () => {
  const replies = Array.from({ length: 10 }, (_, i) => toolMsg("kitchen_get_menu_and_status", {}, `c${i}`));
  const agent = makeAgent(replies, []);
  await expect(agent.run(agent.newState("loop", CTX))).rejects.toBeInstanceOf(LimitExceeded);
});

it("model-call limit stops a loop", async () => {
  const replies = Array.from({ length: 10 }, (_, i) => toolMsg("kitchen_get_menu_and_status", {}, `c${i}`));
  const agent = makeAgent(replies, [], { max_model_calls: 2, max_calls_per_tool: 99 });
  await expect(agent.run(agent.newState("loop", CTX))).rejects.toBeInstanceOf(LimitExceeded);
});
