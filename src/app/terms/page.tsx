import Link from "next/link";

export const metadata = {
  title: "Terms of Service — Social Bird",
};

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-canvas px-6 py-14 text-ink">
      <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-surface p-8">
        <div className="mb-6 flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Social Bird"
              className="h-9 w-9 rounded-lg border border-border"
            />
            <div>
              <h1 className="font-display text-xl font-bold text-ink">
                Terms of Service
              </h1>
              <p className="font-mono text-xs text-ink-muted">
                Last updated: December 27, 2026
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="text-xs font-semibold text-accent-hover hover:underline"
          >
            Back to Studio
          </Link>
        </div>

        <div className="space-y-5 text-sm leading-relaxed text-ink-secondary">
          <section>
            <h2 className="font-display text-base font-semibold text-ink">
              1. Acceptance of Terms
            </h2>
            <p className="mt-1.5">
              By using Social Bird, you agree to these Terms of Service and
              confirm that you have the right to publish all text, images,
              videos, and documents you schedule through the platform.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-semibold text-ink">
              2. Third-Party Platform Terms
            </h2>
            <p className="mt-1.5">
              Social Bird integrates with YouTube, Instagram, and LinkedIn via
              their official APIs. When connecting YouTube, you also agree to be
              bound by the{" "}
              <a
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noreferrer"
                className="text-accent-hover underline"
              >
                YouTube Terms of Service
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-semibold text-ink">
              3. Service Availability
            </h2>
            <p className="mt-1.5">
              Social Bird is provided &ldquo;as is&rdquo; without warranties of
              any kind. Scheduled deliveries depend on third-party platform API
              availability and rate limits.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
