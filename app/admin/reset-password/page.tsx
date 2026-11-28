import Link from "next/link";

import { ResetPasswordForm } from "@/components/admin/reset-password-form";
import { Container } from "@/components/layout/container";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isResetTokenValid } from "@/lib/password-reset";

export const metadata = {
  title: "Reset password",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export const dynamic = "force-dynamic";

async function tokenIsUsable(token: string) {
  try {
    return await isResetTokenValid(token);
  } catch (error) {
    console.error("Could not check password reset token", error);
    return false;
  }
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const raw = params.token;
  const token = typeof raw === "string" ? raw : "";
  const valid = token ? await tokenIsUsable(token) : false;

  return (
    <Container className="flex min-h-[70vh] items-center justify-center py-16">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="font-display text-2xl">
            {valid ? "Choose a new password" : "Link not valid"}
          </CardTitle>
          <CardDescription>
            {valid
              ? "Pick a password you have not used elsewhere."
              : "This reset link is invalid or has expired. Reset links work once and last 30 minutes."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {valid ? (
            <ResetPasswordForm token={token} />
          ) : (
            <Button asChild className="w-full">
              <Link href="/admin/forgot-password">Request a new link</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </Container>
  );
}
