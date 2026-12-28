import { eq } from "drizzle-orm";
import { db, posts, postTargets, socialAccounts } from "@/db";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";
import {
  executePlatformUpload,
  finalizeInstagramPublish,
  finalizePublish,
  getDecryptedAccessToken,
  pollInstagramContainer,
  prepareTarget,
  recordPublishFailure,
} from "@/lib/publish-runner";
import {
  getYouTubeVideoPrivacyStatus,
  postYouTubeFirstComment,
} from "@/lib/publishers/youtube";

export interface PublishWorkflowParams {
  targetId: string;
  scheduledAt?: string;
  mode?: "publish" | "youtube_comment";
}

interface WorkflowStepLike {
  do<T>(
    name: string,
    options: { retries?: { limit: number; delay: string; backoff?: string } },
    fn: () => Promise<T>
  ): Promise<T>;
  sleep(name: string, duration: string): Promise<void>;
  sleepUntil(name: string, timestamp: Date | number): Promise<void>;
}

/**
 * Checks whether this sleeping workflow still matches the post's current DB schedule.
 * Prevents stale workflows from firing if the user dragged/rescheduled or deleted the post.
 */
async function loadCurrentTargetState(targetId: string) {
  const rows = await db
    .select({
      targetId: postTargets.id,
      postId: posts.id,
      platform: postTargets.platform,
      format: postTargets.format,
      status: postTargets.status,
      externalPostId: postTargets.externalPostId,
      payloadJson: postTargets.payloadJson,
      scheduledAt: posts.scheduledAt,
      accountId: socialAccounts.id,
      tokenExpiresAt: socialAccounts.tokenExpiresAt,
    })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(
      socialAccounts,
      eq(postTargets.socialAccountId, socialAccounts.id)
    )
    .where(eq(postTargets.id, targetId))
    .limit(1);

  return rows[0] ?? null;
}

function scheduleStillMatches(
  expectedIso: string | undefined,
  actualDate: Date | null
): boolean {
  if (!expectedIso) return true;
  if (!actualDate) return false;
  return (
    Math.abs(new Date(expectedIso).getTime() - actualDate.getTime()) < 60 * 1000
  );
}

/**
 * Durable Cloudflare Workflow for exact-time publishing and auto first-comments.
 * Sleeps at $0 with zero DB queries until scheduledAt arrives.
 */
