import { NextResponse } from "next/server";
import { z } from "zod";

import { validateNewPassword } from "@/lib/admin-password";
import {
  completePasswordReset,
  getResetAvailability,
} from "@/lib/password-reset";

const resetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(1),
});

const INVALID_LINK =
  "This reset link is invalid or has expired. Request a new one.";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
  }

  const policyError = validateNewPassword(parsed.data.password);
  if (policyError) {
    return NextResponse.json({ error: policyError }, { status: 400 });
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
    const done = await completePasswordReset(
      parsed.data.token,
      parsed.data.password,
    );
    if (!done) {
      return NextResponse.json({ error: INVALID_LINK }, { status: 400 });
    }
  } catch (error) {
    console.error("Password reset could not be saved", error);
    return NextResponse.json(
      { error: "Could not save the new password. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}
