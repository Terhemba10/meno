import "server-only";

/**
 * Email via the Resend REST API (no SDK). Sender comes from EMAIL_FROM, so moving from the
 * test sender (onboarding@resend.dev, which only delivers to the Resend account owner) to a
 * custom domain is a one-line .env change: EMAIL_FROM="Meno <alerts@yourdomain.com>".
 */
export type SendResult = { ok: true; id: string } | { ok: false; reason: "not-configured" | "sender-test-mode" | "rejected" | "network"; detail?: string };

export type Mail = { to: string; subject: string; html: string; text: string };

export async function sendEmail(mail: Mail): Promise<SendResult> {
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

/** Clean light email that also reads well in dark-mode mail apps (no background images, explicit colours). */
export function codeEmail(code: string): Omit<Mail, "to"> {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${spaced} is your Meno sign-in code`,
    text: `Your Meno sign-in code is ${spaced}.\n\nIt works once and expires in 10 minutes. If you didn't ask for it, ignore this email.\n\nMeno never asks for your card or password.`,
    html: `<!doctype html><html><head><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></head>
<body style="margin:0;padding:24px;background:#f5f7fa;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #dde3ea;border-radius:12px">
<tr><td style="padding:24px">
<p style="margin:0 0 4px;font-size:14px;color:#4b5563">Meno</p>
<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">Your sign-in code</h1>
<p style="margin:0 0 16px;font-size:32px;letter-spacing:6px;font-weight:700;color:#1d4ed8">${spaced}</p>
<p style="margin:0 0 8px;font-size:15px;color:#0f172a">It works once and expires in 10 minutes.</p>
<p style="margin:0;font-size:14px;color:#4b5563">Didn't ask for it? Ignore this email. 🔒 Meno never asks for your card or password.</p>
</td></tr></table></body></html>`,
  };
}
