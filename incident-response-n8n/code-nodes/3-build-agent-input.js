// Collects the incident details plus the list of real team names, contacts and incident IDs from the sheet.
// The lists are NOT shown to the agent; they are used later by "Output Checks" to verify the agent's answer.
const inc = $('Enrich Context').first().json;
const teams = $('Read Team Directory').all().map((i) => i.json);
const history = $('Read Incident History').all().map((i) => i.json);

return [{
  json: {
    ...inc,
    valid_teams: teams.map((t) => String(t.team).trim()),
    team_contacts: Object.fromEntries(teams.map((t) => [String(t.team).trim(),
      { contact: String(t.on_call_contact).trim(), channel: String(t.escalation_channel).trim() }])),
    valid_incident_ids: history.map((h) => String(h.incident_id).trim()),
    feedback: '',
  },
}];
