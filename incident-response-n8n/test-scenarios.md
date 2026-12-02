# Test scenarios

To try a scenario, open the **Incident Input** step in n8n, replace the four values with the ones below, and click **Execute workflow**. Then open the **Final Summary** step to read the answer.

## A: Checkout failure (with personal details to mask). This is the default.

| Field | Value |
|---|---|
| error_summary | Lots of customers are calling saying checkout breaks when they try to pay. One lady (priya.s@gmail.com, +91 98765 43210) said her card 4111 1111 1111 1111 didn't go through. |
| specific_error | Something went wrong |
| users_affected | around 150 |
| minutes_since_start | 25 |

**Expect:**
- Team: Payments backend. Severity high, urgency ongoing.
- Matches **INC-101**, and the first action is to escalate right away.
- The incident history tool **is** used.
- The email, phone and card number are masked before the agent sees them.

## B: Search broken (should pick a different team)

| Field | Value |
|---|---|
| error_summary | Customers say search shows no results for anything, even "shoes" |
| specific_error | *(leave empty)* |
| users_affected | a few dozen |
| minutes_since_start | 5 |

**Expect:**
- Team: **Catalog and search**. Severity medium, urgency new.
- Matched incident is **None**, and the incident history tool should **not** be used.

## C: Charged twice (matches a different past incident)

| Field | Value |
|---|---|
| error_summary | Two customers emailed saying they were charged twice for one order |
| specific_error | *(leave empty)* |
| users_affected | 2 |
| minutes_since_start | 90 |

**Expect:**
- Team: Payments backend. Severity high (money involved and it's been going on a while), urgency prolonged.
- Matches **INC-087**, and the customer message apologises for the delay.

## D: Wrong prices (low severity)

| Field | Value |
|---|---|
| error_summary | A couple of products show the wrong price on the website |
| specific_error | *(leave empty)* |
| users_affected | a few |
| minutes_since_start | 10 |

**Expect:**
- Team: Catalog and search. Severity low, urgency new, and a calm tone.

## E: Showing the retry and the "manual routing" fallback

1. Open the **Output Checks** step and add this line just above `const attempt = $runIndex;`:
   ```js
   reasons.push('Demo: forcing a failed check.');
   ```
2. Run the workflow. You'll see the agent run 3 times (the first answer plus 2 retries). After that, the workflow ends at **Manual Routing Needed** with the message that a person has to route this incident.
3. Remove the line again afterwards.
