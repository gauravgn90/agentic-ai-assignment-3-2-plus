# NAGP Agentic AI Assignment (Band 3.2+)

This folder holds my submission for both tasks of the assignment.

| Task             | Folder                                              | What it is                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Task 1** | [`hostel-concierge/`](hostel-concierge/)           | A multi-agent hostel concierge in Node.js (TypeScript). An orchestrator agent hands work to a Booking specialist and a Kitchen specialist, which load their tools from an MCP server. Risky actions wait for the guest's approval. |
| **Task 2** | [`incident-response-n8n/`](incident-response-n8n/) | An n8n workflow for ShopNow's front-desk support team. An AI agent reads a Google Sheet and decides which team should handle a production incident and what the front desk should do first.                                        |

**Repository:** https://github.com/gauravgn90/agentic-ai-assignment-3-2-plus

---

## Get the code

```bash
git clone https://github.com/gauravgn90/agentic-ai-assignment-3-2-plus.git
cd agentic-ai-assignment-3-2-plus
```

No Git? Download the ZIP instead (**Code → Download ZIP** on the GitHub page) and unzip it.

All the commands below run from this cloned folder.

---

## Deliverables

### Task 1: Sunrise Hostel Concierge

| Deliverable                                                                         | Where to find it                                                                          |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Working code                                                                        | [`hostel-concierge/src/`](hostel-concierge/src/)                                         |
| README (install, configure, run)                                                    | [`hostel-concierge/README.md`](hostel-concierge/README.md)                               |
| Mock data (`guests.json`, `menu.json`, `kitchen_hours.json`, `orders.json`) | [`hostel-concierge/data/seed/`](hostel-concierge/data/seed/)                             |
| Config: tool allow-lists, approval list, limits                                     | [`hostel-concierge/config/settings.yaml`](hostel-concierge/config/settings.yaml)         |
| Output of the reference prompts R1–R7                                              | [`hostel-concierge/traces/`](hostel-concierge/traces/) (one `.jsonl` file per session) |
| Tests (allow-lists, context, approval, limits, MCP)                                 | [`hostel-concierge/tests/`](hostel-concierge/tests/)                                     |
| One-page design note                                                                | [`hostel-concierge/docs/design_note.md`](hostel-concierge/docs/design_note.md)           |

### Task 2: ShopNow Smart Incident Response Agent

| Deliverable                                          | Where to find it                                                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| n8n workflow JSON export                             | [`incident-response-n8n/ShopNow_Incident_Router.json`](incident-response-n8n/ShopNow_Incident_Router.json) |
| Google Sheet data (Team Directory, Incident History) | [`incident-response-n8n/sheets-data/`](incident-response-n8n/sheets-data/)                                 |
| Readable copies of the Code steps                    | [`incident-response-n8n/code-nodes/`](incident-response-n8n/code-nodes/)                                   |
| Test inputs and expected results                     | [`incident-response-n8n/test-scenarios.md`](incident-response-n8n/test-scenarios.md)                       |

---

## Prerequisites (Ubuntu)

| Needed for | What                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| Task 1     | Node.js 22 or newer (`node -v`), and an API key for an OpenAI-compatible model with tool calling (OpenAI, Groq or Gemini) |
| Task 2     | Docker (or an n8n Cloud account), a Google account for Google Sheets, and a Groq API key                                    |

API keys never go into the code or the workflow file. Task 1 reads them from a local `.env` file, which git ignores. Task 2 keeps them in n8n's own Credentials screen.

---

## Task 1: Run it locally

```bash
cd hostel-concierge
npm install
cp .env.example .env     # then edit .env (see below)
npm run reset            # copy the mock data from data/seed/ into data/
npm test                 # 22 tests, no API key needed
npm start                # start the concierge as guest G001 in room 305
```

What to put in `.env`:

```bash
LLM_API_KEY=your-key-here
LLM_BASE_URL=https://api.groq.com/openai/v1   # leave empty for OpenAI
LLM_MODEL=openai/gpt-oss-120b                 # any model that supports tool calling
```

Other useful ways to run it:

```bash
HOSTEL_NOW=2026-12-03T08:15 npm start      # pretend it's breakfast time, so the kitchen is open
DEMO_FORCE_LOOP=1 npm start                # make the menu tool fail, to show a limit stopping a loop
npm start -- --guest G999 --room 999       # a guest with no booking
TRACE_PRINT=1 npm start                    # also print trace lines in the terminal
```

Type the reference prompts R1–R7 at the `You:` prompt. They're listed in [`hostel-concierge/README.md`](hostel-concierge/README.md#reference-prompts-guest-in-room-305). When the concierge asks for approval, type `approve` or `reject`. Every session writes a trace file to `hostel-concierge/traces/`.

---

## Task 2: Run it locally

### 1. Start n8n

```bash
docker volume create n8n_data
docker run -d --name n8n --restart unless-stopped -p 5678:5678 \
  -e GENERIC_TIMEZONE="Asia/Kolkata" -e TZ="Asia/Kolkata" \
  -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Open http://localhost:5678 and create the owner account.

### 2. Create the Google Sheet

1. Create a Google Sheet named **Incident-n8n**.
2. Use **File → Import → Upload → Insert new sheet(s)** to import `incident-response-n8n/sheets-data/Team Directory.csv`, then `Incident History.csv`.
3. Check that the tabs are named exactly **Team Directory** and **Incident History**, and delete the empty `Sheet1`.

### 3. Connect Google to n8n (self-hosted only)

1. In Google Cloud Console, enable the **Google Sheets API** and **Google Drive API**.
2. Set up the **OAuth consent screen** as *External* and add your own Google account as a **test user**.
3. Create an **OAuth client ID** of type *Web application*, with this redirect URI:
   `http://localhost:5678/rest/oauth2-credential/callback`
4. In n8n, go to **Credentials → Add credential → Google Sheets OAuth2 API**. Paste the client ID and secret, then click **Sign in with Google**.

On n8n Cloud, you can skip this step: signing in with Google is one click.

### 4. Import and connect the workflow

1. In n8n, go to **Workflows → Create Workflow → ⋯ → Import from File** and choose `incident-response-n8n/ShopNow_Incident_Router.json`.
2. Open **Groq Chat Model**, create a **Groq** credential with your API key, and check that the model is `openai/gpt-oss-120b`.
3. Open each of the four Google Sheets steps (*Read Team Directory*, *Read Incident History*, *Team_Directory_Lookup*, *Incident_History_Lookup*). In each one, choose your Google credential, pick **Incident-n8n** as the document, and check the tab name.
4. Save the workflow.

### 5. Run it

Click **Execute workflow**, then open the **Final Summary** step. For the built-in example (a checkout failure), you should see high severity, the **Payments backend** team, its contact and channel, and a reference to past incident **INC-101**. To try the other cases (a search outage, a forced retry and so on), change the **Incident Input** step using [`test-scenarios.md`](incident-response-n8n/test-scenarios.md).

---

## Folder layout

```
AI - Assignment/
├── README.md                     ← this file
├── hostel-concierge/             ← Task 1
│   ├── src/                      agents, MCP server, gateway, CLI
│   ├── config/settings.yaml      allow-lists, approvals, limits
│   ├── data/seed/                mock JSON data
│   ├── tests/                    vitest tests
│   ├── traces/                   R1–R7 session traces
│   └── docs/design_note.md       one-page design note
└── incident-response-n8n/        ← Task 2
    ├── ShopNow_Incident_Router.json
    ├── sheets-data/              CSVs for the Google Sheet
    ├── code-nodes/               JavaScript used in the Code steps
    └── test-scenarios.md
```
