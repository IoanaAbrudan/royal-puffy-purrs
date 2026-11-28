import { createHmac, timingSafeEqual } from "node:crypto";

import { SignJWT, jwtVerify } from "jose";

import { getSecret } from "@/lib/auth-session";

const AUDIENCE = "admin-password-reset";
const PURPOSE = "admin-password-reset";
export const RESET_TOKEN_TTL_MINUTES = 30;

function signingKey() {
  // Derived so a session cookie can never be replayed as a reset token.
  return createHmac("sha256", getSecret()).update(AUDIENCE).digest();
}

/**
 * Identifies the password a token was issued against. Once the password
 * changes this value changes too, which makes every earlier link invalid.
 */
export function credentialFingerprint(credentialSource: string) {
  return createHmac("sha256", getSecret())
    .update(`credential-version:${credentialSource}`)
    .digest("hex")
    .slice(0, 32);
}

export async function createResetToken(fingerprint: string) {
  return new SignJWT({ purpose: PURPOSE, pwv: fingerprint })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${RESET_TOKEN_TTL_MINUTES}m`)
    .sign(signingKey());
}

export async function verifyResetToken(
  token: string,
  currentFingerprint: string,
): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });

    if (payload.purpose !== PURPOSE || typeof payload.pwv !== "string") {
      return false;
    }

    const provided = Buffer.from(payload.pwv);
    const expected = Buffer.from(currentFingerprint);
    if (provided.length !== expected.length) return false;
    return timingSafeEqual(provided, expected);
  } catch {
    return false;
  }
}
