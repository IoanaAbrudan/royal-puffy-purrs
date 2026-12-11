import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kvLists = new Map<string, string[]>();

describe("POST /api/contact", () => {
  beforeEach(() => {
    kvLists.clear();
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "CONTACT_EMAIL",
      "cattery@royalpuffypurrs.com,test@example.com",
    );
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://royalpuffypurrs.com");
    vi.stubEnv("KV_REST_API_URL", "https://example-kv.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "test-token");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("PASSWORD_RESET_FROM_EMAIL", "");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const target = String(url);
        if (target.includes("upstash") || target.includes("example-kv")) {
          const command = JSON.parse(String(init?.body ?? "[]")) as unknown[];
          const [op, key, value] = command;
          if (op === "LPUSH") {
            const list = kvLists.get(String(key)) ?? [];
            list.unshift(String(value));
            kvLists.set(String(key), list);
            return Response.json({ result: list.length });
          }
          if (op === "LTRIM") {
            return Response.json({ result: "OK" });
          }
          return Response.json({ error: "unsupported" }, { status: 400 });
        }

        if (target.includes("formsubmit.co/ajax/")) {
          return Response.json({ success: "true" }, { status: 200 });
        }

        return Response.json({ error: "unexpected" }, { status: 500 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("stores the submission and emails every CONTACT_EMAIL recipient", async () => {
    const fetchMock = vi.mocked(fetch);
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
    expect(kvLists.get("royal-puffy-purrs:contact-submissions")?.length).toBe(
      1,
    );

    const formSubmitCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).includes("formsubmit.co/ajax/"),
    );
    expect(formSubmitCalls).toHaveLength(2);
    expect(String(formSubmitCalls[0]?.[0])).toContain(
      encodeURIComponent("cattery@royalpuffypurrs.com"),
    );
    expect(String(formSubmitCalls[1]?.[0])).toContain(
      encodeURIComponent("test@example.com"),
    );
  });
});
