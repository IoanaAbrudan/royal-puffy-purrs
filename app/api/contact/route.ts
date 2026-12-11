import { NextResponse } from "next/server";
import { z } from "zod";

import { saveContactSubmission } from "@/lib/contact-store";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { siteConfig } from "@/content/site";

const contactPayloadSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  inquiryType: z.enum(["hotel", "sale", "general"]),
  message: z.string().min(10),
});

const inquiryLabels = {
  hotel: "Cat hotel booking",
  sale: "Cats for sale",
  general: "General enquiry",
} as const;

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getContactRecipients() {
  const raw = process.env.CONTACT_EMAIL ?? siteConfig.contact.email;
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

async function sendViaFormSubmit(input: {
  contactEmail: string;
  siteUrl: string;
  name: string;
  email: string;
  phone: string;
  inquiryLabel: string;
  message: string;
  subject: string;
}) {
  const response = await fetch(
    `https://formsubmit.co/ajax/${encodeURIComponent(input.contactEmail)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        name: input.name,
        email: input.email,
        phone: input.phone,
        inquiryType: input.inquiryLabel,
        message: input.message,
        _subject: input.subject,
        _captcha: "false",
        _template: "table",
        _url: `${input.siteUrl}/contact`,
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`FormSubmit rejected the message (${response.status})`);
  }

  const result = (await response.json().catch(() => null)) as {
    success?: string | boolean;
    message?: string;
  } | null;

  if (result && (result.success === "false" || result.success === false)) {
    throw new Error(result.message ?? "FormSubmit rejected the message");
  }
}

async function trySendNotification(input: {
  recipients: string[];
  name: string;
  email: string;
  phone: string;
  inquiryLabel: string;
  message: string;
  subject: string;
}) {
  const text = [
    `Inquiry type: ${input.inquiryLabel}`,
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    `Phone: ${input.phone}`,
    "",
    input.message,
  ].join("\n");

  const html = `
    <h2>${escapeHtml(input.inquiryLabel)}</h2>
    <p><strong>Name:</strong> ${escapeHtml(input.name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(input.email)}</p>
    <p><strong>Phone:</strong> ${escapeHtml(input.phone)}</p>
    <p>${escapeHtml(input.message).replaceAll("\n", "<br />")}</p>
  `;

  if (process.env.RESEND_API_KEY && isEmailConfigured()) {
    await sendEmail({
      to: input.recipients,
      subject: input.subject,
      text,
      html,
      replyTo: input.email,
    });
    return;
  }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://royalpuffypurrs.com";
  const errors: string[] = [];

  for (const contactEmail of input.recipients) {
    try {
      await sendViaFormSubmit({
        contactEmail,
        siteUrl,
        name: input.name,
        email: input.email,
        phone: input.phone,
        inquiryLabel: input.inquiryLabel,
        message: input.message,
        subject: input.subject,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "FormSubmit send failed";
      errors.push(`${contactEmail}: ${message}`);
    }
  }

  if (errors.length === input.recipients.length) {
    throw new Error(errors.join("; "));
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = contactPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please check the form fields and try again." },
      { status: 400 },
    );
  }

  const recipients = getContactRecipients();
  const { name, email, phone, inquiryType, message } = parsed.data;
  const inquiryLabel = inquiryLabels[inquiryType];
  const subject = `Royal Puffy Purrs — ${inquiryLabel} from ${name}`;
  const phoneValue = phone?.trim() ? phone.trim() : "Not provided";

  try {
    await saveContactSubmission({
      name,
      email,
      phone: phoneValue,
      inquiryType,
      inquiryLabel,
      message,
    });
  } catch (error) {
    console.error("POST /api/contact store failed", error);
    return NextResponse.json(
      { error: "Could not send your message. Please try again later." },
      { status: 502 },
    );
  }

  try {
    await trySendNotification({
      recipients,
      name,
      email,
      phone: phoneValue,
      inquiryLabel,
      message,
      subject,
    });
  } catch (error) {
    // Submission is already stored; email is best-effort.
    console.error("POST /api/contact email failed", error);
  }

  return NextResponse.json({ success: true });
}
