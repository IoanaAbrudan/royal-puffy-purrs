"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/admin/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email }),
      });

      let data: { error?: string; message?: string } = {};
      try {
        data = (await response.json()) as typeof data;
      } catch {
        data = {};
      }

      if (!response.ok) {
        setError(
          data.error ??
            `Could not send the reset email (server error ${response.status}).`,
        );
        return;
      }
      setMessage(
        data.message ?? "If that address matches, a link is on its way.",
      );
    } catch {
      setError(
        "Could not reach the server. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="forgot-email">Email</Label>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      {error && (
        <p
          role="alert"
          className="bg-destructive/10 text-destructive rounded-xl px-3 py-2 text-sm"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="bg-secondary text-foreground rounded-xl px-3 py-2 text-sm"
        >
          {message}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Sending…" : "Email me a reset link"}
      </Button>
      <p className="text-muted-foreground text-center text-sm">
        <Link href="/admin/login" className="hover:text-primary underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
