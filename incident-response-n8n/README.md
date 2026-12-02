# ShopNow Smart Incident Response Agent (n8n)

An n8n workflow that helps ShopNow's front-desk support team, who aren't engineers, answer one question when something breaks:

> **"Which team should handle this incident, and what should the front desk do first?"**

## What's in this folder

| File | What it is |
|---|---|
| `ShopNow_Incident_Router.json` | **The workflow export (the deliverable).** Import it into n8n. |
| `sheets-data/Team Directory.csv` | Data for the *Team Directory* tab of the Google Sheet |
| `sheets-data/Incident History.csv` | Data for the *Incident History* tab of the Google Sheet |
| `code-nodes/*.js` | Readable copies of the JavaScript inside the workflow's Code steps (already included in the JSON) |
| `test-scenarios.md` | Inputs to try, and what to expect from each |

## How the workflow works

```mermaid
flowchart TD
    T([Manual Trigger]) --> I[Incident Input]
    I --> R[Redact Sensitive Text<br/>masks emails, phones, cards, keys]
    R --> E[Enrich Context<br/>severity_hint + urgency]
    E --> TD[Read Team Directory]
    TD --> IH[Read Incident History]
    IH --> B[Build Agent Input]
    B --> AG[Incident Routing Agent]
    M[Groq Chat Model<br/>openai/gpt-oss-120b] -. model .-> AG
    T1[Team_Directory_Lookup tool] -. tool .-> AG
    T2[Incident_History_Lookup tool] -. tool .-> AG
    AG --> V[Output Checks]
    V --> C{Checks passed?}
    C -- yes --> D[Decision Validation]
    D --> F[Final Summary]
    C -- no --> RL{Retries left?<br/>max 2}
    RL -- "yes: send the reasons back" --> AG
    RL -- no --> MR[Manual Routing Needed]
```

1. **Input.** The front desk describes the problem in plain words: what's wrong, the exact error (optional), roughly how many customers are affected, and how many minutes ago it started.
2. **Mask private details.** Emails, phone numbers, card numbers and key-like strings are replaced with `[REDACTED_…]` before the AI sees anything.
3. **Add context.** The workflow works out a severity (low/medium/high) and an urgency (new/ongoing/prolonged). The rules:

   | Severity | When |
   |---|---|
   | High | 100+ customers affected, or money involved (payment, checkout, charge, card, refund, billing) and 20+ customers affected |
   | Medium | 10+ customers, or any money-related problem |
   | Low | Anything else |

   | Urgency | When |
   |---|---|
   | New | Under 15 minutes since the first report |
   | Ongoing | 15–60 minutes |
   | Prolonged | Over 60 minutes |

   A medium incident that becomes prolonged is raised to high. Money problems hurt revenue and trust fastest, and long-running problems keep getting worse.
4. **The agent decides.** The AI agent looks up the Team Directory to choose the team and contact. It looks up the Incident History only when the problem might have happened before. It cites a matching incident ID, or says clearly that there's no match.
5. **Check the answer.** Code checks that:
   - the team is an exact name from the sheet;
   - the contact details match the sheet;
   - the incident ID is real or "None";
   - a high-severity incident isn't answered with "just monitor".

   If any check fails, the reasons go back to the agent for another try, at most 2 retries. After that, the workflow stops and says a person needs to route the incident.
6. **Validate the decision.** It checks that the first action fits the severity and that the tone of the customer message fits the urgency.
7. **Plain-English summary.** The workflow ends with a short, readable summary for the front desk, not raw JSON.

## Setup

### 1. Start n8n

Use either **n8n Cloud** (free trial at n8n.io, the quickest option) or self-hosted n8n with Docker:

```bash
docker volume create n8n_data
docker run -it --rm --name n8n -p 5678:5678 \
  -e GENERIC_TIMEZONE="Asia/Kolkata" -e TZ="Asia/Kolkata" \
  -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Then open http://localhost:5678.

### 2. Create the Google Sheet

1. Create a new Google Sheet named **Incident-n8n**.
2. Go to **File → Import → Upload**, choose `sheets-data/Team Directory.csv`, and pick **"Insert new sheet(s)"**.
3. Do the same for `sheets-data/Incident History.csv`.
4. Make sure the two tabs are named exactly **Team Directory** and **Incident History**, then delete the empty "Sheet1".

### 3. Import the workflow

In n8n, go to **Workflows → Create Workflow → ⋯ (top right) → Import from File**, then choose `ShopNow_Incident_Router.json`.

### 4. Connect your accounts

Credentials are never included in an export, so after importing you need to connect them:

1. **Google Sheets.** Open each of these four steps: *Read Team Directory*, *Read Incident History*, *Team_Directory_Lookup* and *Incident_History_Lookup*. In each one:
   - choose or create a **Google Sheets** credential;
   - under **Document**, pick **Incident-n8n**;
   - check that the sheet name is still correct.

   On n8n Cloud, signing in with Google is one click. On self-hosted n8n, you first need to create an OAuth client in Google Cloud Console. In n8n's credential screen, click "Docs" for the step-by-step guide.
2. **AI model.** The workflow uses **Groq** with the model `openai/gpt-oss-120b`. Open **Groq Chat Model** and choose or create a **Groq** credential. Paste your Groq API key into that credential (inside n8n, never into the workflow file), then check that the model is still selected.

### 5. Run it

Click **Execute workflow**, then open **Final Summary** to read the answer. To try the other cases, see `test-scenarios.md`.

## Exporting for submission

If you change anything, download the workflow again from **⋯ → Download** and replace `ShopNow_Incident_Router.json` with the new file. The export contains only the names of your credentials, never the keys themselves, but open it and check before you submit.
