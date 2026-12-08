type RestConfig = { url: string; token: string };

export function getKvRestConfig(): RestConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export function isKvRestConfigured() {
  return getKvRestConfig() !== null;
}

export async function kvRestCommand(
  config: RestConfig,
  command: (string | number)[],
): Promise<unknown> {
  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`KV request failed (${response.status})`);
  }
  const data = (await response.json()) as { result?: unknown; error?: string };
  if (data.error) throw new Error("KV returned an error");
  return data.result;
}
