// Guardrail: mask personal or secret details BEFORE anything reaches the AI.
// Masks: email addresses, phone numbers, card numbers / long numbers, and token-like strings (API keys).
function redact(text) {
  if (!text) return { text: text ?? '', hits: 0 };
  let hits = 0;
  const sub = (re, label, keep = () => false) => {
    text = text.replace(re, (m) => {
      if (keep(m)) return m;
      hits++;
      return `[REDACTED_${label}]`;
    });
  };
  // 1) email addresses
  sub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'EMAIL');
  // 2) international phone numbers starting with + (e.g. +91 98765 43210)
  sub(/\+\d[\d\s().-]{7,}\d/g, 'PHONE', (m) => m.replace(/\D/g, '').length < 10);
  // 3) card numbers and other long digit runs (13-19 digits, spaces or dashes allowed)
  sub(/\b\d(?:[ -]?\d){12,18}\b/g, 'CARD_OR_LONG_NUMBER');
  // 4) token-like strings: 20+ characters mixing letters and at least 4 digits (sk_live_..., AKIA...)
  sub(/\b[A-Za-z0-9_\-]{20,}\b/g, 'TOKEN',
      (m) => !(/[A-Za-z]/.test(m) && (m.match(/\d/g) || []).length >= 4));
  // 5) other phone numbers: 10-12 digits, spaces/dashes/brackets allowed (e.g. 98765 43210, (020) 7946 0958)
  sub(/\(?\b\d[\d\s().-]{8,}\d\b/g, 'PHONE', (m) => {
    const digits = m.replace(/\D/g, '').length;
    return digits < 10 || digits > 12;
  });
  return { text, hits };
}

return $input.all().map((item) => {
  const j = item.json;
  const s = redact(String(j.error_summary ?? ''));
  const e = redact(String(j.specific_error ?? ''));
  return { json: { ...j, error_summary: s.text, specific_error: e.text, redactions: s.hits + e.hits } };
});
