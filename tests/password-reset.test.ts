// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as forgotPassword } from "@/app/api/admin/forgot-password/route";
import { POST as resetPassword } from "@/app/api/admin/reset-password/route";
import { resetMemoryCooldownForTests } from "@/lib/admin-credential-store";
import { createSession } from "@/lib/auth-session";
import { verifyCredentials } from "@/lib/auth-credentials";
import { verifyResetToken } from "@/lib/password-reset-token";

const ADMIN_EMAIL = "cattery@royalpuffypurrs.com";
const ORIGINAL_PASSWORD = "original-password-123";
const NEW_PASSWORD = "brand-new-password-456";

let tempDir: string;
let sentEmails: string[];

function jsonRequest(url: string, body: unknown) {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function requestReset(email: string) {
  return forgotPassword(jsonRequest("/api/admin/forgot-password", { email }));
}

function submitReset(token: string, password: string) {
  return resetPassword(
    jsonRequest("/api/admin/reset-password", { token, password }),
  );
}

function lastEmailToken() {
  const last = sentEmails.at(-1);
  expect(last, "an email should have been sent").toBeDefined();
  const match = last!.match(/token=([^\s]+)/);
  expect(match, "email should contain a reset link").not.toBeNull();
  return decodeURIComponent(match![1]);
}

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "reset-test-"));
  sentEmails = [];
  resetMemoryCooldownForTests();

  vi.stubEnv("ADMIN_EMAIL", ADMIN_EMAIL);
  vi.stubEnv("ADMIN_PASSWORD", ORIGINAL_PASSWORD);
  vi.stubEnv("AUTH_SECRET", "test-auth-secret-with-enough-length");
  vi.stubEnv("ADMIN_CREDENTIAL_FILE", path.join(tempDir, "credentials.json"));
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("KV_REST_API_URL", "");
  vi.stubEnv("RESEND_API_KEY", "");

  vi.spyOn(console, "info").mockImplementation((message: unknown) => {
    sentEmails.push(String(message));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(tempDir, { recursive: true, force: true });
});

describe("forgot password", () => {
  it("emails a reset link to the seller address", async () => {
    const response = await requestReset(ADMIN_EMAIL);

    expect(response.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]).toContain(`To: ${ADMIN_EMAIL}`);
    expect(sentEmails[0]).toMatch(/\/admin\/reset-password\?token=/);
  });

  it("answers identically for an unknown address and sends nothing", async () => {
    const known = await (await requestReset(ADMIN_EMAIL)).json();
    resetMemoryCooldownForTests();
    sentEmails = [];

    const unknownResponse = await requestReset("stranger@example.com");

    expect(unknownResponse.status).toBe(200);
    expect(await unknownResponse.json()).toEqual(known);
    expect(sentEmails).toHaveLength(0);
  });

  it("matches the seller address regardless of case", async () => {
    await requestReset(ADMIN_EMAIL.toUpperCase());

    expect(sentEmails).toHaveLength(1);
  });

  it("limits how often emails can be requested", async () => {
    await requestReset(ADMIN_EMAIL);
    await requestReset(ADMIN_EMAIL);

    expect(sentEmails).toHaveLength(1);
  });

  it("rejects a malformed email address", async () => {
    const response = await requestReset("not-an-email");

    expect(response.status).toBe(400);
  });

  it("reports unavailable in production without a credential store", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await requestReset(ADMIN_EMAIL);

    expect(response.status).toBe(503);
    expect(sentEmails).toHaveLength(0);
  });
});

describe("reset password", () => {
  it("sets a new password that replaces the old one", async () => {
    expect(await verifyCredentials(ADMIN_EMAIL, ORIGINAL_PASSWORD)).toBe(true);

    await requestReset(ADMIN_EMAIL);
    const response = await submitReset(lastEmailToken(), NEW_PASSWORD);

    expect(response.status).toBe(200);
    expect(await verifyCredentials(ADMIN_EMAIL, NEW_PASSWORD)).toBe(true);
    expect(await verifyCredentials(ADMIN_EMAIL, ORIGINAL_PASSWORD)).toBe(false);
  });

  it("works only once per link", async () => {
    await requestReset(ADMIN_EMAIL);
    const token = lastEmailToken();

    expect((await submitReset(token, NEW_PASSWORD)).status).toBe(200);
    const second = await submitReset(token, "another-password-789");

    expect(second.status).toBe(400);
    expect(await verifyCredentials(ADMIN_EMAIL, NEW_PASSWORD)).toBe(true);
  });

  it("rejects a tampered token", async () => {
    await requestReset(ADMIN_EMAIL);
    const token = lastEmailToken();
    const tampered = `${token.slice(0, -4)}AAAA`;

    const response = await submitReset(tampered, NEW_PASSWORD);

    expect(response.status).toBe(400);
    expect(await verifyCredentials(ADMIN_EMAIL, ORIGINAL_PASSWORD)).toBe(true);
  });

  it("rejects an expired token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await requestReset(ADMIN_EMAIL);
      const token = lastEmailToken();

      vi.setSystemTime(Date.now() + 31 * 60 * 1000);
      const response = await submitReset(token, NEW_PASSWORD);

      expect(response.status).toBe(400);
      expect(await verifyCredentials(ADMIN_EMAIL, ORIGINAL_PASSWORD)).toBe(
        true,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects a weak password without consuming the link", async () => {
    await requestReset(ADMIN_EMAIL);
    const token = lastEmailToken();

    const weak = await submitReset(token, "short");
    expect(weak.status).toBe(400);

    const retry = await submitReset(token, NEW_PASSWORD);
    expect(retry.status).toBe(200);
  });

  it("does not accept a session cookie as a reset token", async () => {
    const session = await createSession(ADMIN_EMAIL);

    const response = await submitReset(session, NEW_PASSWORD);

    expect(response.status).toBe(400);
    expect(await verifyResetToken(session, "anything")).toBe(false);
  });

  it("invalidates links issued before the password changed", async () => {
    await requestReset(ADMIN_EMAIL);
    const firstToken = lastEmailToken();

    resetMemoryCooldownForTests();
    await requestReset(ADMIN_EMAIL);
    const secondToken = lastEmailToken();

    expect((await submitReset(secondToken, NEW_PASSWORD)).status).toBe(200);
    expect(
      (await submitReset(firstToken, "yet-another-password-1")).status,
    ).toBe(400);
  });
});
