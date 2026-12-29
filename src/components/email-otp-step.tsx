"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  MailCheck,
  ArrowLeft,
  ArrowRight,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getAuthClient } from "@/lib/auth/client";

interface EmailOtpStepProps {
  email: string;
  onBack: () => void;
}

export function EmailOtpStep({ email, onBack }: EmailOtpStepProps) {
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const code = digits.join("");

  function handleChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const next = ["", "", "", "", "", ""];
      for (let i = 0; i < 6 && i < cleaned.length; i++) {
        next[i] = cleaned[i];
      }
      setDigits(next);
      const focusIdx = Math.min(cleaned.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (code.length < 6 || verifying) return;
    setError(null);
    setNotice(null);
    setVerifying(true);
    try {
      const client = await getAuthClient();
      const { error: verifyError } = await client.emailOtp.verifyEmail({
        email,
        otp: code,
      });
      if (verifyError) {
        setError(
          verifyError.message || "Invalid or expired code. Try again."
        );
        setVerifying(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not verify email code."
      );
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (resending || cooldown > 0) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const client = await getAuthClient();
      const { error: resendError } = await client.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (resendError) {
        setError(resendError.message || "Could not resend verification code.");
      } else {
        setNotice("Sent a fresh 6-digit code to your inbox.");
        setCooldown(30);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not resend verification code."
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <form onSubmit={handleVerify} className="flex flex-col gap-5">
      <div className="flex items-start gap-3 rounded-xl border border-accent/35 bg-accent-soft/60 p-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
          <MailCheck className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 text-xs leading-relaxed text-ink-secondary">
          We sent a 6-digit verification code to{" "}
          <span className="font-semibold text-ink">{email}</span>. Enter it
          below to activate your studio.
        </div>
      </div>

      <div>
        <label className="mb-2 block text-xs font-medium text-ink-secondary">
          Verification code
        </label>
        <div
          className="grid grid-cols-6 gap-2"
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
            if (pasted.length > 0) {
              e.preventDefault();
              handleChange(0, pasted.slice(0, 6));
            }
          }}
        >
          {digits.map((digit, idx) => (
            <input
              key={idx}
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete={idx === 0 ? "one-time-code" : "off"}
              maxLength={6}
              value={digit}
              onChange={(e) => handleChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              aria-label={`Verification digit ${idx + 1}`}
              className="h-12 w-full rounded-xl border border-border bg-canvas text-center font-mono text-lg font-bold text-ink transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          ))}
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

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-status-live/35 bg-status-live-soft px-3.5 py-2.5 text-xs font-medium text-status-live"
        >
          {notice}
        </div>
      )}

      <button
        type="submit"
        disabled={code.length < 6 || verifying}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.35)] transition-colors hover:bg-accent-hover disabled:opacity-55"
      >
        {verifying ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying...
          </>
        ) : (
          <>
            Verify &amp; open studio
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Change email
        </button>

        <button
          type="button"
          disabled={resending || cooldown > 0}
          onClick={handleResend}
          className="inline-flex items-center gap-1.5 font-semibold text-accent-hover hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 ${resending ? "animate-spin" : ""}`}
          />
          {resending
            ? "Sending..."
            : cooldown > 0
              ? `Resend in ${cooldown}s`
              : "Resend code"}
        </button>
      </div>
    </form>
  );
}
