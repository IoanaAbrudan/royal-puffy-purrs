import {
  getStoredPasswordHash,
  isCredentialStoreAvailable,
  setStoredPasswordHash,
  tryAcquireResetCooldown,
} from "@/lib/admin-credential-store";
import { hashPassword } from "@/lib/admin-password";
import { isSessionSecretConfigured } from "@/lib/auth-session";
import { sendEmail, isEmailConfigured } from "@/lib/email";
import {
  RESET_TOKEN_TTL_MINUTES,
  createResetToken,
  credentialFingerprint,
  verifyResetToken,
} from "@/lib/password-reset-token";
import { siteConfig } from "@/content/site";

const REQUEST_COOLDOWN_SECONDS = 60;

export function getAdminEmail() {
  return (process.env.ADMIN_EMAIL ?? "cattery@royalpuffypurrs.com").trim();
}

export function isAdminEmail(email: string) {
  return email.trim().toLowerCase() === getAdminEmail().toLowerCase();
}

export function getResetAvailability() {
  const missing: string[] = [];
  if (!isSessionSecretConfigured()) missing.push("AUTH_SECRET");
  if (!process.env.ADMIN_PASSWORD) missing.push("ADMIN_PASSWORD");
  if (!isCredentialStoreAvailable()) {
    missing.push("UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN");
  }
  if (!isEmailConfigured()) {
    missing.push("RESEND_API_KEY / EMAIL_FROM (or PASSWORD_RESET_FROM_EMAIL)");
  }
  return { available: missing.length === 0, missing };
}

async function currentFingerprint() {
  const stored = await getStoredPasswordHash();
  return credentialFingerprint(
    stored ? `stored:${stored}` : `env:${process.env.ADMIN_PASSWORD ?? ""}`,
  );
}

function buildResetEmail(link: string) {
  const subject = `${siteConfig.name} — reset your seller password`;
  const text = [
    `We received a request to reset the seller password for ${siteConfig.name}.`,
    "",
    `Use this link within ${RESET_TOKEN_TTL_MINUTES} minutes to choose a new password:`,
    link,
    "",
    "If you did not request this, you can ignore this email. Your password will not change.",
  ].join("\n");
  const html = `<p>We received a request to reset the seller password for <strong>${siteConfig.name}</strong>.</p>
<p><a href="${link}">Choose a new password</a></p>
<p>This link expires in ${RESET_TOKEN_TTL_MINUTES} minutes and works once.</p>
<p>If you did not request this, you can ignore this email. Your password will not change.</p>`;
  return { subject, text, html };
}

/**
 * Sends a reset link when the address matches the seller account. Callers must
 * respond identically whether or not it matched, so this returns nothing.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  if (!isAdminEmail(email)) return;

  const allowed = await tryAcquireResetCooldown(REQUEST_COOLDOWN_SECONDS);
  if (!allowed) return;

  const token = await createResetToken(await currentFingerprint());
  // Built from configured site URL, never from request headers.
  const link = `${siteConfig.url}/admin/reset-password?token=${encodeURIComponent(token)}`;
  const { subject, text, html } = buildResetEmail(link);

  await sendEmail({ to: getAdminEmail(), subject, text, html });
}

export async function isResetTokenValid(token: string): Promise<boolean> {
  if (!token) return false;
  return verifyResetToken(token, await currentFingerprint());
}

export async function completePasswordReset(
  token: string,
  newPassword: string,
): Promise<boolean> {
  if (!(await isResetTokenValid(token))) return false;
  await setStoredPasswordHash(await hashPassword(newPassword));
  return true;
}
