// Guardrail: check the agent's answer. If anything fails, the reasons are sent back to the agent (max 2 retries).
const base = $('Build Agent Input').first().json;
const raw = String($input.first().json.output ?? '');
const reasons = [];
let ans = null;

try {
  const m = raw.match(/\{[\s\S]*\}/);
  ans = JSON.parse(m ? m[0] : raw);
} catch (e) {
  reasons.push('Your answer was not valid JSON in the required format.');
}

if (ans) {
  // 1) the primary team must be an exact team name from the Team Directory
  if (!base.valid_teams.includes(ans.primary_team))
    reasons.push(`primary_team "${ans.primary_team}" is not an exact team name. Use one of: ${base.valid_teams.join(', ')}.`);

  // 2) the matched incident ID must be "None" or a real ID from Incident History
  const id = String(ans.matched_incident_id ?? '').trim();
  if (id !== 'None' && !base.valid_incident_ids.includes(id))
    reasons.push(`matched_incident_id "${id}" does not exist. Use "None" or one of: ${base.valid_incident_ids.join(', ')}.`);

  // 3) severity must not be downplayed: a high incident can't be answered with "just monitor"
  //    (an action counts as "active" if it escalates, pages, contacts or notifies someone)
  const action = String(ans.first_action ?? '').toLowerCase();
  const active = /(escalat|page|call|contact|notify|alert|post in|raise|message)/.test(action);
  if (base.severity_hint === 'high' && !active)
    reasons.push('severity_hint is high, so the first action must not be just monitoring. Recommend an immediate escalation (contact the on-call team or post in the escalation channel).');

  // 4) contact details must come from the sheet, not from the agent's imagination
  const c = base.team_contacts[ans.primary_team];
  if (c && (String(ans.on_call_contact).trim() !== c.contact || String(ans.escalation_channel).trim() !== c.channel))
    reasons.push(`Contact details must match the Team Directory exactly: ${c.contact} and ${c.channel}.`);
}

const attempt = $runIndex; // 0 = first answer, 1 = first retry, 2 = second retry
return [{
  json: {
    ...base,
    answer: ans,
    passed: reasons.length === 0,
    reasons,
    feedback: reasons.join(' '),
    attempt,
    can_retry: attempt < 2,
  },
}];
