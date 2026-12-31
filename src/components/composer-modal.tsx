"use client";

import { useRef, useState } from "react";
import {
  X,
  Sparkles,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  FileText,
  Play,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  ThumbsUp,
  Repeat2,
  Paperclip,
  Wand2,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Minus,
  Maximize2,
  UploadCloud,
} from "lucide-react";
import {
  getDateKeyInTz,
  type MediaAsset,
  type Platform,
  type PostFormat,
  type ScheduledPost,
  type SocialAccount,
} from "@/lib/types";
import { ChannelAvatar, PLATFORM_META, PlatformIcon } from "./platform-badge";
import { ArticleRichEditor, htmlToPlainText } from "./article-rich-editor";
import { ScheduleDatePicker } from "./schedule-date-picker";
import { slugifyTitle } from "@/lib/blog-presets";

interface ComposerModalProps {
  open: boolean;
  accounts: SocialAccount[];
  mediaAssets: MediaAsset[];
  scheduledPosts: ScheduledPost[];
  initialDateKey?: string;
  initialTimeSlot?: string;
  initialMediaId?: string;
  editingPost?: ScheduledPost | null;
  onClose: () => void;
  onDeletePost?: (postTargetId: string) => Promise<void> | void;
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify?: (message: string) => void;
  onSavePost: (data: {
    editingPostId?: string;
    dateKey: string;
    timeSlot: string;
    accountIds: string[];
    platforms: Platform[];
    formatByPlatform: Record<Platform, PostFormat>;
    title: string;
    captionByPlatform: Record<Platform, string>;
    mediaByPlatform: Record<Platform, string>;
    carouselMediaIds?: string[];
    firstCommentByPlatform: Record<Platform, string>;
    articleUrl?: string;
    articleDescription?: string;
    blogSlug?: string;
    blogExcerpt?: string;
    blogTags?: string[];
    mode: "schedule" | "now" | "draft";
  }) => Promise<void> | void;
}

const FORMAT_OPTIONS: Record<Platform, PostFormat[]> = {
  youtube: ["YT Video", "YT Short"],
  instagram: ["IG Carousel", "IG Reel", "IG Story"],
  linkedin: ["LI Post", "LI Article", "LI PDF"],
  blog: ["Blog Post", "Blog Draft"],
};

const CHAR_LIMITS: Record<Platform, number> = {
  youtube: 5000,
  instagram: 2200,
  linkedin: 3000,
  blog: 50000,
};