export async function runPublishWorkflowSteps(
  params: PublishWorkflowParams,
  step: WorkflowStepLike
) {
  const { targetId, scheduledAt, mode = "publish" } = params;

  try {
    if (scheduledAt) {
      const targetTime = new Date(scheduledAt);
      if (targetTime.getTime() > Date.now()) {
        await step.sleepUntil("wait-for-scheduled-slot", targetTime);
      }
    }

    // Mode 1: YouTube video was already uploaded as private+publishAt; wait for it to flip public & post first comment
    if (mode === "youtube_comment") {
      const state = await step.do(
        "verify-youtube-target",
        { retries: { limit: 2, delay: "5 seconds" } },
        async () => {
          const row = await loadCurrentTargetState(targetId);
          if (!row || !row.externalPostId) return null;
          if (!scheduleStillMatches(scheduledAt, row.scheduledAt)) return null;
          return {
            postId: row.postId,
            format: row.format,
            status: row.status,
            externalPostId: row.externalPostId,
            accountId: row.accountId,
            payloadJson: (row.payloadJson ?? {}) as Record<string, unknown>,
            tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
          };
        }
      );

      if (!state) {
        return { targetId, status: "skipped-stale-or-deleted" };
      }

      const firstComment =
        typeof state.payloadJson.firstComment === "string"
          ? state.payloadJson.firstComment.trim()
          : "";
      const needsComment =
        Boolean(firstComment) && !state.payloadJson.firstCommentPostedAt;
      const needsStatusFlip = state.status === "scheduled";

      if (!needsComment && !needsStatusFlip) {
        return { targetId, status: "already-complete" };
      }

      // YouTube Studio sometimes takes 1–3 min after publishAt to flip private -> public
      let isLive = false;
      for (let attempt = 1; attempt <= 6; attempt++) {
        const privacy = await step.do(
          `check-youtube-live-${attempt}`,
          { retries: { limit: 2, delay: "5 seconds" } },
          async () => {
            if (
              state.tokenExpiresAt &&
              new Date(state.tokenExpiresAt).getTime() <
                Date.now() + 5 * 60 * 1000
            ) {
              await refreshSocialAccountToken(state.accountId);
            }
            const token = await getDecryptedAccessToken(state.accountId);
            return getYouTubeVideoPrivacyStatus(token, state.externalPostId);
          }
        );

        if (privacy === "public" || privacy === "unlisted") {
          isLive = true;
          break;
        }
        if (attempt < 6) {
          await step.sleep(`wait-youtube-flip-${attempt}`, "2 minutes");
        }
      }

      if (!isLive) {
        return { targetId, status: "still-private-after-checks" };
      }

      await step.do(
        "finalize-youtube-live-and-comment",
        { retries: { limit: 2, delay: "5 seconds" } },
        async () => {
          const now = new Date();
          const isShort = state.format === "YT Short";
          const liveUrl = isShort
            ? `https://youtube.com/shorts/${state.externalPostId}`
            : `https://youtube.com/watch?v=${state.externalPostId}`;

          let nextPayload = { ...state.payloadJson };
          let workflowNote = "Published to YOUTUBE";

          if (needsComment) {
            try {
              const token = await getDecryptedAccessToken(state.accountId);
              const { commentId } = await postYouTubeFirstComment({
                accessToken: token,
                videoId: state.externalPostId,
                text: firstComment,
              });
              nextPayload = {
                ...nextPayload,
                firstCommentId: commentId,
                firstCommentPostedAt: now.toISOString(),
                firstCommentError: null,
              };
              workflowNote = "Published · First comment posted";
            } catch (commentErr) {
              const msg =
                commentErr instanceof Error
                  ? commentErr.message
                  : "Comment post failed";
              nextPayload = {
                ...nextPayload,
                firstCommentError: msg.slice(0, 200),
              };
              workflowNote = `Published · Comment error: ${msg.slice(0, 90)}`;
            }
          }

          await db
            .update(postTargets)
            .set({
              status: "published",
              externalPostUrl: liveUrl,
              publishedAt: now,
              payloadJson: nextPayload,
              workflowNote,
            })
            .where(eq(postTargets.id, targetId));

          await db
            .update(posts)
            .set({ status: "published", updatedAt: now })
            .where(eq(posts.id, state.postId));
        }
      );

      return { targetId, status: "youtube-live-processed" };
    }

    // Mode 2: Standard scheduled or immediate publish (LinkedIn, Instagram, or Publish Now YouTube)
    if (scheduledAt) {
      const stillValid = await step.do(
        "verify-scheduled-target",
        { retries: { limit: 2, delay: "5 seconds" } },
        async () => {
          const row = await loadCurrentTargetState(targetId);
          if (!row) return false;
          if (row.status !== "scheduled" || row.externalPostId) return false;
          return scheduleStillMatches(scheduledAt, row.scheduledAt);
        }
      );
      if (!stillValid) {
        return { targetId, status: "skipped-stale-or-published" };
      }
    }

    const prepared = await step.do(
      "prepare-target",
      { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" } },
      () => prepareTarget(targetId)
    );

    let result = await step.do(
      "upload-and-publish",
      { retries: { limit: 3, delay: "10 seconds", backoff: "exponential" } },
      () => executePlatformUpload(prepared)
    );

    if (result.needsIgPolling && result.igContainerId) {
      const containerId = result.igContainerId;
      for (let attempt = 1; attempt <= 8; attempt++) {
        await step.sleep(`wait-ig-container-${attempt}`, "15 seconds");
        const status = await step.do(
          `poll-ig-container-${attempt}`,
          { retries: { limit: 2, delay: "5 seconds" } },
          () => pollInstagramContainer(prepared.accountId, containerId)
        );
        if (status === "FINISHED") {
          result = await step.do(
            "finalize-ig-publish",
            { retries: { limit: 3, delay: "5 seconds" } },
            () =>
              finalizeInstagramPublish(
                prepared.accountId,
                prepared.externalAccountId,
                containerId
              )
          );
          break;
        }
        if (status === "ERROR" || status === "EXPIRED") {
          throw new Error(`Instagram container failed: ${status}`);
        }
      }
    }

    if (!result.externalPostId || !result.externalPostUrl) {
      throw new Error("Publishing did not produce an external post URL.");
    }

    const isFutureYouTube =
      prepared.platform === "youtube" &&
      Boolean(prepared.scheduledAt) &&
      prepared.scheduledAt!.getTime() > Date.now() + 60 * 1000;

    await step.do(
      "finalize-publish",
      { retries: { limit: 3, delay: "5 seconds" } },
      () =>
        finalizePublish(
          prepared.targetId,
          prepared.postId,
          prepared.platform,
          result.externalPostId!,
          result.externalPostUrl!,
          isFutureYouTube
        )
    );

    return {
      targetId,
      status: isFutureYouTube ? "scheduled" : "published",
      externalPostUrl: result.externalPostUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown publish error";
    await step.do(
      "record-failure",
      { retries: { limit: 2, delay: "3 seconds" } },
      () => recordPublishFailure(targetId, message)
    );
    throw err;
  }
}
