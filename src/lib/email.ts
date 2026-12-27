/**
 * Minimal email delivery via Resend's HTTP API (optional). When no provider is
 * configured, emails are written to the server log and — outside production or
 * when ALLOW_DEV_EMAIL_LINKS=true — the action/response surfaces the link so
 * local verification and password reset flows remain testable.
 */

export function emailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function devLinksAllowed(): boolean {
  if (emailDeliveryConfigured()) return false;
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEV_EMAIL_LINKS === "true";
}

interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(message: EmailMessage): Promise<{ delivered: boolean }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Lumiere <onboarding@resend.dev>";

  if (!apiKey) {
    console.info(`[email:dev] to=${message.to} subject="${message.subject}"\n${message.text}`);
    return { delivered: false };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error(`[email] Resend rejected message: HTTP ${response.status}`);
      return { delivered: false };
    }
    return { delivered: true };
  } catch (err) {
    console.error(`[email] delivery failed: ${err instanceof Error ? err.message : "unknown error"}`);
    return { delivered: false };
  }
}
