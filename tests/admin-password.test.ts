// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  validateNewPassword,
  verifyPasswordHash,
} from "@/lib/admin-password";

describe("password hashing", () => {
  it("verifies the correct password and rejects a wrong one", async () => {
    const hash = await hashPassword("a-long-enough-password");

    expect(await verifyPasswordHash("a-long-enough-password", hash)).toBe(true);
    expect(await verifyPasswordHash("a-long-enough-passwore", hash)).toBe(
      false,
    );
  });

  it("salts every hash and never stores the plain password", async () => {
    const first = await hashPassword("a-long-enough-password");
    const second = await hashPassword("a-long-enough-password");

    expect(first).not.toBe(second);
    expect(first).not.toContain("a-long-enough-password");
    expect(first.startsWith("scrypt$")).toBe(true);
  });

  it("rejects malformed stored values instead of throwing", async () => {
    expect(await verifyPasswordHash("anything", "")).toBe(false);
    expect(await verifyPasswordHash("anything", "plain-text")).toBe(false);
    expect(await verifyPasswordHash("anything", "scrypt$x$y$z$a$b")).toBe(
      false,
    );
  });
});

describe("validateNewPassword", () => {
  it("accepts a password inside the allowed length", () => {
    expect(validateNewPassword("x".repeat(MIN_PASSWORD_LENGTH))).toBeNull();
  });

  it("rejects short, oversized, and blank passwords", () => {
    expect(validateNewPassword("short")).toMatch(/at least/i);
    expect(validateNewPassword("x".repeat(MAX_PASSWORD_LENGTH + 1))).toMatch(
      /no more than/i,
    );
    expect(validateNewPassword(" ".repeat(MIN_PASSWORD_LENGTH))).toMatch(
      /only spaces/i,
    );
  });
});
