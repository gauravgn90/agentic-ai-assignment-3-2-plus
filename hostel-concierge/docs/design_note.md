# Design Note: Sunrise Hostel Concierge

This note answers the three questions the assignment asks about the design. First, why the work is split between a main assistant and two helpers instead of one assistant doing everything. Second, how the safety rules are built into the code, and why telling the AI the rules isn't enough. Third, how I tested each of the tricky situations.

## 1. Why an orchestrator with two specialists and not one agent? Where in the code does the delegation happen, and would one agent have been enough?

Picture the front desk of a hotel. The receptionist talks to you and remembers what you've said, but doesn't cook your food or change your booking. They pass your request to the right department and then come back with one answer. My app works the same way. The main assistant (the orchestrator) is the receptionist, and Booking and Kitchen are the two departments.

In the code, this hand-over happens in `src/orchestrator.ts`. The main assistant has no tools of its own. Its only options are "ask Booking" and "ask Kitchen" (listed in `SPECIALIST_TOOLS`), and the actual hand-over is done by `Concierge.delegate()`.

I split it up this way for a few reasons. Each helper can only do its own job, so the Kitchen helper can't touch a booking even by mistake. With fewer choices in front of it, each helper is less likely to pick the wrong action, and I can test each one on its own. The helpers also never see the chat, so the main assistant has to spell out every request in full. That keeps all the memory of the conversation in one place.

Would one assistant have been enough? Honestly, with only four tools it would probably have worked. The split costs a few extra AI calls and makes replies a little slower. But it keeps each part simple and safe, and adding another department later, such as housekeeping, would be easy.

## 2. How do you enforce approval and tool access in code, and why is the system prompt not enough?

All the rules sit in one settings file, `config/settings.yaml`. It lists which tools each helper may use, which actions need the guest's permission, and how many steps an assistant may take before it has to stop.

Each helper is only given its own tools (this is done in `src/gateway.ts`). It can't even see the other helper's tools, and if it somehow asks for one, the code refuses. Before anything that changes something, like checking out or placing an order, the code first checks that it's actually possible: the kitchen is open and the food is in stock. Then it stops and asks the guest to approve or reject (this happens in `src/agent.ts`). The whole conversation waits until the guest answers, and nothing happens unless they approve.

The guest's ID and room number come from their login, not from the AI. So a request like "show me the booking for room 204" is simply blocked. Every assistant also has a limit on how many steps it can take. If it gets stuck repeating itself, it stops and says so clearly.

Why not just tell the AI the rules? Because an AI can forget an instruction, misunderstand it, or be talked out of it by a guest saying something like "skip the confirmation". Rules written in code run every single time, whatever the AI decides.

## 3. How did you test each hard case?

The rules that live in code are checked by automated tests. Running `npm test` runs 22 of them, and they all pass. For things that depend on how the AI behaves in a conversation, I ran the sample questions from the assignment and saved the logs in `traces/`.

| Difficult case | How it was checked |
|---|---|
| The Kitchen helper can't use Booking tools, and the other way round | Automated test (`allowlist.test.ts`) |
| Approving carries out the action, rejecting doesn't | Automated test, plus the R2 and R3 logs |
| The step limit stops a loop | Automated test, plus a log with the forced-loop switch turned on |
| Another guest's room (204) is blocked | Automated test, plus the R6 log |
| Kitchen closed, item out of stock, booking not found | Automated test (`serverRules.test.ts`), plus logs |
| Follow-up questions, questions for both helpers, off-topic questions | The R4, R5 and R7 logs |
