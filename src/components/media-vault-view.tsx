"use client";

import { useMemo, useRef, useState } from "react";
import {
  UploadCloud,
  Film,
  Image as ImageIcon,
  FileText,
  ArrowRight,
  ArrowUpDown,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Trash2,
  Search,
  Pencil,
  Check,
  X,
} from "lucide-react";
import { formatShortDate, type MediaAsset } from "@/lib/types";

type MediaSortOption =
  | "date_desc"
  | "date_asc"
  | "size_desc"
  | "size_asc"
  | "name_asc"
  | "name_desc";

const STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB Neon Object Storage free tier

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function parseSizeFallback(sizeStr: string): number {
  const m = sizeStr.trim().match(/^([\d.]+)\s*(B|KB|MB|GB)$/i);
  if (!m) return 0;
  const val = Number(m[1]);
  const unit = m[2].toUpperCase();
  if (unit === "GB") return val * 1024 * 1024 * 1024;
  if (unit === "MB") return val * 1024 * 1024;
  if (unit === "KB") return val * 1024;
  return val;
}

interface MediaVaultViewProps {
  assets: MediaAsset[];
  onUploadSuccess: (asset: MediaAsset) => void;
  onUploadError: (message: string) => void;
  onUseInComposer: (assetId: string) => void;
  onRenameAsset: (assetId: string, newName: string) => Promise<void> | void;
  onDeleteAsset: (assetId: string) => Promise<void> | void;
  onEmptyStorage: () => Promise<void> | void;
}

