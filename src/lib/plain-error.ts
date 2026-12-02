/** Turns a technical error into words a person understands. Never shows raw answers, code or stack traces. */
export function plainError(e: unknown, fallback = "Something went wrong. Meno tries again on the next check."): string {
  const m = (e instanceof Error ? e.message : String(e ?? "")).trim();
  if (/invalid_token|unauthorized|\b401\b|token.*expired/i.test(m)) return "Your Agent Vault connection ran out. Reconnect it in Get started.";
  if (/fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|timed? ?out|aborted|upstream|socket|network|HTTP error|\b50[0-4]\b/i.test(m)) return "A service didn't answer. Meno tries again on the next check.";
  if (/\b4\d\d\b|invalid_request/.test(m)) return "The fare service didn't accept the request. Nothing was paid for it.";
  // anything that looks like code, JSON or a trace stays out of sight
  if (!m || m.length > 160 || /[{}<>\\]|status=|code=|\bat \S+:\d|[A-Z][a-z]+Error\b|SQL/.test(m)) return fallback;
  return m;
}
