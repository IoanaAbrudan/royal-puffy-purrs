import { NextResponse } from "next/server";
import { z } from "zod";

import { isEmailConfigured, sendEmail } from "@/lib/email";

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
        // FormSubmit rejects server-side posts without a browser Referer unless
        // `_url` is provided as a substitute.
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

  const contactEmail =
    process.env.CONTACT_EMAIL ?? "cattery@royalpuffypurrs.com";
  const { name, email, phone, inquiryType, message } = parsed.data;
  const inquiryLabel = inquiryLabels[inquiryType];
  const subject = `Royal Puffy Purrs — ${inquiryLabel} from ${name}`;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://royalpuffypurrs.com";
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
    if (process.env.RESEND_API_KEY && isEmailConfigured()) {
      await sendEmail({
        to: contactEmail,
        subject,
        text,
        html,
        replyTo: email,
      });
      return NextResponse.json({ success: true });
    }

    await sendViaFormSubmit({
      contactEmail,
      siteUrl,
      name,
      email,
      phone: phoneValue,
      inquiryLabel,
      message,
      subject,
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
