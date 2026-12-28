import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uuid,
} from "drizzle-orm/pg-core";

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerUserId: text("owner_user_id").notNull().unique(),
  name: text("name").notNull().default("Personal Studio"),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const socialAccounts = pgTable("social_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // "youtube" | "instagram" | "linkedin"
  externalAccountId: text("external_account_id").notNull(),
  displayName: text("display_name").notNull(),
  handle: text("handle").notNull(),
  accountType: text("account_type").notNull(),
  avatarInitials: text("avatar_initials").notNull().default("SB"),
  avatarUrl: text("avatar_url"),
  accessTokenEnc: text("access_token_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  weeklySlots: integer("weekly_slots").notNull().default(4),
  followers: text("followers").notNull().default("Connected"),
  status: text("status").notNull().default("connected"), // "connected" | "expired"
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const mediaAssets = pgTable("media_assets", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  mediaType: text("media_type").notNull(), // "video" | "image" | "pdf"
  aspect: text("aspect").notNull().default("16:9"),
  sizeBytes: integer("size_bytes").notNull().default(0),
  duration: text("duration"),
  slides: integer("slides"),
  tag: text("tag").notNull().default("Upload"),
  accentFrom: text("accent_from").notNull().default("#1e1b4b"),
  accentTo: text("accent_to").notNull().default("#7c3aed"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const posts = pgTable("posts", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  baseCaption: text("base_caption").notNull().default(""),
  dayKey: text("day_key").notNull(), // "FRI" | "SAT" | "SUN" | "MON" | "TUE" | "WED" | "THU"
  timeSlot: text("time_slot").notNull(), // "09:00" | "12:00" | "15:00" | "18:00" | "21:00"
  exactTime: text("exact_time").notNull(),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  vercelScheduleId: text("vercel_schedule_id"),
  source: text("source").notNull().default("social_bird"), // "social_bird" | "external_sync"
  status: text("status").notNull().default("scheduled"), // "draft" | "scheduled" | "processing" | "published" | "failed"
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const postTargets = pgTable("post_targets", {
  id: uuid("id").defaultRandom().primaryKey(),
  postId: uuid("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  socialAccountId: uuid("social_account_id")
    .notNull()
    .references(() => socialAccounts.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // "youtube" | "instagram" | "linkedin"
  format: text("format").notNull(), // "YT Video" | "YT Short" | "IG Carousel" | "IG Reel" | "IG Story" | "LI Post" | "LI PDF"
  caption: text("caption").notNull().default(""),
  mediaAssetId: uuid("media_asset_id").references(() => mediaAssets.id, {
    onDelete: "set null",
  }),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>(),
  status: text("status").notNull().default("scheduled"),
  workflowRunId: text("workflow_run_id"),
  workflowNote: text("workflow_note"),
  externalPostId: text("external_post_id"),
  externalPostUrl: text("external_post_url"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const analyticsSnapshots = pgTable("analytics_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  postTargetId: uuid("post_target_id")
    .notNull()
    .references(() => postTargets.id, { onDelete: "cascade" }),
  views: integer("views").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  comments: integer("comments").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  capturedAt: timestamp("captured_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
