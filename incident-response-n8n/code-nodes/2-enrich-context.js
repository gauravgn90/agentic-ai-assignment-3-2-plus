// Context enrichment: derive severity_hint (low / medium / high) and urgency (new / ongoing / prolonged).
//
// Thresholds (and why):
//   severity_hint = high    if 100+ customers are affected, or money is involved (payment, checkout, charge, card,
//                           refund, billing) and 20+ customers are affected. That is real revenue or trust damage.
//   severity_hint = medium  if 10+ customers are affected, or money is involved at all.
//   severity_hint = low     otherwise.
//   urgency = new           under 15 minutes since the first report
//   urgency = ongoing       15 to 60 minutes
//   urgency = prolonged     over 60 minutes
//   A prolonged medium incident is raised to high, because problems that drag on keep getting worse.

// users_affected is free text written by the front desk ("around 150", "lots", "a few"), so turn it into a number.
function parseUsers(v) {
  const s = String(v ?? '').toLowerCase().replace(/,/g, '');
  const n = s.match(/\d+/);
  if (n) return parseInt(n[0], 10);
  const words = [
    [/\b(everyone|all customers|everybody)\b/, 1000],
    [/\bhundreds\b/, 300],
    [/\b(lots|many|loads)\b/, 100],
    [/\bdozens?\b/, 30],
    [/\b(several|some)\b/, 10],
    [/\b(a few|few|couple)\b/, 3],
  ];
  for (const [re, val] of words) if (re.test(s)) return val;
  return 1;
}

return $input.all().map((item) => {
  const j = item.json;
  const users = parseUsers(j.users_affected);
  const mins = parseInt(j.minutes_since_start, 10) || 0;
  const text = `${j.error_summary} ${j.specific_error}`.toLowerCase();
  const money = /(pay|checkout|charge|card|refund|billing)/.test(text);

  let severity_hint = 'low';
  if (users >= 100 || (money && users >= 20)) severity_hint = 'high';
  else if (users >= 10 || money) severity_hint = 'medium';

  const urgency = mins < 15 ? 'new' : mins <= 60 ? 'ongoing' : 'prolonged';
  if (urgency === 'prolonged' && severity_hint === 'medium') severity_hint = 'high';

  return { json: { ...j, users_count: users, minutes: mins, money_related: money, severity_hint, urgency } };
});
