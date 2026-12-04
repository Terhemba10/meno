import "server-only";

/**
 * Email via the Resend REST API (no SDK). Sender comes from EMAIL_FROM, so moving from the
 * test sender (onboarding@resend.dev, which only delivers to the Resend account owner) to a
 * custom domain is a one-line .env change: EMAIL_FROM="Meno <alerts@yourdomain.com>".
 */
export type SendResult = { ok: true; id: string } | { ok: false; reason: "not-configured" | "sender-test-mode" | "rejected" | "network"; detail?: string };

/** Resend's shared test sender only reaches the owner. A verified domain in EMAIL_FROM switches this off by itself. */
export const emailTestMode = () => /@resend\.dev\b/i.test(process.env.EMAIL_FROM ?? "") && !!process.env.OWNER_EMAIL;
export const emailBlocked = (address: string) => emailTestMode() && address.trim().toLowerCase() !== process.env.OWNER_EMAIL!.trim().toLowerCase();
export const NEEDS_DOMAIN = "Email alerts need a verified domain. Use Telegram.";

export type Mail = { to: string; subject: string; html: string; text: string };

export async function sendEmail(mail: Mail): Promise<SendResult> {
  if (emailBlocked(mail.to)) return { ok: false, reason: "sender-test-mode" };
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { ok: false, reason: "not-configured" };
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (res.ok && body.id) return { ok: true, id: body.id };
  const msg = `${body.name ?? ""} ${body.message ?? ""}`.toLowerCase();
  // Resend refuses non-owner recipients while the sender is the shared test address / no verified domain.
  // (403 for real non-owner addresses; 422 "use our testing email address" for reserved domains like example.com)
  if ((res.status === 403 || res.status === 422) && /(testing email|verify a domain|own email)/.test(msg)) return { ok: false, reason: "sender-test-mode" };
  return { ok: false, reason: "rejected", detail: `HTTP ${res.status}` };
}

/** Images in an email must load from the public site: never from localhost. */
const imageBase = () => {
  const u = (process.env.APP_URL ?? "").replace(/[/]+$/, "");
  return u.startsWith("https://") && !u.includes("localhost") && !u.includes("127.0.0.1") ? u : "https://meno-sand.vercel.app";
};

/** The logo row at the top left of EVERY Meno email. Tables, because Gmail and Outlook ignore flex. */
const header = () => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
<td valign="middle" style="padding:0 10px 0 0;vertical-align:middle"><img src="${imageBase()}/meno-logo.png" width="32" height="32" alt="Meno" style="display:block;border:0;border-radius:7px"></td>
<td valign="middle" style="vertical-align:middle;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:20px;line-height:32px;font-weight:700;color:#0F172A">Meno</td>
</tr></table>`;

/** Clean light email that also reads well in dark-mode mail apps (no background images, explicit colours). */
export function codeEmail(code: string, kind: "sign-in" | "security" = "sign-in"): Omit<Mail, "to"> {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${spaced} is your Meno ${kind} code`,
    text: `Your Meno ${kind} code is ${spaced}.\n\nIt works once and expires in 10 minutes. If you didn't ask for it, ignore this email.\n\nMeno never asks for your card or password.`,
    html: `<!doctype html><html><head><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></head>
<body style="margin:0;padding:24px;background:#f5f7fa;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #dde3ea;border-radius:12px">
<tr><td style="padding:24px">
${header()}
<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">Your ${kind} code</h1>
<p style="margin:0 0 16px;font-size:32px;letter-spacing:6px;font-weight:700;color:#1d4ed8">${spaced}</p>
<p style="margin:0 0 8px;font-size:15px;color:#0f172a">It works once and expires in 10 minutes.</p>
<p style="margin:0;font-size:14px;color:#4b5563">Didn't ask for it? Ignore this email. 🔒 Meno never asks for your card or password.</p>
</td></tr></table></body></html>`,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function shell(inner: string, preheader: string) {
  return `<!doctype html><html><head><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></head>
<body style="margin:0;padding:24px;background:#f5f7fa;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dde3ea;border-radius:12px">
<tr><td style="padding:24px">${header()}${inner}
<p style="margin:24px 0 0;font-size:13px;color:#4b5563">🔒 Meno never sees your card or password. Change which alerts you get in Settings → Notifications.</p>
</td></tr></table></body></html>`;
}

