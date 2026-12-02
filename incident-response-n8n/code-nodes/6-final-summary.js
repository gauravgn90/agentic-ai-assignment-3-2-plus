// Final output: a short, plain-English summary a non-technical front-desk agent can act on (not raw JSON).
const j = $input.first().json;
const a = j.answer;
const v = j.validation;
const icon = { high: '🔴', medium: '🟠', low: '🟢' }[j.severity_hint] || '⚪';
const history = a.matched_incident_id === 'None'
  ? 'No similar past incident found.'
  : `This looks like ${a.matched_incident_id}. ${a.history_note}`;

const lines = [
  `${icon} Severity: ${String(j.severity_hint).toUpperCase()} · Urgency: ${j.urgency}`,
  '',
  `👉 Team to handle it: ${a.primary_team}`,
  `   Contact: ${a.on_call_contact} · Channel: ${a.escalation_channel}`,
  '',
  `✅ What to do first: ${a.first_action}`,
  '',
  `💬 Message for customers: "${a.message_for_customers}"`,
  '',
  `📚 Past incidents: ${history}`,
  `🧠 Why: ${a.reasoning}`,
  '',
  `Checks: action fits severity: ${v.action_fits ? 'yes' : 'NO'} · tone fits urgency: ${v.tone_fits ? 'yes' : 'NO'}`,
];
if (v.notes.length) lines.push(`⚠️ ${v.notes.join(' ')}`);
if (j.attempt > 0) lines.push(`(Answer accepted after ${j.attempt} ${j.attempt === 1 ? 'retry' : 'retries'}.)`);

return [{ json: { summary: lines.join('\n') } }];
