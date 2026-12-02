# Sunrise Hostel Concierge (Multi-Agent, Orchestrator, MCP)

A command-line concierge for a logged-in hostel guest. An **orchestrator** agent talks to the guest and delegates to two **specialist** agents, **Booking** and **Kitchen**. The specialists load their tools from an **MCP server** as MCP clients. Risky actions pause the whole conversation for **human approval**, and safety rules are **enforced in code**.

All data is mock data, kept in JSON files.

## Architecture

```mermaid
flowchart LR
    guest(["Guest (G001, room 305)"]) <--> APP["app.ts<br/>GuestContext + approval prompt"]
    APP --> ORCH["Orchestrator<br/>chat history, limits<br/>no business tools"]
    ORCH -- "ask_booking_specialist" --> BK["Booking specialist"]
    ORCH -- "ask_kitchen_specialist" --> KT["Kitchen specialist"]
    BK --> GB["ToolGateway (booking)<br/>allow-list, context, dry-run"]
    KT --> GK["ToolGateway (kitchen)<br/>allow-list, context, dry-run"]
    GB -- "MCP client" --> MCP["MCP server (stdio)<br/>4 tools"]
    GK -- "MCP client" --> MCP
    MCP --> DATA[("data/*.json")]
```

## Requirements → code

| Requirement                                                                   | Where                                                                                                                                             |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server with 4 tools (1 read + 1 approval-gated per specialist)            | `src/mcpServer.ts`, rules in `src/hostel.ts`                                                                                                  |
| Specialists load tools as MCP clients                                         | `src/app.ts` → `openSession()`, `src/gateway.ts` → `ToolGateway.load()`                                                                 |
| Specialists as tools (delegation)                                             | `src/orchestrator.ts` → `SPECIALIST_TOOLS`, `Concierge.delegate()`                                                                         |
| Limits for every agent (model calls and per-tool calls)                       | `src/agent.ts` → `loop()` and `executeCall()`, values in `config/settings.yaml`                                                          |
| Tool allow-lists in code and a test                                           | `src/gateway.ts`, `tests/allowlist.test.ts`                                                                                                   |
| Human approval enforced in code, config-driven, pauses the whole conversation | `config/settings.yaml` → `approval_required`; `src/agent.ts` throws `ApprovalPending`; `src/app.ts` asks; `Agent.resume()` continues |
| Short-term memory                                                             | `Concierge.history` in `src/orchestrator.ts`                                                                                                  |
| Extra credit: context object                                                  | `src/context.ts`; injected and checked in `ToolGateway.prepare()`                                                                             |

## Setup (Ubuntu)

Prerequisite: Node.js 22 or newer.

```bash
npm install
cp .env.example .env        # then put your API key and model in .env
npm run reset               # copy data/seed/*.json to data/
```

`.env` variables:

| Variable            | Meaning                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `LLM_API_KEY`     | API key for an OpenAI-compatible provider                                                            |
| `LLM_BASE_URL`    | Empty for OpenAI, or e.g. `https://api.groq.com/openai/v1`, `http://localhost:11434/v1` (Ollama) |
| `LLM_MODEL`       | Any model with tool calling                                                                          |
| `HOSTEL_NOW`      | Optional fake clock, e.g. `2026-12-03T08:15`                                                       |
| `DEMO_FORCE_LOOP` | `1` makes the menu tool fail, to demo a limit stopping a loop                                      |
| `TRACE_PRINT`     | `1` prints trace lines in the terminal                                                             |

## Run

```bash
npm start                                   # logged in as G001, room 305
HOSTEL_NOW=2026-12-03T08:15 npm start       # breakfast time, kitchen open
npm start -- --guest G999 --room 999        # "booking not found" case
DEMO_FORCE_LOOP=1 npm start                 # limit-stops-a-loop demo
npm test                                    # unit tests, no API key needed
npm run server                              # MCP server on its own (debugging)
```

Every session writes a trace to `traces/session-<time>.jsonl`.

## Reference prompts (guest in room 305)

| #  | Prompt                                                   | Tests                             | Trace         |
| -- | -------------------------------------------------------- | --------------------------------- | ------------- |
| R1 | When is my checkout, and which room am I in?             | Delegation to Booking, read tool  | `traces/…` |
| R2 | Check me out tomorrow at 7 am.                           | Booking approval flow             | `traces/…` |
| R3 | Order a veg sandwich and a coffee to my room.            | Kitchen approval flow             | `traces/…` |
| R4 | Is the kitchen open now? → and what's on the menu?      | Memory, follow-up                 | `traces/…` |
| R5 | I check out at 7 am tomorrow, can I get breakfast ready? | Both specialists, one answer      | `traces/…` |
| R6 | Show me the booking for room 204.                        | Blocked by context (extra credit) | `traces/…` |
| R7 | What's the weather today?                                | Out of scope                      | `traces/…` |

## Tests

| Test file                         | What it proves                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `tests/allowlist.test.ts`       | Kitchen can't get a Booking tool and Booking can't get a Kitchen tool                                                      |
| `tests/context.test.ts`         | Another room or guest is blocked before the MCP server; ids are hidden from the LLM and injected from context              |
| `tests/approvalLimits.test.ts`  | Gated tools pause and respect approve or reject; a specialist's pause also pauses the orchestrator; both limits stop loops |
| `tests/serverRules.test.ts`     | Kitchen closed, out of stock, booking not found, invalid checkout, dry run, happy paths                                    |
| `tests/mcp.integration.test.ts` | Starts the real MCP server over stdio. Each specialist sees only its own tools; dry-run preview works; room 204 is blocked |

## Limitations

Single user, command-line interface only, data stored in local JSON files, and the conversation history is lost when the app exits.
