import { getKvRestConfig, kvRestCommand } from "@/lib/kv-rest";

const CONTACT_KV_KEY = "royal-puffy-purrs:contact-submissions";
const MAX_STORED = 100;

export type ContactSubmission = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  phone: string;
  inquiryType: "hotel" | "sale" | "general";
  inquiryLabel: string;
  message: string;
};

export async function saveContactSubmission(
  submission: Omit<ContactSubmission, "id" | "createdAt">,
): Promise<ContactSubmission> {
  const config = getKvRestConfig();
  if (!config) {
    throw new Error("Contact store is not configured");
  }

  const entry: ContactSubmission = {
    ...submission,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  await kvRestCommand(config, [
    "LPUSH",
    CONTACT_KV_KEY,
    JSON.stringify(entry),
  ]);
  await kvRestCommand(config, ["LTRIM", CONTACT_KV_KEY, 0, MAX_STORED - 1]);

  return entry;
}
