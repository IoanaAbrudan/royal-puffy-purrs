type EmailMessage = {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
};

function getFromAddress() {
  return (
    process.env.EMAIL_FROM ||
    // Common typo seen in Vercel env setup
    process.env.EMAIL_FORM ||
    process.env.PASSWORD_RESET_FROM_EMAIL ||
    null
  );
}

export function isEmailConfigured() {
  if (process.env.RESEND_API_KEY && getFromAddress()) {
    return true;
  }
  return process.env.NODE_ENV !== "production";
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = getFromAddress();
  const recipients = (Array.isArray(message.to) ? message.to : [message.to])
    .map((value) => value.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    throw new Error("No email recipients configured");
  }

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Email is not configured (RESEND_API_KEY, EMAIL_FROM / PASSWORD_RESET_FROM_EMAIL)",
      );
    }
    console.info(
      `[dev email] To: ${recipients.join(", ")}\nSubject: ${message.subject}\n${message.text}`,
    );
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: recipients,
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
    }),
  });

  if (!response.ok) {
    throw new Error(`Email provider rejected the message (${response.status})`);
  }
}