export function MediaVaultView({
  assets,
  onUploadSuccess,
  onUploadError,
  onUseInComposer,
  onRenameAsset,
  onDeleteAsset,
  onEmptyStorage,
}: MediaVaultViewProps) {
  const [filter, setFilter] = useState<"all" | "video" | "image" | "pdf">("all");
  const [sortBy, setSortBy] = useState<MediaSortOption>("date_desc");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function startRename(asset: MediaAsset) {
    setEditingId(asset.id);
    setEditingName(asset.name);
  }

  function cancelRename() {
    setEditingId(null);
    setEditingName("");
  }

  async function submitRename(assetId: string) {
    const trimmed = editingName.trim();
    if (!trimmed || renamingId) return;
    const current = assets.find((a) => a.id === assetId);
    if (current && current.name === trimmed) {
      cancelRename();
      return;
    }
    setRenamingId(assetId);
    try {
      await onRenameAsset(assetId, trimmed);
      cancelRename();
    } finally {
      setRenamingId(null);
    }
  }

  async function handleDeleteSingle(assetId: string) {
    if (deletingId || emptying) return;
    setDeletingId(assetId);
    try {
      await onDeleteAsset(assetId);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleConfirmEmpty() {
    if (emptying) return;
    setEmptying(true);
    try {
      await onEmptyStorage();
      setConfirmEmpty(false);
    } finally {
      setEmptying(false);
    }
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = assets.filter((a) => {
      if (filter !== "all" && a.type !== filter) return false;
      if (q) {
        const hay = `${a.name} ${a.tag} ${a.type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const getBytes = (a: MediaAsset) =>
      a.sizeBytes ?? parseSizeFallback(a.size);
    const getTime = (a: MediaAsset) => {
      const t = new Date(a.uploadedAt).getTime();
      return Number.isNaN(t) ? 0 : t;
    };

    return list.sort((a, b) => {
      switch (sortBy) {
        case "date_asc":
          return getTime(a) - getTime(b);
        case "size_desc":
          return getBytes(b) - getBytes(a);
        case "size_asc":
          return getBytes(a) - getBytes(b);
        case "name_asc":
          return a.name.localeCompare(b.name, undefined, { numeric: true });
        case "name_desc":
          return b.name.localeCompare(a.name, undefined, { numeric: true });
        case "date_desc":
        default:
          return getTime(b) - getTime(a);
      }
    });
  }, [assets, filter, sortBy, search]);

  const storageStats = useMemo(() => {
    const usedBytes = assets.reduce(
      (sum, a) => sum + (a.sizeBytes ?? parseSizeFallback(a.size)),
      0
    );
    const pct = Math.min(100, (usedBytes / STORAGE_QUOTA_BYTES) * 100);
    return {
      usedBytes,
      usedLabel: formatBytes(usedBytes),
      totalLabel: "1 GB",
      pct,
    };
  }, [assets]);

  async function uploadFiles(files: File[]) {
    const accepted = files.filter(
      (f) =>
        f.type.startsWith("image/") ||
        f.type.startsWith("video/") ||
        f.type === "application/pdf" ||
        /\.(mp4|mov|webm|png|jpe?g|webp|gif|pdf)$/i.test(f.name)
    );
    if (accepted.length === 0) {
      onUploadError("Drop images, videos (MP4/MOV/WebM), or PDF files.");
      return;
    }

    setUploading(true);
    try {
      for (let i = 0; i < accepted.length; i++) {
        const file = accepted[i];
        setUploadProgress(
          accepted.length > 1
            ? `Uploading ${i + 1}/${accepted.length}: ${file.name}`
            : `Uploading ${file.name}...`
        );

        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          onUploadError(data.error || `Upload failed for ${file.name}`);
          continue;
        }
        onUploadSuccess(data.asset);
      }
    } catch (err) {
      onUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    await uploadFiles(files);
  }

  function handleDragEnter(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDraggingOver(true);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingOver(false);
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      await uploadFiles(dropped);
    }
  }

  const barColor =
    storageStats.pct >= 90
      ? "bg-yt"
      : storageStats.pct >= 70
        ? "bg-status-queue"
        : "bg-accent";

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-col gap-5"
    >
      {/* Full-Vault Drag Overlay */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-canvas/75 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-accent bg-surface px-10 py-8 shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent-hover ring-1 ring-accent/40">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="font-display text-sm font-semibold text-ink">
              Drop files to upload to Neon Object Storage
            </p>
            <p className="text-xs text-ink-muted">
              Supports videos, images, and LinkedIn PDF carousels (up to 50 MB each)
            </p>
          </div>
        </div>
      )}

      {/* Top Row: Direct-to-Neon Drag & Drop Upload Zone + Storage Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
        <div
          onClick={() => !uploading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !uploading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-start justify-between gap-4 rounded-xl border border-dashed p-5 transition-colors sm:flex-row sm:items-center ${
            isDraggingOver
              ? "border-accent bg-accent-soft/20"
              : "border-border-strong bg-surface hover:border-accent/60 hover:bg-surface-elevated/60"
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-hover ring-1 ring-accent/30">
              {uploading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <UploadCloud className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {uploadProgress ?? "Drag & drop files or click to upload"}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Upload videos, images, thumbnails, or LinkedIn PDFs directly to
                your private <code className="font-mono text-ink">media</code>{" "}
                bucket in Neon Object Storage.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            disabled={uploading}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            {uploading ? "Uploading..." : "Upload media"}
          </button>
        </div>

        {/* Neon Object Storage Usage Card */}
        <div className="flex flex-col justify-between rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <HardDrive className="h-3.5 w-3.5 text-accent-hover" />
              Neon Storage
            </span>
            <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
              {assets.length} {assets.length === 1 ? "file" : "files"}
            </span>
          </div>

          <div className="mt-3">
            <div className="flex items-baseline justify-between font-mono text-[11px]">
              <span className="font-semibold text-ink">
                {storageStats.usedLabel}
              </span>
              <span className="text-ink-muted">
                of {storageStats.totalLabel} ({storageStats.pct.toFixed(1)}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-canvas ring-1 ring-border">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                style={{
                  width: `${Math.max(storageStats.usedBytes > 0 ? 2 : 0, storageStats.pct)}%`,
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] text-ink-muted">
                Bucket: <span className="text-ink-secondary">media</span> · Neon S3
              </p>

              {assets.length > 0 &&
                (confirmEmpty ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={emptying}
                      onClick={() => setConfirmEmpty(false)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={emptying}
                      onClick={handleConfirmEmpty}
                      className="inline-flex items-center gap-1 rounded bg-yt px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-yt/90 disabled:opacity-60"
                    >
                      {emptying ? (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      ) : null}
                      {emptying ? "Emptying..." : "Confirm"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEmpty(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink-muted transition-colors hover:text-yt"
                  >
                    <Trash2 className="h-3 w-3" />
                    Empty storage
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Filter, Search, Sort & Grid/List View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All assets" },
              { id: "video", label: "Videos" },
              { id: "image", label: "Images" },
              { id: "pdf", label: "PDF Carousels" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? "bg-accent text-white"
                  : "border border-border bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name..."
              className="w-40 rounded-lg border border-border bg-surface py-1.5 pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:w-48"
            />
          </div>

          <label className="relative flex items-center">
            <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-muted" />
            <select
              aria-label="Sort media assets"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as MediaSortOption)}
              className="appearance-none rounded-lg border border-border bg-surface py-1.5 pr-3 pl-8 text-xs font-medium text-ink focus:border-accent focus:outline-none"
            >
              <option value="date_desc">Upload date: Newest</option>
              <option value="date_asc">Upload date: Oldest</option>
              <option value="size_desc">Size: Largest</option>
              <option value="size_asc">Size: Smallest</option>
              <option value="name_asc">Name: A–Z</option>
              <option value="name_desc">Name: Z–A</option>
            </select>
          </label>

          <div className="inline-flex rounded-lg border border-border bg-surface-elevated p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "grid"
                  ? "bg-accent text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-accent text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {/* Asset Grid, List, or Empty State */}
      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-14 text-center">
          <UploadCloud className="h-8 w-8 text-ink-muted" />
          <h4 className="mt-3 text-sm font-semibold text-ink">
            No media assets yet
          </h4>
          <p className="mt-1 max-w-sm text-xs text-ink-muted">
            Drag and drop your first image, video, or PDF carousel anywhere here
            to store it in Neon Object Storage.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            Choose a file
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((asset) => (
            <article
              key={asset.id}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-border-strong"
            >
              <div
                className="relative flex aspect-[16/9] items-center justify-center overflow-hidden bg-black text-white"
                style={
                  !asset.previewUrl
                    ? {
                        background: `linear-gradient(135deg, ${asset.accentFrom}, ${asset.accentTo})`,
                      }
                    : undefined
                }
              >
                {asset.type === "video" && asset.previewUrl ? (
                  <video
                    src={asset.previewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-contain bg-black"
                  />
                ) : asset.type === "image" && asset.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={asset.previewUrl}
                    alt={asset.name}
                    className="h-full w-full object-cover"
                  />
                ) : asset.type === "video" ? (
                  <Film className="h-7 w-7 opacity-90" />
                ) : asset.type === "pdf" ? (
                  <FileText className="h-7 w-7 opacity-90" />
                ) : (
                  <ImageIcon className="h-7 w-7 opacity-90" />
                )}
                <span className="pointer-events-none absolute top-2.5 left-2.5 rounded bg-black/65 px-2 py-0.5 font-mono text-[10px] font-medium">
                  {asset.aspect}
                </span>
                {(asset.duration || asset.slides) && (
                  <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] font-medium">
                    {asset.duration ?? `${asset.slides} slides`}
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-3.5">
                <div>
                  {editingId === asset.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitRename(asset.id);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") cancelRename();
                        }}
                        maxLength={160}
                        className="min-w-0 flex-1 rounded-md border border-accent bg-canvas px-2 py-1 text-xs font-medium text-ink focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={renamingId === asset.id || !editingName.trim()}
                        title="Save name"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-50"
                      >
                        {renamingId === asset.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        title="Cancel"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-canvas text-ink-muted hover:text-ink"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </form>
                  ) : (
                    <div
                      className="truncate text-xs font-semibold text-ink"
                      title={asset.name}
                    >
                      {asset.name}
                    </div>
                  )}
                  <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-ink-muted">
                    <span>{asset.tag}</span>
                    <span>
                      {formatShortDate(asset.uploadedAt) || asset.uploadedAt}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                  <span className="font-mono text-[11px] text-ink-muted">
                    {asset.size}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={renamingId === asset.id || emptying}
                      onClick={() => startRename(asset)}
                      title={`Rename ${asset.name}`}
                      aria-label={`Rename ${asset.name}`}
                      className="inline-flex items-center justify-center rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {confirmDeleteId === asset.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === asset.id}
                          onClick={async () => {
                            await handleDeleteSingle(asset.id);
                            setConfirmDeleteId(null);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-yt px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-yt/90 disabled:opacity-50"
                        >
                          {deletingId === asset.id && (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          )}
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={deletingId === asset.id || emptying}
                        onClick={() => setConfirmDeleteId(asset.id)}
                        title={`Delete ${asset.name}`}
                        aria-label={`Delete ${asset.name}`}
                        className="inline-flex items-center justify-center rounded-md p-1 text-ink-muted transition-colors hover:bg-yt/15 hover:text-yt disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onUseInComposer(asset.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-accent-hover hover:underline"
                    >
                      Compose
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="hidden grid-cols-[minmax(0,1fr)_110px_90px_110px_164px] items-center gap-3 border-b border-border bg-surface-elevated/60 px-4 py-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted sm:grid">
            <span>File</span>
            <span>Type</span>
            <span>Size</span>
            <span>Uploaded</span>
            <span className="text-right">Actions</span>
          </div>

          <div className="divide-y divide-border">
            {visible.map((asset) => (
              <div
                key={asset.id}
                className="flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-surface-elevated/45 sm:grid sm:grid-cols-[minmax(0,1fr)_110px_90px_110px_164px] sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg text-white"
                    style={{
                      background: `linear-gradient(135deg, ${asset.accentFrom}, ${asset.accentTo})`,
                    }}
                  >
                    {asset.type === "image" && asset.previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={asset.previewUrl}
                        alt={asset.name}
                        className="h-full w-full object-cover"
                      />
                    ) : asset.type === "video" ? (
                      <Film className="h-4 w-4 opacity-90" />
                    ) : asset.type === "pdf" ? (
                      <FileText className="h-4 w-4 opacity-90" />
                    ) : (
                      <ImageIcon className="h-4 w-4 opacity-90" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {editingId === asset.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitRename(asset.id);
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") cancelRename();
                          }}
                          maxLength={160}
                          className="min-w-0 flex-1 rounded-md border border-accent bg-canvas px-2 py-1 text-xs font-medium text-ink focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={
                            renamingId === asset.id || !editingName.trim()
                          }
                          title="Save name"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-50"
                        >
                          {renamingId === asset.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Check className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          title="Cancel"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-canvas text-ink-muted hover:text-ink"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <div
                        className="truncate text-xs font-semibold text-ink"
                        title={asset.name}
                      >
                        {asset.name}
                      </div>
                    )}
                    <div className="font-mono text-[10px] text-ink-muted">
                      {asset.aspect}
                      {asset.duration ? ` · ${asset.duration}` : ""}
                    </div>
                  </div>
                </div>

                <span className="inline-flex w-fit items-center gap-1 rounded bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-medium text-ink-secondary">
                  {asset.tag}
                </span>

                <span className="font-mono text-xs text-ink-secondary">
                  {asset.size}
                </span>

                <span className="font-mono text-[11px] text-ink-muted">
                  {formatShortDate(asset.uploadedAt) || asset.uploadedAt}
                </span>

                <div className="flex items-center gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    disabled={renamingId === asset.id || emptying}
                    onClick={() => startRename(asset)}
                    title={`Rename ${asset.name}`}
                    aria-label={`Rename ${asset.name}`}
                    className="inline-flex items-center justify-center rounded-md border border-border bg-canvas p-1.5 text-ink-muted transition-colors hover:border-accent/40 hover:bg-surface-elevated hover:text-ink disabled:opacity-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {confirmDeleteId === asset.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === asset.id}
                        onClick={async () => {
                          await handleDeleteSingle(asset.id);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-yt px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-yt/90 disabled:opacity-50"
                      >
                        {deletingId === asset.id && (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        )}
                        Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={deletingId === asset.id || emptying}
                      onClick={() => setConfirmDeleteId(asset.id)}
                      title={`Delete ${asset.name}`}
                      aria-label={`Delete ${asset.name}`}
                      className="inline-flex items-center justify-center rounded-md border border-border bg-canvas p-1.5 text-ink-muted transition-colors hover:border-yt/40 hover:bg-yt/15 hover:text-yt disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUseInComposer(asset.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-accent/35 bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-hover transition-colors hover:bg-accent hover:text-white"
                  >
                    Compose
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
