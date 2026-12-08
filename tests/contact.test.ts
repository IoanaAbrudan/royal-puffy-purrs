import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kvLists = new Map<string, string[]>();

describe("POST /api/contact", () => {
  beforeEach(() => {
    kvLists.clear();
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONTACT_EMAIL", "cattery@royalpuffypurrs.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://royalpuffypurrs.com");
    vi.stubEnv("KV_REST_API_URL", "https://example-kv.upstash.io");
    vi.stubEnv("KV_REST_API_TOKEN", "test-token");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("PASSWORD_RESET_FROM_EMAIL", "");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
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
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("stores the submission and returns success without Resend", async () => {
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
  });
});
