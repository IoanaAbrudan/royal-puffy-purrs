import { NextResponse } from "next/server";
import { z } from "zod";

import {
  getResetAvailability,
  requestPasswordReset,
} from "@/lib/password-reset";

const forgotSchema = z.object({
  email: z.string().email(),
});

const GENERIC_MESSAGE =
  "If that email address belongs to the seller account, a reset link is on its way. It expires in 30 minutes.";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const availability = getResetAvailability();
  if (!availability.available) {
    console.error(
      `Password reset unavailable: missing server configuration for ${availability.missing.join(", ")}`,
    );
    return NextResponse.json(
      {
        error:
          "Password reset is not available right now. Please contact the site administrator.",
      },
      { status: 503 },
    );
  }

  try {
    await requestPasswordReset(parsed.data.email);
  } catch (error) {
    console.error("Password reset email could not be sent", error);
  }

  return NextResponse.json({ message: GENERIC_MESSAGE });
}
