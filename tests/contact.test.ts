import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("POST /api/contact", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONTACT_EMAIL", "cattery@example.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://royalpuffypurrs.com");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("PASSWORD_RESET_FROM_EMAIL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("sends through FormSubmit with _url when Resend is not configured", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ success: "true" }, { status: 200 }),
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
          inquiryType: "sale",
          message: "I would like to enquire about your British Shorthair kittens.",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const call = fetchMock.mock.calls[0] as unknown as [
      string,
      { body?: string } | undefined,
    ];
    expect(String(call[0])).toContain("formsubmit.co/ajax/");
    const body = JSON.parse(String(call[1]?.body ?? "{}")) as { _url?: string };
    expect(body._url).toBe("https://royalpuffypurrs.com/contact");
  });

  it("uses Resend when configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "hello@royalpuffypurrs.com");

    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("api.resend.com")) {
        return Response.json({ id: "email_123" }, { status: 200 });
      }
      return Response.json({ error: "unexpected" }, { status: 500 });
    });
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
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("api.resend.com");
  });
});
