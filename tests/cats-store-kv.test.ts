import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kvState = new Map<string, string>();

describe("cats store KV persistence", () => {
  beforeEach(() => {
    kvState.clear();
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example-kv.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("CATS_STORE", "");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const command = JSON.parse(String(init?.body ?? "[]")) as unknown[];
        const [op, key, value] = command;

        if (op === "GET") {
          return Response.json({ result: kvState.get(String(key)) ?? null });
        }
        if (op === "SET") {
          kvState.set(String(key), String(value));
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

  it("persists cat deletes through Redis instead of the filesystem", async () => {
    const { deleteCat, getCatsStore } = await import("@/lib/cats-store");

    const before = await getCatsStore();
    expect(before.cats.some((cat) => cat.id === "duchess-mabel")).toBe(true);

    await deleteCat("duchess-mabel");

    const after = await getCatsStore();
    expect(after.cats.some((cat) => cat.id === "duchess-mabel")).toBe(false);
    expect(kvState.has("royal-puffy-purrs:cats-store")).toBe(true);
  });
});
