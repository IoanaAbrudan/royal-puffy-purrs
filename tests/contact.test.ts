import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("POST /api/contact", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONTACT_EMAIL", "cattery@royalpuffypurrs.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://royalpuffypurrs.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns 503 when Resend is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("PASSWORD_RESET_FROM_EMAIL", "");

    const { POST } = await import("@/app/api/contact/route");
    const response = await POST(
      new Request("https://royalpuffypurrs.com/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Alex Example",
          email: "alex@example.com",
          inquiryType: "sale",
          message: "I would like to enquire about your British Shorthair kittens.",
        }),
      }),
    );

    expect(response.status).toBe(503);
  });

  it("uses Resend when configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "hello@royalpuffypurrs.com");

    const fetchMock = vi.fn(async () =>
      Response.json({ id: "email_123" }, { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("@/app/api/contact/route");
    const response = await POST(
      new Request("https://royalpuffypurrs.com/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Alex Example",
          email: "alex@example.com",
          inquiryType: "hotel",
          message: "Please tell me about garden suite availability next month.",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const firstCall = fetchMock.mock.calls[0] as unknown as [string] | undefined;
    expect(String(firstCall?.[0])).toContain("api.resend.com");
  });
});
