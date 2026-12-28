import Link from "next/link";

export const metadata = {
  title: "Privacy Policy — Social Bird",
};

export default function PrivacyPolicyPage() {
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
                Privacy Policy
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
              1. Data We Collect
            </h2>
            <p className="mt-1.5">
              Social Bird collects your account email, name, and the OAuth
              access/refresh tokens you explicitly grant when connecting
              YouTube, Instagram, or LinkedIn accounts, as well as the drafts
              and media files you upload for scheduling.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-semibold text-ink">
              2. How We Use Google &amp; Platform API Data
            </h2>
            <p className="mt-1.5">
              OAuth tokens are encrypted at rest using AES-256-GCM and used
              solely to upload, schedule, publish, and sync your own social
              media posts at your direction. Social Bird’s use of information
              received from Google APIs adheres to the{" "}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noreferrer"
                className="text-accent-hover underline"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements. We never sell your data
              or use Google Workspace/YouTube user data to train generalized AI
              models.
            </p>
          </section>

          <section>
            <h2 className="font-display text-base font-semibold text-ink">
              3. Revoking Access &amp; Data Deletion
            </h2>
            <p className="mt-1.5">
              You can revoke Social Bird’s access to your Google, Meta, or
              LinkedIn accounts at any time from your provider’s security
              settings (such as{" "}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
                className="text-accent-hover underline"
              >
                Google Account Permissions
              </a>
              ) or request full deletion of your workspace data.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
