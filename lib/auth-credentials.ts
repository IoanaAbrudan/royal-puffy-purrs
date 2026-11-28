import { timingSafeEqual } from "node:crypto";

import { getStoredPasswordHash } from "@/lib/admin-credential-store";
import { verifyPasswordHash } from "@/lib/admin-password";

function matchesEnvPassword(password: string, adminPassword: string) {
  const provided = Buffer.from(password);
  const expected = Buffer.from(adminPassword);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/**
 * A password set through the email reset flow takes precedence over the
 * ADMIN_PASSWORD environment variable. Throws if the credential store is
 * configured but unreachable, so an outage never falls back to the old password.
 */
export async function verifyCredentials(email: string, password: string) {
  const adminEmail = process.env.ADMIN_EMAIL ?? "cattery@royalpuffypurrs.com";
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminPassword) return false;
  if (email.trim().toLowerCase() !== adminEmail.trim().toLowerCase()) {
    return false;
  }

  const storedHash = await getStoredPasswordHash();
  if (storedHash) return verifyPasswordHash(password, storedHash);

  return matchesEnvPassword(password, adminPassword);
}
