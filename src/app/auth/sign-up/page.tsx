"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { getAuthClient } from "@/lib/auth/client";
import { AuthShell } from "@/components/auth-shell";
import { EmailOtpStep } from "@/components/email-otp-step";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const client = await getAuthClient();
      const { data, error: authError } = await client.signUp.email({
        name,
        email,
        password,
      });
      if (authError) {
        setError(authError.message || "Could not create account.");
        setLoading(false);
        return;
      }

      // If Neon Auth requires email verification, show the 6-digit OTP step
      const userObj = (data as { user?: { emailVerified?: boolean } } | null)
        ?.user;
      if (userObj && userObj.emailVerified === false) {
        setNeedsVerification(true);
        setLoading(false);
        return;
      }

      // Even if userObj wasn't returned, check if a live session exists
      const sessionRes = await client.getSession();
      if (!sessionRes.data?.user) {
        setNeedsVerification(true);
        setLoading(false);
        return;
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create account."
      );
      setLoading(false);
    }
  }

  return (
    <AuthShell
      mode="sign-up"
      title={needsVerification ? "Verify your email" : "Create your studio"}
      subtitle={
        needsVerification
          ? "Enter the 6-digit code sent to your inbox to finish setting up."
          : "Connect YouTube, Instagram, and LinkedIn in under two minutes."
      }
    >
      {needsVerification ? (
        <EmailOtpStep
          email={email}
          onBack={() => {
            setNeedsVerification(false);
            setError(null);
          }}
        />
      ) : (
        <>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label
            htmlFor="name"
            className="mb-1.5 block text-xs font-medium text-ink-secondary"
          >
            Full name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aakash Anand"
              className="w-full rounded-xl border border-border bg-canvas py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-xs font-medium text-ink-secondary"
          >
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com"
              className="w-full rounded-xl border border-border bg-canvas py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-xs font-medium text-ink-secondary"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full rounded-xl border border-border bg-canvas py-2.5 pr-10 pl-10 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-yt/35 bg-yt-soft px-3.5 py-2.5 text-xs font-medium text-yt"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.35)] transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Creating studio...
            </>
          ) : (
            <>
              Create account
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-ink-muted">
        Already have an account?{" "}
        <Link
          href="/auth/sign-in"
          className="font-semibold text-accent-hover hover:underline"
        >
          Sign in
        </Link>
      </p>
        </>
      )}
    </AuthShell>
  );
}
