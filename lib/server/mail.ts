import "server-only";

const FROM = "Jacmiya Safaris <info@jacmiyasafaris.com>";

/** Sends one email through Resend (same account and sender as the contact form). */
export async function sendEmail(payload: { to: string; subject: string; html: string; text?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, ...payload }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { message?: string }).message ?? `Resend ${res.status}`);
  }
}