/** One alert: clear title, what happened, the time, and a link to the activity. */
export function alertEmail(a: { title: string; body: string; link?: string | null; linkLabel?: string | null; at: string; timeZone: string; important: boolean; decide?: { approve: string; decline: string } }): Omit<Mail, "to"> {
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: a.timeZone }).format(new Date(a.at));
  const btn = (href: string, label: string, bg: string, fg: string, border: string) => `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};border:1px solid ${border};text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px;margin:0 8px 8px 0">${label}</a>`;
  const button = a.decide
    ? `<p style="margin:20px 0 0">${btn(a.decide.approve, "Approve once", "#2563eb", "#ffffff", "#2563eb")}${btn(a.decide.decline, "Decline", "#ffffff", "#0f172a", "#cbd5e1")}</p><p style="margin:4px 0 0;font-size:13px;color:#4b5563">These links work once, for 30 minutes. You confirm on the next page.</p>`
    : a.link
    ? `<p style="margin:20px 0 0"><a href="${esc(a.link)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px">${
        a.linkLabel ? esc(a.linkLabel) : a.link.startsWith("https://app.agentvault.io") ? "Open approval in Agent Vault" : /approvals/.test(a.link) ? "Review and approve" : "Open in Meno"
      }</a></p>`
    : "";
  return {
    subject: a.title,
    text: `${a.title}\n\n${a.body}\n\n${when} (${a.timeZone})${a.decide ? `\nApprove once: ${a.decide.approve}\nDecline: ${a.decide.decline}` : a.link ? `\n${a.link}` : ""}\n\nMeno never sees your card or password.`,
    html: shell(
      `<p style="margin:0 0 4px;font-size:13px;color:${a.important ? "#8a3a07" : "#4b5563"};font-weight:600">${a.important ? "Important" : "Meno update"}</p>
<h1 style="margin:0 0 12px;font-size:19px;line-height:1.3;color:#0f172a">${esc(a.title)}</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.5;color:#0f172a">${esc(a.body)}</p>
<p style="margin:0;font-size:13px;color:#4b5563">${esc(when)} · ${esc(a.timeZone)}</p>${button}`,
      a.body,
    ),
  };
}

/** The once-a-day email: the waiting routine updates (if any) and the fare numbers. */
export function summaryEmail(a: { items: { title: string; body: string; at: string }[]; timeZone: string; appUrl: string; stats?: { label: string; lines: string[] }[] }): Omit<Mail, "to"> {
  const stats = a.stats ?? [];
  const statsHtml = stats.length
    ? `<h2 style="margin:20px 0 4px;font-size:15px;color:#0f172a">Checks and alerts</h2>${stats.map((s) => `<p style="margin:8px 0 0;font-size:13px;line-height:20px;color:#4b5563"><strong style="color:#0f172a">${esc(s.label)}</strong><br>${s.lines.map((l) => esc(l)).join("<br>")}</p>`).join("")}`
    : "";
  const statsText = stats.length ? `\n\nChecks and alerts\n${stats.map((s) => `${s.label}\n${s.lines.join("\n")}`).join("\n")}` : "";
  const fmt = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: a.timeZone }).format(new Date(iso));
  const rows = a.items
    .map((i) => `<tr><td style="padding:8px 0;border-top:1px solid #eef1f5;font-size:14px;color:#0f172a"><strong>${esc(i.title)}</strong><br><span style="color:#4b5563">${esc(i.body)} · ${fmt(i.at)}</span></td></tr>`)
    .join("");
  const n = a.items.length;
  const count = `${n} update${n === 1 ? "" : "s"}`;
  const quiet = "No new updates waiting today.";
  return {
    subject: n ? `Your Meno summary: ${count} today` : "Your Meno daily summary",
    text: `Your Meno summary\n\n${n ? a.items.map((i) => `• ${i.title} (${fmt(i.at)}): ${i.body}`).join("\n") : quiet}${statsText}\n\n${a.appUrl}/activity`,
    html: shell(
      `<h1 style="margin:0 0 12px;font-size:19px;color:#0f172a">Today with Meno</h1>${n ? `<table role="presentation" width="100%">${rows}</table>` : `<p style="margin:0;font-size:14px;color:#4b5563">${quiet}</p>`}${statsHtml}
<p style="margin:20px 0 0"><a href="${esc(a.appUrl)}/activity" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px">See all activity</a></p>`,
      n ? `${count} from Meno today` : "Your fare checks and alerts so far",
    ),
  };
}
