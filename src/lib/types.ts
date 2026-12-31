export type Platform = "youtube" | "instagram" | "linkedin" | "blog";

export type PostFormat =
  | "YT Video"
  | "YT Short"
  | "IG Carousel"
  | "IG Reel"
  | "IG Story"
  | "LI Post"
  | "LI Article"
  | "LI PDF"
  | "Blog Post"
  | "Blog Draft";

export type PostStatus =
  | "scheduled"
  | "processing"
  | "published"
  | "draft"
  | "failed";

export interface SocialAccount {
  id: string;
  platform: Platform;
  name: string;
  handle: string;
  accountType: string;
  connected: boolean;
  autoRefresh?: boolean;
  tokenDaysLeft: number;
  weeklySlots: number;
  followers: string;
  avatarInitials: string;
  avatarUrl?: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: "video" | "image" | "pdf";
  aspect: "16:9" | "9:16" | "4:5" | "PDF";
  duration?: string;
  size: string;
  sizeBytes?: number;
  uploadedAt: string;
  accentFrom: string;
  accentTo: string;
  tag: string;
  slides?: number;
  previewUrl?: string;
}

export interface CalendarDay {
  dateKey: string; // "2026-12-22" (YYYY-MM-DD)
  key: string; // "TUE"
  label: string; // "Tue"
  dateNum: number; // 22
  monthShort: string; // "Dec"
  fullLabel: string; // "Tue · Dec 22"
  isToday: boolean;
}

export interface ScheduledPost {
  id: string;
  dayKey: string;
  timeSlot: string;
  exactTime: string;
  scheduledAt?: string; // ISO 8601 timestamp
  dateKey?: string; // "YYYY-MM-DD" in workspace timezone
  platform: Platform;
  accountId: string;
  format: PostFormat;
  title: string;
  caption: string;
  status: PostStatus;
  mediaId?: string;
  carouselMediaIds?: string[];
  workflowNote?: string;
  source?: "social_bird" | "external_sync";
  externalPostUrl?: string;
  firstComment?: string;
  firstCommentPosted?: boolean;
  articleUrl?: string;
  articleDescription?: string;
  blogSlug?: string;
  blogExcerpt?: string;
  blogTags?: string[];
}

export const TIME_ROWS = ["09:00", "12:00", "15:00", "18:00", "21:00"];

export function getDateKeyInTz(date: Date, timezone = "Asia/Kolkata"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function getStartOfWeek(anchor: Date): Date {
  const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  // Start week on Monday (0=Sun -> -6, 1=Mon -> 0, 2=Tue -> -1, ...)
  const diff = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export function buildWeekDays(
  weekStart: Date,
  timezone = "Asia/Kolkata"
): CalendarDay[] {
  const todayKey = getDateKeyInTz(new Date(), timezone);
  const days: CalendarDay[] = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(
      weekStart.getFullYear(),
      weekStart.getMonth(),
      weekStart.getDate() + i
    );
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dayNum = d.getDate();
    const dateKey = `${y}-${m}-${String(dayNum).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    const monthShort = d.toLocaleDateString("en-US", { month: "short" });

    days.push({
      dateKey,
      key: label.toUpperCase(),
      label,
      dateNum: dayNum,
      monthShort,
      fullLabel: `${label} · ${monthShort} ${dayNum}`,
      isToday: dateKey === todayKey,
    });
  }

  return days;
}

export interface MonthCell extends CalendarDay {
  inCurrentMonth: boolean;
}

export function buildMonthCells(
  monthAnchor: Date,
  timezone = "Asia/Kolkata"
): MonthCell[] {
  const todayKey = getDateKeyInTz(new Date(), timezone);
  const year = monthAnchor.getFullYear();
  const month = monthAnchor.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
  const gridStart = new Date(year, month, 1 - startOffset);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: MonthCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dayNum = d.getDate();
    const dateKey = `${y}-${m}-${String(dayNum).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    const monthShort = d.toLocaleDateString("en-US", { month: "short" });

    cells.push({
      dateKey,
      key: label.toUpperCase(),
      label,
      dateNum: dayNum,
      monthShort,
      fullLabel: `${label} · ${monthShort} ${dayNum}`,
      isToday: dateKey === todayKey,
      inCurrentMonth: d.getMonth() === month,
    });
  }

  return cells;
}

export function formatShortDate(
  iso?: string,
  timezone = "Asia/Kolkata"
): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}