export function ComposerModal({
  open,
  accounts,
  mediaAssets,
  scheduledPosts,
  initialDateKey,
  initialTimeSlot = "15:00",
  initialMediaId,
  editingPost,
  onClose,
  onDeletePost,
  onMediaUploaded,
  onNotify,
  onSavePost,
}: ComposerModalProps) {
  const [dateKey, setDateKey] = useState(
    editingPost?.dateKey ?? initialDateKey ?? getDateKeyInTz(new Date())
  );
  const [timeSlot, setTimeSlot] = useState(
    editingPost?.exactTime && /^\d{2}:\d{2}$/.test(editingPost.exactTime)
      ? editingPost.exactTime
      : initialTimeSlot
  );
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() => {
    if (editingPost) return [editingPost.accountId];
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem("social_bird_selected_accounts");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const validIds = parsed.filter(
              (id): id is string =>
                typeof id === "string" && accounts.some((a) => a.id === id)
            );
            if (validIds.length > 0) return validIds;
          }
        }
      } catch {
        // ignore invalid localStorage JSON
      }
    }
    return accounts.map((a) => a.id);
  });
  const [focusedAccountId, setFocusedAccountId] = useState<string | null>(
    editingPost?.accountId ?? null
  );
  const selectedPlatforms = Array.from(
    new Set(
      accounts
        .filter((a) => selectedAccountIds.includes(a.id))
        .map((a) => a.platform)
    )
  );
  const [activeTab, setActiveTab] = useState<Platform>(
    editingPost?.platform ?? selectedPlatforms[0] ?? "youtube"
  );
  const [formatByPlatform, setFormatByPlatform] = useState<
    Record<Platform, PostFormat>
  >({
    youtube:
      editingPost?.platform === "youtube" ? editingPost.format : "YT Video",
    instagram:
      editingPost?.platform === "instagram"
        ? editingPost.format
        : "IG Carousel",
    linkedin:
      editingPost?.platform === "linkedin" ? editingPost.format : "LI PDF",
    blog: editingPost?.platform === "blog" ? editingPost.format : "Blog Post",
  });
  const [title, setTitle] = useState(editingPost?.title ?? "");
  const [captions, setCaptions] = useState<Record<Platform, string>>({
    youtube: editingPost?.platform === "youtube" ? editingPost.caption : "",
    instagram: editingPost?.platform === "instagram" ? editingPost.caption : "",
    linkedin: editingPost?.platform === "linkedin" ? editingPost.caption : "",
    blog: editingPost?.platform === "blog" ? editingPost.caption : "",
  });
  const [firstComments, setFirstComments] = useState<Record<Platform, string>>({
    youtube:
      editingPost?.platform === "youtube" ? (editingPost.firstComment ?? "") : "",
    instagram:
      editingPost?.platform === "instagram"
        ? (editingPost.firstComment ?? "")
        : "",
    linkedin:
      editingPost?.platform === "linkedin"
        ? (editingPost.firstComment ?? "")
        : "",
    blog: "",
  });
  const [articleUrl, setArticleUrl] = useState(
    editingPost?.platform === "linkedin" ? (editingPost.articleUrl ?? "") : ""
  );
  const [articleDescription, setArticleDescription] = useState(
    editingPost?.platform === "linkedin"
      ? (editingPost.articleDescription ?? "")
      : ""
  );
  const [blogSlug, setBlogSlug] = useState(
    editingPost?.platform === "blog" ? (editingPost.blogSlug ?? "") : ""
  );
  const [blogExcerpt, setBlogExcerpt] = useState(
    editingPost?.platform === "blog" ? (editingPost.blogExcerpt ?? "") : ""
  );
  const [blogTagsInput, setBlogTagsInput] = useState(
    editingPost?.platform === "blog" && editingPost.blogTags?.length
      ? editingPost.blogTags.join(", ")
      : ""
  );
  const [mediaByPlatform, setMediaByPlatform] = useState<
    Record<Platform, string>
  >({
    youtube:
      editingPost?.platform === "youtube"
        ? (editingPost.mediaId ?? "")
        : (initialMediaId ?? ""),
    instagram:
      editingPost?.platform === "instagram"
        ? (editingPost.carouselMediaIds?.[0] ?? editingPost.mediaId ?? "")
        : (initialMediaId ?? ""),
    linkedin:
      editingPost?.platform === "linkedin"
        ? (editingPost.mediaId ?? "")
        : (initialMediaId ?? ""),
    blog:
      editingPost?.platform === "blog"
        ? (editingPost.mediaId ?? "")
        : (initialMediaId ?? ""),
  });
  const [carouselMediaIds, setCarouselMediaIds] = useState<string[]>(() => {
    if (editingPost?.platform === "instagram") {
      if (editingPost.carouselMediaIds && editingPost.carouselMediaIds.length > 0) {
        return editingPost.carouselMediaIds.slice(0, 10);
      }
      if (editingPost.mediaId) return [editingPost.mediaId];
    }
    return initialMediaId ? [initialMediaId] : [];
  });
  const [uploadingCarousel, setUploadingCarousel] = useState(false);
  const [carouselDragging, setCarouselDragging] = useState(false);
  const carouselInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingStrip, setUploadingStrip] = useState(false);
  const [stripUploadProgress, setStripUploadProgress] = useState<string | null>(
    null
  );
  const [stripDragging, setStripDragging] = useState(false);
  const stripFileInputRef = useRef<HTMLInputElement | null>(null);
  const [aiWorking, setAiWorking] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [submittingMode, setSubmittingMode] = useState<
    "schedule" | "now" | "draft" | "delete" | null
  >(null);
  const [confirmAction, setConfirmAction] = useState<
    "schedule" | "now" | "draft" | "delete" | null
  >(null);
  const [minimized, setMinimized] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverDragging, setCoverDragging] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  async function handleCoverUpload(file: File) {
    if (!file.type.startsWith("image/")) {
      setCoverError("Please choose an image file (PNG, JPG, or WebP).");
      return;
    }
    setCoverError(null);
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/media/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.asset) {
        setCoverError(json.error || "Could not upload cover image.");
        return;
      }
      onMediaUploaded?.(json.asset);
      setMediaByPlatform((prev) => ({
        ...prev,
        [activeTab]: json.asset.id,
      }));
    } catch (err) {
      setCoverError(
        err instanceof Error ? err.message : "Could not upload cover image."
      );
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  }

  function updateCarouselSlides(nextIds: string[]) {
    const trimmed = nextIds.slice(0, 10);
    setCarouselMediaIds(trimmed);
    setMediaByPlatform((prev) => ({
      ...prev,
      instagram: trimmed[0] ?? "",
    }));
    setSlideIndex((idx) =>
      trimmed.length === 0 ? 0 : Math.min(idx, trimmed.length - 1)
    );
  }

  function toggleCarouselAsset(assetId: string) {
    if (carouselMediaIds.includes(assetId)) {
      updateCarouselSlides(carouselMediaIds.filter((id) => id !== assetId));
      return;
    }
    if (carouselMediaIds.length >= 10) {
      onNotify?.("Instagram Carousels support up to 10 slides.");
      return;
    }
    updateCarouselSlides([...carouselMediaIds, assetId]);
  }

  function moveCarouselSlide(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= carouselMediaIds.length) return;
    const next = [...carouselMediaIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateCarouselSlides(next);
    setSlideIndex(target);
  }

  async function handleCarouselUpload(files: FileList | File[]) {
    const list = Array.from(files).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    if (list.length === 0) {
      onNotify?.("Please select image or video files for Instagram Carousel slides.");
      return;
    }
    const remaining = 10 - carouselMediaIds.length;
    if (remaining <= 0) {
      onNotify?.("Carousel already has the maximum 10 slides.");
      return;
    }
    const toUpload = list.slice(0, remaining);
    setUploadingCarousel(true);
    const addedIds: string[] = [];
    try {
      for (const file of toUpload) {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.asset) {
          onMediaUploaded?.(json.asset);
          addedIds.push(json.asset.id);
        }
      }
      if (addedIds.length > 0) {
        updateCarouselSlides([...carouselMediaIds, ...addedIds]);
      }
    } finally {
      setUploadingCarousel(false);
      if (carouselInputRef.current) carouselInputRef.current.value = "";
    }
  }

  async function handleStripUpload(files: FileList | File[]) {
    const list = Array.from(files).filter(
      (f) =>
        f.type.startsWith("image/") ||
        f.type.startsWith("video/") ||
        f.type === "application/pdf" ||
        /\.(mp4|mov|webm|png|jpe?g|webp|gif|pdf)$/i.test(f.name)
    );
    if (list.length === 0) {
      onNotify?.("Choose images, videos (MP4/MOV/WebM), or PDF files.");
      return;
    }

    setUploadingStrip(true);
    const uploadedAssets: MediaAsset[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        setStripUploadProgress(
          list.length > 1 ? `Uploading ${i + 1}/${list.length}...` : "Uploading..."
        );
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.asset) {
          onNotify?.(json.error || `Upload failed for ${file.name}`);
          continue;
        }
        onMediaUploaded?.(json.asset);
        uploadedAssets.push(json.asset as MediaAsset);
      }

      if (uploadedAssets.length > 0) {
        if (
          activeTab === "instagram" &&
          formatByPlatform.instagram === "IG Carousel"
        ) {
          const validSlideIds = uploadedAssets
            .filter((a) => a.type !== "pdf")
            .map((a) => a.id);
          if (validSlideIds.length > 0) {
            updateCarouselSlides([...carouselMediaIds, ...validSlideIds]);
          }
        } else {
          setMediaByPlatform((prev) => ({
            ...prev,
            [activeTab]: uploadedAssets[0].id,
          }));
          setSlideIndex(0);
        }
      }
    } finally {
      setUploadingStrip(false);
      setStripUploadProgress(null);
      if (stripFileInputRef.current) stripFileInputRef.current.value = "";
    }
  }

  async function handleAction(mode: "schedule" | "now" | "draft") {
    if (submittingMode) return;
    setSubmittingMode(mode);
    try {
      const effectiveMediaByPlatform =
        formatByPlatform.instagram === "IG Carousel" &&
        carouselMediaIds.length > 0
          ? { ...mediaByPlatform, instagram: carouselMediaIds[0] }
          : mediaByPlatform;
      await onSavePost({
        editingPostId: editingPost?.id,
        dateKey,
        timeSlot,
        accountIds: selectedAccountIds,
        platforms: selectedPlatforms,
        formatByPlatform,
        title,
        captionByPlatform: captions,
        mediaByPlatform: effectiveMediaByPlatform,
        carouselMediaIds:
          formatByPlatform.instagram === "IG Carousel"
            ? carouselMediaIds
            : undefined,
        firstCommentByPlatform: firstComments,
        articleUrl:
          formatByPlatform.linkedin === "LI Article"
            ? articleUrl.trim()
            : undefined,
        articleDescription:
          formatByPlatform.linkedin === "LI Article"
            ? articleDescription.trim()
            : undefined,
        blogSlug: selectedPlatforms.includes("blog")
          ? blogSlug.trim() || slugifyTitle(title)
          : undefined,
        blogExcerpt: selectedPlatforms.includes("blog")
          ? blogExcerpt.trim()
          : undefined,
        blogTags: selectedPlatforms.includes("blog")
          ? blogTagsInput
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : undefined,
        mode,
      });
    } finally {
      setSubmittingMode(null);
    }
  }

  async function handleDelete() {
    if (!editingPost || !onDeletePost || submittingMode) return;
    setSubmittingMode("delete");
    try {
      await onDeletePost(editingPost.id);
    } finally {
      setSubmittingMode(null);
    }
  }

  if (!open) return null;

  const fallbackMedia: MediaAsset = {
    id: "placeholder",
    name: "No media attached",
    type: "image",
    aspect: "16:9",
    size: "—",
    uploadedAt: "",
    accentFrom: "#1e1b4b",
    accentTo: "#7c3aed",
    tag: "No attachment",
  };
  const selectedMediaId = mediaByPlatform[activeTab];
  const selectedMedia =
    (selectedMediaId
      ? mediaAssets.find((m) => m.id === selectedMediaId)
      : undefined) ?? fallbackMedia;

  function persistSelectedAccounts(ids: string[]) {
    if (!editingPost && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          "social_bird_selected_accounts",
          JSON.stringify(ids)
        );
      } catch {
        // ignore storage quota errors
      }
    }
  }

  function toggleAccount(acc: SocialAccount) {
    setSelectedAccountIds((prev) => {
      if (prev.includes(acc.id)) {
        if (prev.length === 1) return prev;
        const next = prev.filter((id) => id !== acc.id);
        persistSelectedAccounts(next);
        const remainingAccounts = accounts.filter((a) => next.includes(a.id));
        const remainingPlatforms = remainingAccounts.map((a) => a.platform);
        if (!remainingPlatforms.includes(activeTab) && remainingPlatforms[0]) {
          setActiveTab(remainingPlatforms[0]);
        }
        if (focusedAccountId === acc.id) {
          setFocusedAccountId(
            remainingAccounts.find((a) => a.platform === activeTab)?.id ??
              remainingAccounts[0]?.id ??
              null
          );
        }
        return next;
      }
      const next = [...prev, acc.id];
      persistSelectedAccounts(next);
      setActiveTab(acc.platform);
      setFocusedAccountId(acc.id);
      return next;
    });
  }

  const previewAccount =
    accounts.find(
      (a) =>
        a.id === focusedAccountId &&
        selectedAccountIds.includes(a.id) &&
        a.platform === activeTab
    ) ??
    accounts.find(
      (a) => selectedAccountIds.includes(a.id) && a.platform === activeTab
    ) ??
    accounts.find((a) => a.platform === activeTab);
  const previewName = previewAccount?.name || PLATFORM_META[activeTab].label;
  const previewHandle =
    previewAccount?.handle?.replace(/^@/, "") ||
    previewName.toLowerCase().replace(/\s+/g, ".");
  const previewInitials = previewAccount?.avatarInitials || "SB";

  async function handleAiRepurpose() {
    setAiWorking(true);
    setAiNote(null);
    try {
      const res = await fetch("/api/ai/repurpose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: activeTab,
          format: formatByPlatform[activeTab],
          title,
          draft: captions[activeTab] || title || "Product launch update",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiNote(data.error || "AI Repurpose failed");
        return;
      }
      if (data.caption) {
        setCaptions((prev) => ({ ...prev, [activeTab]: data.caption }));
      }
      if ((activeTab === "youtube" || activeTab === "blog") && data.title) {
        setTitle(data.title);
      }
      setAiNote(data.note || "Repurposed via Vercel AI SDK");
    } catch {
      setAiNote("Could not reach AI Repurpose endpoint");
    } finally {
      setAiWorking(false);
    }
  }

  const currentCaption = captions[activeTab];
  const activeFormat = formatByPlatform[activeTab];
  const isBlog = activeTab === "blog";
  const isLinkedInArticle =
    activeTab === "linkedin" && activeFormat === "LI Article";
  const isRichArticleMode = isLinkedInArticle || isBlog;
  const isInstagramCarousel =
    activeTab === "instagram" && activeFormat === "IG Carousel";
  const carouselAssets = carouselMediaIds
    .map((id) => mediaAssets.find((m) => m.id === id))
    .filter((m): m is MediaAsset => Boolean(m));
  const safeSlideIndex =
    carouselAssets.length > 0
      ? Math.min(slideIndex, carouselAssets.length - 1)
      : 0;
  const activeInstagramMedia =
    isInstagramCarousel && carouselAssets.length > 0
      ? carouselAssets[safeSlideIndex]
      : selectedMedia;
  const charLimit = isLinkedInArticle ? 9000 : CHAR_LIMITS[activeTab];
  const currentCharCount = isRichArticleMode
    ? htmlToPlainText(currentCaption).length
    : currentCaption.length;
  const overLimit = currentCharCount > charLimit;

  const selectedAccounts = accounts.filter((a) =>
    selectedAccountIds.includes(a.id)
  );
  const activeCaptionSnippet = htmlToPlainText(currentCaption).slice(0, 70);

  return (
    <>
      {/* Animated Backdrop + Slide-Over Drawer (clicking backdrop minimizes instead of closing) */}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-end transition-all duration-300 ease-out ${
          minimized
            ? "pointer-events-none bg-black/0 backdrop-blur-none"
            : "bg-black/70 backdrop-blur-xs"
        }`}
        role="dialog"
        aria-modal={!minimized}
        aria-hidden={minimized}
        aria-label="Post Composer"
        onClick={(e) => {
          if (e.target === e.currentTarget && !minimized) {
            setMinimized(true);
          }
        }}
      >
        <div
          className={`flex h-full w-full max-w-[1160px] flex-col border-l border-border bg-surface shadow-2xl transition-all duration-300 ease-out ${
            minimized
              ? "translate-x-full scale-[0.98] opacity-0"
              : "translate-x-0 scale-100 opacity-100"
          }`}
        >
        {/* Modal Header with Postiz-style Circular Channel Toggles */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-elevated/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="font-display text-base font-bold text-ink">
              {editingPost ? "Edit Scheduled Post" : "Create Post"}
            </h2>

            {/* Circular Channel Avatars with Corner Platform Badge */}
            <div className="flex flex-wrap items-center gap-2">
              {accounts.map((acc) => {
                const active = selectedAccountIds.includes(acc.id);
                const meta = PLATFORM_META[acc.platform];
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAccount(acc)}
                    title={`${active ? "Disable" : "Enable"} ${acc.name} (${acc.handle} · ${meta.label})`}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold transition-all ${
                      active
                        ? "border-accent bg-surface-elevated text-ink shadow-[0_0_0_2px_rgba(124,58,237,0.28)]"
                        : "border-border bg-canvas text-ink-muted opacity-45 hover:opacity-80"
                    }`}
                  >
                    <ChannelAvatar
                      src={acc.avatarUrl}
                      initials={acc.avatarInitials}
                      alt={acc.name}
                      className="h-full w-full"
                      fallbackClassName="text-xs font-bold"
                    />
                    <span
                      className={`absolute -right-1 -bottom-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-surface text-white ${meta.barClass}`}
                    >
                      <PlatformIcon platform={acc.platform} className="h-2.5 w-2.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Slot Date & Time Pickers */}
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2 py-1">
              <ScheduleDatePicker
                dateKey={dateKey}
                posts={scheduledPosts}
                onChange={setDateKey}
              />
              <span className="text-border-strong">·</span>
              <input
                type="time"
                aria-label="Select time"
                value={timeSlot}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    // ignore if browser blocks programmatic showPicker
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setTimeSlot(val);
                  if (typeof window !== "undefined" && val) {
                    window.localStorage.setItem("social_bird_last_time", val);
                  }
                }}
                className="cursor-pointer rounded px-1 py-0.5 font-mono text-xs text-ink hover:bg-surface-elevated focus:bg-surface-elevated focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="Minimize composer to view calendar"
              aria-label="Minimize composer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <Minus className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              title="Close composer"
              aria-label="Close composer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Split Body: Left Editor + Right Live Preview */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left Editor Column */}
          <div className="flex flex-col border-b border-border lg:col-span-7 lg:border-r lg:border-b-0">
            {/* Platform Override Tabs + Format Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas/50 px-5 py-2.5">
              <div className="flex items-center gap-1">
                {selectedPlatforms.map((p) => {
                  const isCurrent = activeTab === p;
                  const meta = PLATFORM_META[p];
                  const countForPlatform = accounts.filter(
                    (a) => a.platform === p && selectedAccountIds.includes(a.id)
                  ).length;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setActiveTab(p);
                        setSlideIndex(0);
                        setAiNote(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isCurrent
                          ? "bg-surface-elevated text-ink ring-1 ring-border-strong"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <PlatformIcon
                        platform={p}
                        className={`h-3.5 w-3.5 ${isCurrent ? meta.colorClass : ""}`}
                      />
                      {meta.label}
                      {countForPlatform > 1 && (
                        <span className="rounded bg-accent-soft px-1 font-mono text-[10px] text-accent-hover">
                          {countForPlatform}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                {FORMAT_OPTIONS[activeTab].map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setFormatByPlatform((prev) => ({
                        ...prev,
                        [activeTab]: fmt,
                      }));
                      if (
                        activeTab === "linkedin" &&
                        fmt === "LI Article" &&
                        activeFormat !== "LI Article"
                      ) {
                        onNotify?.(
                          "LinkedIn's API doesn't support native Pulse articles. Add an Article URL for a link card, or use 'Save draft on calendar' to copy & paste into LinkedIn's Write Article editor later."
                        );
                      }
                    }}
                    className={`rounded-md px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                      activeFormat === fmt
                        ? "bg-accent text-white"
                        : "text-ink-muted hover:bg-surface-elevated hover:text-ink"
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Editor Fields */}
            <div className="flex flex-1 flex-col gap-4 p-5">
              {editingPost?.source === "external_sync" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/35 bg-accent-soft px-3.5 py-2.5 text-xs">
                  <span className="text-ink">
                    Synced from{" "}
                    <strong className="font-semibold">
                      {PLATFORM_META[editingPost.platform].label}
                    </strong>{" "}
                    — edit or reschedule directly on the platform to avoid
                    duplicates.
                  </span>
                  {editingPost.externalPostUrl && (
                    <a
                      href={editingPost.externalPostUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-accent-hover hover:underline"
                    >
                      Open natively
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
              {isRichArticleMode && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-xs font-medium text-ink-secondary">
                      {isBlog ? "Blog cover image" : "Article cover image"}{" "}
                      <span className="font-normal text-ink-muted">
                        (optional · 1.91:1 recommended)
                      </span>
                    </label>
                    {selectedMediaId &&
                      selectedMedia.type === "image" &&
                      selectedMedia.previewUrl && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingCover}
                            onClick={() => coverInputRef.current?.click()}
                            className="text-[11px] font-medium text-accent-hover hover:underline"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMediaByPlatform((prev) => ({
                                ...prev,
                                [activeTab]: "",
                              }))
                            }
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-ink-muted hover:text-yt"
                          >
                            <X className="h-3 w-3" />
                            Remove
                          </button>
                        </div>
                      )}
                  </div>

                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCoverUpload(f);
                    }}
                    className="hidden"
                  />

                  {selectedMediaId &&
                  selectedMedia.type === "image" &&
                  selectedMedia.previewUrl ? (
                    <div className="group relative overflow-hidden rounded-xl border border-border bg-canvas">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedMedia.previewUrl}
                        alt={selectedMedia.name}
                        className="aspect-[2.1/1] w-full object-cover"
                      />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-95">
                        <button
                          type="button"
                          disabled={uploadingCover}
                          onClick={() => coverInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition-colors hover:bg-black/85"
                        >
                          <UploadCloud className="h-3 w-3" />
                          {uploadingCover ? "Uploading..." : "Change cover"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMediaByPlatform((prev) => ({
                              ...prev,
                              [activeTab]: "",
                            }))
                          }
                          title="Remove cover image"
                          aria-label="Remove cover image"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 text-white backdrop-blur-xs transition-colors hover:bg-yt"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="absolute bottom-2 left-2.5 rounded bg-black/65 px-2 py-0.5 font-mono text-[10px] text-white">
                        {selectedMedia.name}
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        !uploadingCover && coverInputRef.current?.click()
                      }
                      onKeyDown={(e) => {
                        if (
                          (e.key === "Enter" || e.key === " ") &&
                          !uploadingCover
                        ) {
                          e.preventDefault();
                          coverInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "copy";
                        setCoverDragging(true);
                      }}
                      onDragLeave={() => setCoverDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setCoverDragging(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) handleCoverUpload(f);
                      }}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                        coverDragging
                          ? "border-accent bg-accent-soft/25"
                          : "border-border-strong bg-canvas/70 hover:border-accent/60 hover:bg-surface-elevated/60"
                      }`}
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent-hover ring-1 ring-accent/30">
                        {uploadingCover ? (
                          <Loader2 className="h-4.5 w-4.5 animate-spin" />
                        ) : (
                          <ImageIcon className="h-4.5 w-4.5" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-ink">
                          {uploadingCover
                            ? "Uploading cover image to Neon..."
                            : "Add a cover image to your article"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          Drag &amp; drop an image here, click to upload, or
                          pick one from Media below
                        </p>
                      </div>
                    </div>
                  )}

                  {coverError && (
                    <p className="mt-1.5 text-[11px] font-medium text-yt">
                      {coverError}
                    </p>
                  )}
                </div>
              )}

              {(activeTab === "youtube" || isRichArticleMode) && (
                <div>
                  <label
                    htmlFor="modal-post-title"
                    className="mb-1.5 block text-xs font-medium text-ink-secondary"
                  >
                    {isBlog
                      ? "Blog post title"
                      : isLinkedInArticle
                        ? "Article headline"
                        : "Video title"}
                  </label>
                  <input
                    id="modal-post-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={isRichArticleMode ? 180 : 100}
                    className={`w-full rounded-lg border border-border bg-canvas px-3.5 py-2 font-medium text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 ${
                      isRichArticleMode ? "font-display text-base font-bold" : "text-sm"
                    }`}
                    placeholder={
                      isBlog
                        ? "Write a clear, SEO-friendly blog post title..."
                        : isLinkedInArticle
                          ? "Give your article a sharp headline..."
                          : "Write a clear, searchable video title..."
                    }
                  />
                </div>
              )}

              <div className="flex-1">
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="modal-post-body"
                    className="text-xs font-medium text-ink-secondary"
                  >
                    {activeTab === "youtube"
                      ? "Description & chapters"
                      : activeTab === "instagram"
                        ? "Caption"
                        : isRichArticleMode
                          ? "Article body (rich text)"
                          : "Post copy"}
                  </label>

                  <button
                    type="button"
                    onClick={handleAiRepurpose}
                    disabled={aiWorking}
                    className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-hover transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
                  >
                    {aiWorking ? (
                      <Sparkles className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    {aiWorking
                      ? "Adapting via AI SDK..."
                      : `AI Repurpose for ${PLATFORM_META[activeTab].label}`}
                  </button>
                </div>

                {isRichArticleMode ? (
                  <ArticleRichEditor
                    value={currentCaption}
                    onChange={(html) =>
                      setCaptions((prev) => ({
                        ...prev,
                        [activeTab]: html,
                      }))
                    }
                  />
                ) : (
                  <textarea
                    id="modal-post-body"
                    rows={8}
                    value={currentCaption}
                    onChange={(e) =>
                      setCaptions((prev) => ({
                        ...prev,
                        [activeTab]: e.target.value,
                      }))
                    }
                    className="w-full resize-none rounded-lg border border-border bg-canvas px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                )}

                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className="text-ink-muted">
                    {aiNote ? (
                      <span className="inline-flex items-center gap-1 text-accent-hover">
                        <Sparkles className="h-3 w-3" />
                        {aiNote}
                      </span>
                    ) : isBlog ? (
                      "Sends clean HTML + Markdown + cover image to your connected website endpoint at the exact scheduled time."
                    ) : isLinkedInArticle ? (
                      "Supports headings, lists, quotes & links. Use Copy rich text to paste into LinkedIn Pulse."
                    ) : (
                      "Per-platform overrides stay isolated to this tab."
                    )}
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      overLimit ? "font-semibold text-yt" : "text-ink-muted"
                    }`}
                  >
                    {currentCharCount.toLocaleString()} /{" "}
                    {charLimit.toLocaleString()}
                  </span>
                </div>
              </div>

              {activeTab === "linkedin" &&
                formatByPlatform.linkedin === "LI Article" && (
                  <div className="flex flex-col gap-3 rounded-xl border border-li/30 bg-li/5 p-3.5">
                    <p className="text-[11px] leading-relaxed text-ink-secondary">
                      LinkedIn&apos;s API doesn&apos;t support auto-publishing
                      native Pulse articles. Use{" "}
                      <strong className="font-semibold text-ink">
                        Save draft on calendar
                      </strong>{" "}
                      below to keep it scheduled for copy &amp; paste later, or
                      add an Article URL to publish a link card.
                    </p>
                    <div>
                      <label
                        htmlFor="modal-li-article-url"
                        className="mb-1 block text-xs font-medium text-ink-secondary"
                      >
                        Article URL{" "}
                        <span className="font-normal text-ink-muted">
                          (optional — turns post into a LinkedIn Article Card)
                        </span>
                      </label>
                      <input
                        id="modal-li-article-url"
                        type="url"
                        value={articleUrl}
                        onChange={(e) => setArticleUrl(e.target.value)}
                        placeholder="https://yourblog.com/your-article"
                        className="w-full rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="modal-li-article-desc"
                        className="mb-1 block text-xs font-medium text-ink-secondary"
                      >
                        Article summary{" "}
                        <span className="font-normal text-ink-muted">
                          (optional card subtitle)
                        </span>
                      </label>
                      <input
                        id="modal-li-article-desc"
                        type="text"
                        value={articleDescription}
                        onChange={(e) => setArticleDescription(e.target.value)}
                        placeholder="Short takeaway displayed below the headline on the LinkedIn article card..."
                        className="w-full rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                      <p className="mt-1 text-[10px] text-ink-muted">
                        Tip: Select an image below to use as a custom cover
                        thumbnail on LinkedIn.
                      </p>
                    </div>
                  </div>
                )}

              {isBlog && (
                <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="modal-blog-slug"
                        className="mb-1 block text-xs font-medium text-ink-secondary"
                      >
                        URL Slug{" "}
                        <span className="font-normal text-ink-muted">
                          (auto-generated if blank)
                        </span>
                      </label>
                      <input
                        id="modal-blog-slug"
                        type="text"
                        value={blogSlug}
                        onChange={(e) => setBlogSlug(e.target.value)}
                        placeholder={slugifyTitle(title) || "my-blog-post"}
                        className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="modal-blog-tags"
                        className="mb-1 block text-xs font-medium text-ink-secondary"
                      >
                        Tags{" "}
                        <span className="font-normal text-ink-muted">
                          (comma-separated)
                        </span>
                      </label>
                      <input
                        id="modal-blog-tags"
                        type="text"
                        value={blogTagsInput}
                        onChange={(e) => setBlogTagsInput(e.target.value)}
                        placeholder="ai, engineering, product"
                        className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="modal-blog-excerpt"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Excerpt / SEO meta description{" "}
                      <span className="font-normal text-ink-muted">
                        (optional)
                      </span>
                    </label>
                    <input
                      id="modal-blog-excerpt"
                      type="text"
                      value={blogExcerpt}
                      onChange={(e) => setBlogExcerpt(e.target.value)}
                      placeholder="Short summary for search results and blog cards..."
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {!isBlog && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="modal-first-comment"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    First comment{" "}
                    <span className="font-normal text-ink-muted">
                      (auto-posted when live)
                    </span>
                  </label>
                  {editingPost?.firstCommentPosted &&
                    editingPost.platform === activeTab && (
                      <span className="inline-flex items-center gap-1 rounded bg-status-live/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-status-live">
                        <CheckCircle2 className="h-3 w-3" />
                        Posted
                      </span>
                    )}
                </div>
                <textarea
                  id="modal-first-comment"
                  rows={2}
                  value={firstComments[activeTab]}
                  onChange={(e) =>
                    setFirstComments((prev) => ({
                      ...prev,
                      [activeTab]: e.target.value,
                    }))
                  }
                  placeholder={
                    activeTab === "youtube"
                      ? "Drop a link, CTA, or question — auto-posted as a comment the moment this video goes live..."
                      : "Optional first comment auto-posted right after publishing..."
                  }
                  className="w-full resize-none rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
                {activeTab === "youtube" && (
                  <p className="mt-1 text-[10px] text-ink-muted">
                    Posted automatically the moment your video goes live via
                    Cloudflare Workflows. YouTube&apos;s API doesn&apos;t support
                    auto-pinning — open the video link once live to pin it.
                  </p>
                )}
              </div>
              )}

              {/* Media Attachment Strip (Neon Object Storage) */}
              <div className="rounded-xl border border-border bg-canvas/70 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                    <Paperclip className="h-3.5 w-3.5 text-ink-muted" />
                    {isInstagramCarousel
                      ? `Instagram Carousel slides (${carouselAssets.length}/10)`
                      : "Media from Neon Object Storage"}
                  </span>

                  {isInstagramCarousel ? (
                    <div className="flex items-center gap-2">
                      <input
                        ref={carouselInputRef}
                        type="file"
                        accept="image/*,video/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            handleCarouselUpload(e.target.files);
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingCarousel || carouselAssets.length >= 10}
                        onClick={() => carouselInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-hover hover:bg-accent hover:text-white disabled:opacity-50"
                      >
                        {uploadingCarousel ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <UploadCloud className="h-3 w-3" />
                        )}
                        {uploadingCarousel ? "Uploading..." : "Upload slides"}
                      </button>
                      {carouselAssets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => updateCarouselSlides([])}
                          className="font-mono text-[10px] font-medium text-ink-muted hover:text-yt"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                  ) : selectedMediaId && selectedMedia.id !== "placeholder" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-medium text-accent-hover">
                      <span className="max-w-[160px] truncate">
                        {selectedMedia.name}
                      </span>
                      <span className="opacity-70">· {selectedMedia.size}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setMediaByPlatform((prev) => ({
                            ...prev,
                            [activeTab]: "",
                          }))
                        }
                        title="Remove attached media"
                        aria-label="Remove attached media"
                        className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-canvas/80 text-ink-muted transition-colors hover:bg-yt hover:text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-ink-muted">
                      No media attached (text only)
                    </span>
                  )}
                </div>

                {/* Ordered Slide Tray for Instagram Carousel (2–10 slides) */}
                {isInstagramCarousel && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "copy";
                      setCarouselDragging(true);
                    }}
                    onDragLeave={() => setCarouselDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setCarouselDragging(false);
                      if (e.dataTransfer.files?.length) {
                        handleCarouselUpload(e.dataTransfer.files);
                      }
                    }}
                    className={`mb-2.5 rounded-lg border border-dashed p-2.5 transition-colors ${
                      carouselDragging
                        ? "border-accent bg-accent-soft/20"
                        : "border-border-strong/70 bg-surface/60"
                    }`}
                  >
                    {carouselAssets.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-1 py-3 text-center">
                        <p className="text-xs font-medium text-ink">
                          Pick 2–10 images or videos for your carousel
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Drag &amp; drop multiple files here, click Upload
                          slides, or click assets in your Media Vault below in
                          order.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {carouselAssets.map((slide, idx) => (
                            <div
                              key={`${slide.id}-${idx}`}
                              onClick={() => setSlideIndex(idx)}
                              className={`group relative flex w-24 shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border bg-canvas transition-all ${
                                safeSlideIndex === idx
                                  ? "border-accent ring-1 ring-accent/50"
                                  : "border-border hover:border-border-strong"
                              }`}
                            >
                              <div className="relative aspect-square w-full overflow-hidden bg-surface-elevated">
                                {slide.type === "image" && slide.previewUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={slide.previewUrl}
                                    alt={slide.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div
                                    className="flex h-full w-full items-center justify-center text-white"
                                    style={{
                                      background: `linear-gradient(135deg, ${slide.accentFrom}, ${slide.accentTo})`,
                                    }}
                                  >
                                    <Film className="h-5 w-5" />
                                  </div>
                                )}
                                <span className="absolute top-1 left-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                                  #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateCarouselSlides(
                                      carouselMediaIds.filter(
                                        (_, i) => i !== idx
                                      )
                                    );
                                  }}
                                  title="Remove slide"
                                  className="absolute top-1 right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-yt"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </div>
                              <div className="flex items-center justify-between border-t border-border px-1 py-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCarouselSlide(idx, -1);
                                  }}
                                  title="Move slide left"
                                  className="rounded p-0.5 text-ink-muted hover:bg-surface-elevated hover:text-ink disabled:opacity-30"
                                >
                                  <ChevronLeft className="h-3 w-3" />
                                </button>
                                <span className="max-w-[44px] truncate font-mono text-[9px] text-ink-muted">
                                  {slide.name}
                                </span>
                                <button
                                  type="button"
                                  disabled={idx === carouselAssets.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCarouselSlide(idx, 1);
                                  }}
                                  title="Move slide right"
                                  className="rounded p-0.5 text-ink-muted hover:bg-surface-elevated hover:text-ink disabled:opacity-30"
                                >
                                  <ChevronRight className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        {carouselAssets.length === 1 && (
                          <p className="text-[10px] text-ink-muted">
                            Add at least 1 more slide (2–10 total) to publish as
                            a multi-slide Instagram Carousel; 1 item publishes
                            as a single post.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-2 overflow-x-auto pb-1">
                  {/* Far-Left Multiple-File Upload Skeleton Tile */}
                  <input
                    ref={stripFileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        handleStripUpload(e.target.files);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingStrip}
                    onClick={() => stripFileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "copy";
                      setStripDragging(true);
                    }}
                    onDragLeave={() => setStripDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setStripDragging(false);
                      if (e.dataTransfer.files?.length) {
                        handleStripUpload(e.dataTransfer.files);
                      }
                    }}
                    title="Upload one or multiple images, videos, or PDFs directly to Neon Object Storage"
                    className={`flex shrink-0 items-center gap-2.5 rounded-lg border border-dashed px-3 py-2 text-left transition-all disabled:opacity-60 ${
                      stripDragging
                        ? "border-accent bg-accent-soft/25 ring-1 ring-accent/40"
                        : "border-accent/45 bg-surface/65 hover:border-accent hover:bg-accent-soft/15"
                    }`}
                  >
                    <div className="flex h-8 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-accent/45 bg-accent-soft/30 text-accent-hover">
                      {uploadingStrip ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UploadCloud className="h-4 w-4" />
                      )}
                    </div>
                    <div className="pr-1">
                      <div className="text-xs font-semibold text-ink">
                        {stripUploadProgress ?? "Upload files"}
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted">
                        Click or drop · Multi-file
                      </div>
                    </div>
                  </button>

                  {mediaAssets.map((asset) => {
                    const carouselIdx = carouselMediaIds.indexOf(asset.id);
                    const isSelected = isInstagramCarousel
                      ? carouselIdx !== -1
                      : asset.id === selectedMediaId;
                    const disabledForCarousel =
                      isInstagramCarousel && asset.type === "pdf";
                    return (
                      <div
                        key={asset.id}
                        className={`relative flex shrink-0 items-center gap-1.5 rounded-lg border pr-1.5 transition-all ${
                          disabledForCarousel
                            ? "border-border/50 bg-surface/40 opacity-45"
                            : isSelected
                              ? "border-accent bg-surface-elevated ring-1 ring-accent/40"
                              : "border-border bg-surface hover:border-border-strong"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={disabledForCarousel}
                          onClick={() => {
                            if (isInstagramCarousel) {
                              toggleCarouselAsset(asset.id);
                            } else {
                              setMediaByPlatform((prev) => ({
                                ...prev,
                                [activeTab]: isSelected ? "" : asset.id,
                              }));
                              setSlideIndex(0);
                            }
                          }}
                          className="flex items-center gap-2.5 px-2.5 py-2 text-left disabled:cursor-not-allowed"
                        >
                          <div
                            className="relative flex h-8 w-11 items-center justify-center overflow-hidden rounded-md text-white"
                            style={{
                              background: `linear-gradient(135deg, ${asset.accentFrom}, ${asset.accentTo})`,
                            }}
                          >
                            {asset.type === "image" && asset.previewUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={asset.previewUrl}
                                alt={asset.name}
                                className="h-full w-full object-cover"
                              />
                            ) : asset.type === "video" ? (
                              <Film className="h-3.5 w-3.5" />
                            ) : asset.type === "pdf" ? (
                              <FileText className="h-3.5 w-3.5" />
                            ) : (
                              <ImageIcon className="h-3.5 w-3.5" />
                            )}
                            {isInstagramCarousel && carouselIdx !== -1 && (
                              <span className="absolute inset-0 flex items-center justify-center bg-accent/80 font-mono text-[11px] font-bold text-white">
                                #{carouselIdx + 1}
                              </span>
                            )}
                          </div>
                          <div className="max-w-[150px]">
                            <div
                              className="truncate text-xs font-medium text-ink"
                              title={asset.name}
                            >
                              {asset.name}
                            </div>
                            <div className="font-mono text-[10px] text-ink-muted">
                              {asset.aspect} · {asset.size}
                              {asset.duration ? ` · ${asset.duration}` : ""}
                            </div>
                          </div>
                        </button>
                        {isSelected && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isInstagramCarousel) {
                                toggleCarouselAsset(asset.id);
                              } else {
                                setMediaByPlatform((prev) => ({
                                  ...prev,
                                  [activeTab]: "",
                                }));
                              }
                            }}
                            title={`Remove ${asset.name}`}
                            aria-label={`Remove ${asset.name}`}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-yt/20 hover:text-yt"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Native Preview Column */}
          <div className="flex flex-col lg:col-span-5">
            <div className="flex items-center justify-between border-b border-border bg-surface-elevated/40 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-status-live" />
                <span className="text-xs font-semibold text-ink">
                  {PLATFORM_META[activeTab].label} preview
                </span>
              </div>
              <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink-secondary ring-1 ring-border">
                {activeFormat}
              </span>
            </div>

            <div className="studio-dot-grid flex flex-1 items-center justify-center p-5">
              {activeTab === "youtube" && (
                <div className="w-full max-w-[360px] overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-xl">
                  <div
                    className={`relative flex items-center justify-center overflow-hidden bg-black text-white ${
                      activeFormat === "YT Short"
                        ? "mx-auto aspect-[9/14] max-w-[220px]"
                        : "aspect-video"
                    }`}
                    style={
                      !selectedMedia.previewUrl
                        ? {
                            background: `linear-gradient(135deg, ${selectedMedia.accentFrom}, ${selectedMedia.accentTo})`,
                          }
                        : undefined
                    }
                  >
                    {selectedMedia.type === "video" && selectedMedia.previewUrl ? (
                      <video
                        key={selectedMedia.id}
                        src={selectedMedia.previewUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-contain bg-black"
                      />
                    ) : selectedMedia.type === "image" && selectedMedia.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedMedia.previewUrl}
                        alt={selectedMedia.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <>
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur-xs">
                          <Play className="ml-0.5 h-5 w-5 fill-white text-white" />
                        </div>
                        <span className="absolute right-2.5 bottom-2.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-medium">
                          {activeFormat === "YT Short"
                            ? "0:54"
                            : (selectedMedia.duration ?? "Video")}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="p-3.5">
                    <div className="flex gap-3">
                      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                        <ChannelAvatar
                          src={previewAccount?.avatarUrl}
                          initials={previewInitials}
                          alt={previewName}
                          className="h-8 w-8"
                          fallbackClassName="bg-yt text-xs font-bold text-white"
                        />
                        <span className="absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-surface-elevated bg-yt text-white">
                          <PlatformIcon platform="youtube" className="h-2 w-2" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                          {title || "Untitled video"}
                        </h4>
                        <p className="mt-1 truncate text-[11px] text-ink-muted">
                          {previewName} · Scheduled premiere
                        </p>
                        <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
                          {currentCaption}
                        </p>
                        {firstComments.youtube && (
                          <p className="mt-2 rounded-md bg-canvas px-2 py-1.5 text-[11px] text-ink-muted">
                            <span className="font-semibold text-ink-secondary">
                              Auto first comment:
                            </span>{" "}
                            {firstComments.youtube}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "instagram" && (
                <div className="w-full max-w-[310px] overflow-hidden rounded-[22px] border border-border-strong bg-surface-elevated shadow-xl">
                  <div className="flex items-center justify-between px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex h-7 w-7 items-center justify-center rounded-full">
                        <ChannelAvatar
                          src={previewAccount?.avatarUrl}
                          initials={previewInitials}
                          alt={previewName}
                          className="h-7 w-7"
                          fallbackClassName="bg-ig text-[11px] font-bold text-white"
                        />
                        <span className="absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-surface-elevated bg-ig text-white">
                          <PlatformIcon platform="instagram" className="h-2 w-2" />
                        </span>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-ink">
                          {previewHandle}
                        </div>
                        <div className="text-[10px] text-ink-muted">
                          {previewName}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-ink-muted">
                      •••
                    </span>
                  </div>

                  <div
                    className={`relative flex flex-col items-center justify-center overflow-hidden bg-black text-center text-white ${
                      activeFormat === "IG Reel" || activeFormat === "IG Story"
                        ? "aspect-[9/13]"
                        : "aspect-[4/4.2]"
                    }`}
                    style={
                      !activeInstagramMedia.previewUrl
                        ? {
                            background: `linear-gradient(145deg, ${activeInstagramMedia.accentFrom}, ${activeInstagramMedia.accentTo})`,
                          }
                        : undefined
                    }
                  >
                    {activeInstagramMedia.type === "video" &&
                    activeInstagramMedia.previewUrl ? (
                      <video
                        key={activeInstagramMedia.id}
                        src={activeInstagramMedia.previewUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="h-full w-full bg-black object-contain"
                      />
                    ) : activeInstagramMedia.type === "image" &&
                      activeInstagramMedia.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeInstagramMedia.previewUrl}
                        alt={activeInstagramMedia.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="px-6">
                        <span className="rounded-full bg-black/45 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider">
                          {activeFormat}
                          {isInstagramCarousel
                            ? ` · ${carouselAssets.length > 0 ? `${safeSlideIndex + 1}/${carouselAssets.length}` : "2–10 slides"}`
                            : ""}
                        </span>
                        <p className="mt-3 font-display text-base font-semibold leading-snug">
                          {activeInstagramMedia.name}
                        </p>
                      </div>
                    )}

                    {/* Live Carousel Slide Counter & Arrows */}
                    {isInstagramCarousel && carouselAssets.length > 1 && (
                      <>
                        <span className="absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                          {safeSlideIndex + 1}/{carouselAssets.length}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex((i) =>
                              i > 0 ? i - 1 : carouselAssets.length - 1
                            )
                          }
                          aria-label="Previous slide"
                          className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSlideIndex((i) =>
                              i < carouselAssets.length - 1 ? i + 1 : 0
                            )
                          }
                          aria-label="Next slide"
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Instagram Carousel Pagination Dots */}
                  {isInstagramCarousel && carouselAssets.length > 1 && (
                    <div className="flex items-center justify-center gap-1.5 pt-2.5">
                      {carouselAssets.map((s, idx) => (
                        <button
                          key={`${s.id}-${idx}`}
                          type="button"
                          onClick={() => setSlideIndex(idx)}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === safeSlideIndex
                              ? "w-4 bg-accent"
                              : "w-1.5 bg-ink-muted/40 hover:bg-ink-muted"
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <div className="p-3">
                    <div className="mb-2 flex items-center justify-between text-ink-secondary">
                      <div className="flex items-center gap-3">
                        <Heart className="h-4 w-4" />
                        <MessageCircle className="h-4 w-4" />
                        <Send className="h-4 w-4" />
                      </div>
                      <Bookmark className="h-4 w-4" />
                    </div>
                    <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-ink">
                      <span className="mr-1 font-semibold">{previewHandle}</span>
                      {currentCaption}
                    </p>
                    {firstComments.instagram && (
                      <p className="mt-2 rounded-md bg-canvas px-2 py-1.5 text-[11px] text-ink-muted">
                        <span className="font-semibold text-ink-secondary">
                          First comment:
                        </span>{" "}
                        {firstComments.instagram}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "linkedin" && (
                <div className="w-full max-w-[360px] overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-xl">
                  <div className="flex items-center gap-2.5 p-3.5 pb-2">
                    <div className="relative flex h-9 w-9 items-center justify-center rounded-full">
                      <ChannelAvatar
                        src={previewAccount?.avatarUrl}
                        initials={previewInitials}
                        alt={previewName}
                        className="h-9 w-9"
                        fallbackClassName="bg-li text-xs font-bold text-white"
                      />
                      <span className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-surface-elevated bg-li text-white">
                        <PlatformIcon platform="linkedin" className="h-2.5 w-2.5" />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink">
                        {previewName}
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">
                        {previewAccount?.accountType || "LinkedIn Profile"}
                      </div>
                    </div>
                  </div>
                  <div className="px-3.5 pb-3">
                    <p className="line-clamp-5 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
                      {isLinkedInArticle
                        ? htmlToPlainText(currentCaption)
                        : currentCaption}
                    </p>
                  </div>
                  {activeFormat === "LI Article" && (
                    <div className="mx-3.5 mb-3 overflow-hidden rounded-lg border border-border bg-canvas">
                      {selectedMedia.type === "image" &&
                      selectedMedia.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selectedMedia.previewUrl}
                          alt={title || "Article thumbnail"}
                          className="aspect-[1.91/1] w-full object-cover"
                        />
                      ) : (
                        <div
                          className="flex aspect-[1.91/1] items-center justify-center text-white"
                          style={{
                            background: `linear-gradient(135deg, ${selectedMedia.accentFrom}, ${selectedMedia.accentTo})`,
                          }}
                        >
                          <FileText className="h-6 w-6 opacity-85" />
                        </div>
                      )}
                      <div className="p-3">
                        <div className="truncate font-mono text-[10px] text-ink-muted">
                          {articleUrl
                            ? articleUrl.replace(/^https?:\/\//, "").split("/")[0]
                            : "yourblog.com"}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs font-semibold text-ink">
                          {title || "Your Article Headline"}
                        </div>
                        {articleDescription && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-ink-muted">
                            {articleDescription}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                  {activeFormat === "LI PDF" && (
                    <div
                      className="mx-3.5 mb-3 flex aspect-[16/10] flex-col justify-between rounded-lg p-4 text-white"
                      style={{
                        background: `linear-gradient(135deg, ${selectedMedia.accentFrom}, ${selectedMedia.accentTo})`,
                      }}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase opacity-80">
                        <span>PDF Document</span>
                        <span>{slideIndex + 1} / 8</span>
                      </div>
                      <div className="font-display text-sm font-semibold leading-snug">
                        {slideIndex === 0
                          ? "7 Lessons Shipping a Multi-Platform Scheduler"
                          : `Slide ${slideIndex + 1}: Durable Workflows vs Cron Polling`}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="truncate font-mono text-[10px] opacity-80">
                          {selectedMedia.name}
                        </span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setSlideIndex((i) => (i > 0 ? i - 1 : 7))
                            }
                            className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] hover:bg-black/60"
                          >
                            Prev
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSlideIndex((i) => (i < 7 ? i + 1 : 0))
                            }
                            className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] hover:bg-black/60"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-around border-t border-border px-2 py-2 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="h-3.5 w-3.5" /> Like
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="h-3.5 w-3.5" /> Comment
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Repeat2 className="h-3.5 w-3.5" /> Repost
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Send className="h-3.5 w-3.5" /> Send
                    </span>
                  </div>
                </div>
              )}

              {activeTab === "blog" && (
                <div className="w-full max-w-[380px] overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-lg">
                  {/* Browser Address Bar */}
                  <div className="flex items-center gap-2 border-b border-border bg-canvas px-3 py-2">
                    <div className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-yt/70" />
                      <span className="h-2 w-2 rounded-full bg-status-queue/70" />
                      <span className="h-2 w-2 rounded-full bg-status-live/70" />
                    </div>
                    <div className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                      https://{previewHandle}/
                      {blogSlug.trim() || slugifyTitle(title) || "your-post-slug"}
                    </div>
                  </div>

                  {/* Blog Cover */}
                  {selectedMediaId &&
                    selectedMedia.type === "image" &&
                    selectedMedia.previewUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={selectedMedia.previewUrl}
                        alt={selectedMedia.name}
                        className="aspect-[1.91/1] w-full border-b border-border object-cover"
                      />
                    )}

                  {/* Blog Article Body Preview */}
                  <div className="p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-400">
                        {previewAccount?.accountType ?? "Blog Endpoint"}
                      </span>
                      {blogTagsInput
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .slice(0, 3)
                        .map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-ink-muted"
                          >
                            #{tag}
                          </span>
                        ))}
                    </div>
                    <h4 className="mt-2 font-display text-base font-bold leading-snug text-ink">
                      {title || "Untitled Blog Article"}
                    </h4>
                    {blogExcerpt && (
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {blogExcerpt}
                      </p>
                    )}
                    <div className="mt-3 line-clamp-6 whitespace-pre-line border-t border-border pt-2.5 text-xs leading-relaxed text-ink-secondary">
                      {htmlToPlainText(currentCaption) ||
                        "Write your article body in the rich text editor on the left..."}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-surface-elevated/40 text-center">
              <div className="px-2 py-2">
                <div className="font-mono text-[11px] font-semibold text-ink">
                  {selectedMedia?.aspect}
                </div>
                <div className="text-[10px] text-ink-muted">Aspect</div>
              </div>
              <div className="px-2 py-2">
                <div className="font-mono text-[11px] font-semibold text-status-live">
                  Presigned OK
                </div>
                <div className="text-[10px] text-ink-muted">Neon Storage</div>
              </div>
              <div className="px-2 py-2">
                <div className="font-mono text-[11px] font-semibold text-accent-hover">
                  CF Workflow
                </div>
                <div className="text-[10px] text-ink-muted">Auto-retry 3×</div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-elevated/60 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <CheckCircle2 className="h-4 w-4 text-status-live" />
            <span>
              {selectedAccountIds.length === 0 ? (
                "Connect a channel first to schedule or publish"
              ) : (
                <>
                  Targeting{" "}
                  <strong className="font-semibold text-ink">
                    {selectedAccountIds.length}{" "}
                    {selectedAccountIds.length === 1 ? "channel" : "channels"}
                  </strong>{" "}
                  via Cloudflare Workflow
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {editingPost && onDeletePost && (
              <button
                type="button"
                disabled={Boolean(submittingMode)}
                onClick={() => setConfirmAction("delete")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-yt/35 bg-yt-soft px-3.5 py-2 text-xs font-semibold text-yt hover:bg-yt hover:text-white disabled:opacity-50"
              >
                {submittingMode === "delete" && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {submittingMode === "delete" ? "Deleting..." : "Delete"}
              </button>
            )}
            <button
              type="button"
              disabled={
                Boolean(submittingMode) ||
                editingPost?.source === "external_sync"
              }
              onClick={() => setConfirmAction("draft")}
              title={
                isLinkedInArticle
                  ? `Save this article on the calendar (${dateKey} · ${timeSlot}) as a draft to copy & paste into LinkedIn later`
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                isLinkedInArticle
                  ? "border-accent/45 bg-accent-soft text-accent-hover hover:bg-accent hover:text-white"
                  : "border-border bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              {submittingMode === "draft" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isLinkedInArticle ? (
                <Bookmark className="h-3.5 w-3.5" />
              ) : null}
              {submittingMode === "draft"
                ? "Saving..."
                : isLinkedInArticle
                  ? "Save draft on calendar"
                  : "Save draft"}
            </button>
            <button
              type="button"
              disabled={
                Boolean(submittingMode) ||
                overLimit ||
                selectedAccountIds.length === 0 ||
                editingPost?.source === "external_sync"
              }
              onClick={() => setConfirmAction("now")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50"
            >
              {submittingMode === "now" && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {submittingMode === "now" ? "Publishing..." : "Publish now"}
            </button>
            <button
              type="button"
              disabled={
                Boolean(submittingMode) ||
                overLimit ||
                selectedAccountIds.length === 0 ||
                editingPost?.source === "external_sync"
              }
              onClick={() => setConfirmAction("schedule")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              {submittingMode === "schedule" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarClock className="h-3.5 w-3.5" />
              )}
              {submittingMode === "schedule"
                ? "Scheduling..."
                : editingPost
                  ? "Update schedule"
                  : "Schedule post"}
            </button>
          </div>
        </footer>

        {/* Action Confirmation Dialog */}
        {confirmAction && (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm post action"
            onClick={() => !submittingMode && setConfirmAction(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-2xl"
            >
              <div className="border-b border-border bg-surface-elevated/60 px-5 py-4">
                <h3 className="font-display text-sm font-bold text-ink">
                  {confirmAction === "delete"
                    ? "Delete this post?"
                    : confirmAction === "now"
                      ? "Publish immediately?"
                      : confirmAction === "draft"
                        ? isLinkedInArticle
                          ? "Save article draft on calendar?"
                          : "Save post as draft?"
                        : editingPost
                          ? "Update scheduled post?"
                          : "Confirm schedule?"}
                </h3>
              </div>

              <div className="space-y-3 p-5 text-xs leading-relaxed text-ink-secondary">
                {confirmAction === "delete" ? (
                  <p>
                    This will permanently delete{" "}
                    <strong className="font-semibold text-ink">
                      {title || editingPost?.title || "this post"}
                    </strong>{" "}
                    from Social Bird. If it is scheduled in YouTube Studio, it
                    will also be removed from YouTube.
                  </p>
                ) : confirmAction === "now" ? (
                  <p>
                    This will publish{" "}
                    <strong className="font-semibold text-ink">
                      {title || "this post"}
                    </strong>{" "}
                    live right away across{" "}
                    <strong className="font-semibold text-ink">
                      {selectedAccounts.length}{" "}
                      {selectedAccounts.length === 1 ? "channel" : "channels"}
                    </strong>
                    .
                  </p>
                ) : confirmAction === "draft" ? (
                  <p>
                    Save{" "}
                    <strong className="font-semibold text-ink">
                      {title || "this post"}
                    </strong>{" "}
                    as a draft on{" "}
                    <strong className="font-mono font-semibold text-ink">
                      {dateKey} · {timeSlot}
                    </strong>{" "}
                    without triggering any publishing workflow.
                  </p>
                ) : (
                  <p>
                    {editingPost ? "Update schedule for " : "Schedule "}
                    <strong className="font-semibold text-ink">
                      {title || "this post"}
                    </strong>{" "}
                    for{" "}
                    <strong className="font-mono font-semibold text-ink">
                      {dateKey} at {timeSlot}
                    </strong>{" "}
                    on{" "}
                    <strong className="font-semibold text-ink">
                      {selectedAccounts.length}{" "}
                      {selectedAccounts.length === 1 ? "channel" : "channels"}
                    </strong>
                    ?
                  </p>
                )}

                {confirmAction !== "delete" && selectedAccounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-canvas p-2.5">
                    {selectedAccounts.map((acc) => (
                      <span
                        key={acc.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-2 py-1 text-[11px] font-medium text-ink"
                      >
                        <PlatformIcon
                          platform={acc.platform}
                          className={`h-3 w-3 ${PLATFORM_META[acc.platform].colorClass}`}
                        />
                        {acc.name}
                        <span className="font-mono text-[10px] text-ink-muted">
                          ({formatByPlatform[acc.platform]})
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border bg-surface-elevated/40 px-5 py-3.5">
                <button
                  type="button"
                  disabled={Boolean(submittingMode)}
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(submittingMode)}
                  onClick={async () => {
                    const action = confirmAction;
                    if (action === "delete") {
                      await handleDelete();
                    } else {
                      await handleAction(action);
                    }
                    setConfirmAction(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                    confirmAction === "delete"
                      ? "bg-yt hover:bg-yt/90"
                      : confirmAction === "now"
                        ? "bg-emerald-500 hover:bg-emerald-600"
                        : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  {submittingMode && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {confirmAction === "delete"
                    ? "Yes, delete"
                    : confirmAction === "now"
                      ? "Yes, publish now"
                      : confirmAction === "draft"
                        ? "Yes, save draft"
                        : editingPost
                          ? "Yes, update schedule"
                          : "Yes, schedule post"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>

    {/* Animated Full-Width Docked Bottom Bar when Minimized */}
    <div
      role="region"
      aria-label="Minimized Post Composer Bar"
      aria-hidden={!minimized}
      className={`fixed inset-x-0 bottom-0 z-50 border-t border-accent/45 bg-surface-elevated/95 shadow-[0_-10px_36px_rgba(0,0,0,0.55)] backdrop-blur-md transition-all duration-300 ease-out ${
        minimized
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-full opacity-0"
      }`}
    >
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-3 text-left"
        >
          {/* Selected Accounts Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedAccounts.map((acc) => {
              const meta = PLATFORM_META[acc.platform];
              return (
                <span
                  key={acc.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-canvas py-0.5 pr-2.5 pl-1 text-[11px] font-medium text-ink"
                >
                  <ChannelAvatar
                    src={acc.avatarUrl}
                    initials={acc.avatarInitials}
                    alt={acc.name}
                    className="h-4.5 w-4.5"
                    fallbackClassName={`${meta.barClass} text-[9px] font-bold text-white`}
                  />
                  <span className="max-w-[110px] truncate">{acc.name}</span>
                </span>
              );
            })}
          </div>

          <span className="hidden h-4 w-px bg-border-strong sm:inline-block" />

          {/* Post Title / Snippet */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-hover">
                {editingPost ? "EDITING" : "DRAFT"}
              </span>
              <span className="truncate text-xs font-semibold text-ink">
                {title.trim() || activeCaptionSnippet || "Untitled post"}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-ink-muted">
              <span>
                {selectedPlatforms
                  .map((p) => formatByPlatform[p])
                  .join(" · ")}
              </span>
              {selectedMedia && selectedMedia.id !== "placeholder" && (
                <>
                  <span>·</span>
                  <span className="inline-flex max-w-[180px] items-center gap-1 truncate text-ink-secondary">
                    <Paperclip className="h-2.5 w-2.5 shrink-0" />
                    {selectedMedia.name}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-accent-hover">
                <CalendarClock className="h-2.5 w-2.5" />
                {dateKey} {timeSlot}
              </span>
            </div>
          </div>
        </button>

        {/* Bar Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Resume
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close composer"
            aria-label="Close composer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-canvas text-ink-muted transition-colors hover:border-yt/40 hover:text-yt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </>
  );
}
