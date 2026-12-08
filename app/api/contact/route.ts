import { NextResponse } from "next/server";
import { z } from "zod";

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

  if (!process.env.RESEND_API_KEY || !isEmailConfigured()) {
    return NextResponse.json(
      {
        error:
          "Server email is not configured. The contact page sends via FormSubmit in the browser.",
      },
      { status: 503 },
    );
  }

  const contactEmail =
    process.env.CONTACT_EMAIL ?? siteConfig.contact.email;
  const { name, email, phone, inquiryType, message } = parsed.data;
  const inquiryLabel = inquiryLabels[inquiryType];
  const subject = `Royal Puffy Purrs — ${inquiryLabel} from ${name}`;
  const phoneValue = phone?.trim() ? phone.trim() : "Not provided";

  const text = [
    `Inquiry type: ${inquiryLabel}`,
    `Name: ${name}`,
    `Email: ${email}`,
    `Phone: ${phoneValue}`,
    "",
    message,
  ].join("\n");

  const html = `
    <h2>${escapeHtml(inquiryLabel)}</h2>
    <p><strong>Name:</strong> ${escapeHtml(name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
    <p><strong>Phone:</strong> ${escapeHtml(phoneValue)}</p>
    <p>${escapeHtml(message).replaceAll("\n", "<br />")}</p>
  `;

  try {
    await sendEmail({
      to: contactEmail,
      subject,
      text,
      html,
      replyTo: email,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/contact failed", error);
    return NextResponse.json(
      { error: "Could not send your message. Please try again later." },
      { status: 502 },
    );
  }
}
