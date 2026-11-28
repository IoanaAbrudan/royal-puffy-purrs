import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PASSWORD_KEY = "royal-puffy-purrs:admin:password-hash";
const COOLDOWN_KEY = "royal-puffy-purrs:admin:reset-cooldown";

type RestConfig = { url: string; token: string };

type Backend =
  | { kind: "rest"; config: RestConfig }
  | { kind: "file"; file: string }
  | { kind: "none" };

function getRestConfig(): RestConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

function getFilePath() {
  return (
    process.env.ADMIN_CREDENTIAL_FILE ??
    path.join(process.cwd(), "data", "admin-credentials.json")
  );
}

function getBackend(): Backend {
  const rest = getRestConfig();
  if (rest) return { kind: "rest", config: rest };

  const fileAllowed =
    process.env.NODE_ENV !== "production" ||
    process.env.ADMIN_CREDENTIAL_STORE === "file";
  if (fileAllowed) return { kind: "file", file: getFilePath() };

  return { kind: "none" };
}

export function isCredentialStoreAvailable() {
  return getBackend().kind !== "none";
}

async function restCommand(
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
    throw new Error(`Credential store request failed (${response.status})`);
  }
  const data = (await response.json()) as { result?: unknown; error?: string };
  if (data.error) throw new Error("Credential store returned an error");
  return data.result;
}

type FileShape = { passwordHash?: string };

async function readFileStore(file: string): Promise<FileShape> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as FileShape;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

export async function getStoredPasswordHash(): Promise<string | null> {
  const backend = getBackend();
  if (backend.kind === "none") return null;

  if (backend.kind === "rest") {
    const result = await restCommand(backend.config, ["GET", PASSWORD_KEY]);
    return typeof result === "string" && result.length > 0 ? result : null;
  }

  const data = await readFileStore(backend.file);
  return data.passwordHash ?? null;
}

export async function setStoredPasswordHash(hash: string): Promise<void> {
  const backend = getBackend();
  if (backend.kind === "none") {
    throw new Error("No credential store is configured");
  }

  if (backend.kind === "rest") {
    await restCommand(backend.config, ["SET", PASSWORD_KEY, hash]);
    return;
  }

  await mkdir(path.dirname(backend.file), { recursive: true });
  await writeFile(
    backend.file,
    JSON.stringify({ passwordHash: hash }, null, 2),
    { encoding: "utf8", mode: 0o600 },
  );
}

const memoryCooldowns = new Map<string, number>();

/**
 * Returns true if the caller may proceed, false if a reset email was already
 * requested within the cooldown window.
 */
export async function tryAcquireResetCooldown(
  seconds: number,
): Promise<boolean> {
  const backend = getBackend();

  if (backend.kind === "rest") {
    const result = await restCommand(backend.config, [
      "SET",
      COOLDOWN_KEY,
      "1",
      "NX",
      "EX",
      seconds,
    ]);
    return result === "OK";
  }

  const now = Date.now();
  const until = memoryCooldowns.get(COOLDOWN_KEY) ?? 0;
  if (until > now) return false;
  memoryCooldowns.set(COOLDOWN_KEY, now + seconds * 1000);
  return true;
}

export function resetMemoryCooldownForTests() {
  memoryCooldowns.clear();
}
