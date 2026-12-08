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

async function trySendNotification(input: {
  contactEmail: string;
  name: string;
  email: string;
  phone: string;
  inquiryLabel: string;
  message: string;
  subject: string;
}) {
  if (!process.env.RESEND_API_KEY || !isEmailConfigured()) {
    return;
  }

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

  await sendEmail({
    to: input.contactEmail,
    subject: input.subject,
    text,
    html,
    replyTo: input.email,
  });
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

  const contactEmail = process.env.CONTACT_EMAIL ?? siteConfig.contact.email;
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
      contactEmail,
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
