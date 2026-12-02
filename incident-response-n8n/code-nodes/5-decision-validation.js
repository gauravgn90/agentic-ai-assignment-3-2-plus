// Decision validation (simple logic): does the first action fit the severity, and does the tone fit the urgency?
const j = $input.first().json;
const a = j.answer;
const sev = j.severity_hint;
const urg = j.urgency;
const action = String(a.first_action || '').toLowerCase();
const msg = String(a.message_for_customers || '').toLowerCase();
const notes = [];

// 1) first action vs severity
let action_fits = true;
if (sev === 'high' && !/(immediately|now|right away|urgent|escalat|page|contact|call)/.test(action)) {
  action_fits = false;
  notes.push('High severity, but the first action is not immediate.');
}
if (sev === 'low' && /(page|wake|all hands|major incident)/.test(action)) {
  action_fits = false;
  notes.push('The action may be too aggressive for a low-severity issue.');
}

// 2) tone vs urgency
let tone_fits = true;
if (urg === 'prolonged' && !/(sorry|apolog|delay|still|continu)/.test(msg)) {
  tone_fits = false;
  notes.push('The issue is prolonged; the customer message should apologise and acknowledge the delay.');
}
if (urg === 'new' && /(catastroph|disaster|panic|major outage)/.test(msg)) {
  tone_fits = false;
  notes.push('The issue is new; the message sounds alarming. Keep it calm.');
}

return [{ json: { ...j, validation: { action_fits, tone_fits, notes } } }];
