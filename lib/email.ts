type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export function isEmailConfigured() {
  if (process.env.RESEND_API_KEY && process.env.PASSWORD_RESET_FROM_EMAIL) {
    return true;
  }
  return process.env.NODE_ENV !== "production";
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.PASSWORD_RESET_FROM_EMAIL;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Email is not configured (RESEND_API_KEY, PASSWORD_RESET_FROM_EMAIL)",
      );
    }
    console.info(
      `[dev email] To: ${message.to}\nSubject: ${message.subject}\n${message.text}`,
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
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Email provider rejected the message (${response.status})`);
  }
}
