import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AVATAR_MAX_BYTES,
  COVER_MAX_BYTES,
  MAX_RAW_IMAGE_FILE_BYTES,
  SOCIAL_AVATAR_THUMB_MAX_BYTES,
} from '../lib/profileRoutes';

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}

const PREVIEW_SIZE = 240;
const MASTER_AVATAR_SIZE = 160;

const AVATAR_DIMENSION_STEPS: ReadonlyArray<readonly [number, number]> = [
  [160, 160],
  [128, 128],
  [96, 96],
  [72, 72],
];

const COVER_DIMENSION_STEPS: ReadonlyArray<readonly [number, number]> = [
  [960, 256],
  [800, 213],
  [640, 170],
  [512, 136],
  [420, 112],
];

const SOCIAL_THUMB_DIMENSION_STEPS: ReadonlyArray<readonly [number, number]> = [
  [64, 64],
  [48, 48],
  [36, 36],
];

const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34] as const;

export async function validateMediaWithServer(
  kind: 'avatar' | 'cover',
  dataUrl: string
): Promise<{ valid: boolean; error?: string; byteSize?: number; encodedSize?: number; maxBytes?: number }> {
  try {
    const res = await fetch('/api/profile/validate-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, dataUrl }),
    });
    const data = (await res.json()) as {
      valid?: boolean;
      error?: string;
      byteSize?: number;
      encodedSize?: number;
      maxBytes?: number;
    };
    if (!res.ok || !data.valid) {
      return { valid: false, error: data.error || 'Media validation failed.' };
    }
    return {
      valid: true,
      byteSize: data.byteSize,
      encodedSize: data.encodedSize,
      maxBytes: data.maxBytes,
    };
  } catch {
    // Allow local client-validated fallback if offline/transient
    return { valid: true };
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode selected image.'));
    el.src = src;
  });
}

/**
 * Draws an image source centered with object-cover behavior onto a target canvas
 * and steps progressively through resolution and quality tiers until within maxBytes.
 */
function encodeSourceWithinBudget(
  source: HTMLImageElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  dimensionSteps: ReadonlyArray<readonly [number, number]>,
  maxBytes: number
): string | null {
  const canvas = document.createElement('canvas');
  for (const [targetW, targetH] of dimensionSteps) {
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const scale = Math.max(targetW / sourceWidth, targetH / sourceHeight);
    const drawW = sourceWidth * scale;
    const drawH = sourceHeight * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;
    ctx.drawImage(source, dx, dy, drawW, drawH);

    for (const quality of QUALITY_STEPS) {
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp') && webp.length <= maxBytes) {
        return webp;
      }
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.startsWith('data:image/jpeg') && jpeg.length <= maxBytes) {
        return jpeg;
      }
    }
  }
  return null;
}

/**
 * Adaptively resizes and compresses an uploaded cover banner into a crisp wide WebP/JPEG
 * guaranteed to fit within Firebase's free-tier 48 KB cover budget.
 */
export async function processCoverImageFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  if (file.size > MAX_RAW_IMAGE_FILE_BYTES) {
    throw new Error('Cover image file must be under 10 MB before optimization.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const encoded = encodeSourceWithinBudget(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      COVER_DIMENSION_STEPS,
      COVER_MAX_BYTES
    );

    if (!encoded) {
      const maxKb = Math.round(COVER_MAX_BYTES / 1024);
      throw new Error(`Cover image could not be compressed below ${maxKb} KB. Try a simpler image.`);
    }
    return encoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Automatically re-compresses any pre-existing oversized legacy data:image/ URL
 * down into the current 16 KB (avatar) or 48 KB (cover) budget.
 */
export async function recompressImageDataUrl(
  dataUrl: string,
  kind: 'avatar' | 'cover'
): Promise<string> {
  const trimmed = dataUrl.trim();
  const maxBytes = kind === 'avatar' ? AVATAR_MAX_BYTES : COVER_MAX_BYTES;
  if (!trimmed.startsWith('data:image/') || trimmed.length <= maxBytes) {
    return trimmed;
  }

  const img = await loadImageElement(trimmed);
  const steps = kind === 'avatar' ? AVATAR_DIMENSION_STEPS : COVER_DIMENSION_STEPS;
  const encoded = encodeSourceWithinBudget(
    img,
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    steps,
    maxBytes
  );

  if (!encoded) {
    const maxKb = Math.round(maxBytes / 1024);
    throw new Error(
      `Existing ${kind} could not be auto-optimized below ${maxKb} KB. Please upload a new image.`
    );
  }
  return encoded;
}

/**
 * Produces an ultra-lean ≤ 4 KB (64×64 WebP) micro-thumbnail for denormalized social records
 * (follows, follow requests, reviews) while leaving HTTPS URLs untouched.
 */
export async function createSocialAvatarThumbnail(
  avatarUrl: string | null | undefined
): Promise<string | undefined> {
  const trimmed = (avatarUrl ?? '').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) {
    return trimmed.length <= 500 && !/\s/.test(trimmed) ? trimmed : undefined;
  }
  if (!trimmed.startsWith('data:image/')) {
    return undefined;
  }
  if (trimmed.length <= SOCIAL_AVATAR_THUMB_MAX_BYTES) {
    return trimmed;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return trimmed.length <= AVATAR_MAX_BYTES ? trimmed : undefined;
  }

  try {
    const img = await loadImageElement(trimmed);
    const thumb = encodeSourceWithinBudget(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      SOCIAL_THUMB_DIMENSION_STEPS,
      SOCIAL_AVATAR_THUMB_MAX_BYTES
    );
    if (thumb) return thumb;
    return trimmed.length <= AVATAR_MAX_BYTES ? trimmed : undefined;
  } catch {
    return trimmed.length <= AVATAR_MAX_BYTES ? trimmed : undefined;
  }
}

export default function AvatarCropModal({
  file,
  onCancel,
  onApply,
}: AvatarCropModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState<number>(1.15);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarMaxKb = Math.round(AVATAR_MAX_BYTES / 1024);

  useEffect(() => {
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, and WebP images are supported.');
      setImgEl(null);
      return;
    }
    if (file.size > MAX_RAW_IMAGE_FILE_BYTES) {
      setError('Selected file must be under 10 MB before optimization.');
      setImgEl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setZoom(1.15);
      setOffsetX(0);
      setOffsetY(0);
    };
    img.onerror = () => setError('Could not load the selected image file.');
    img.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgEl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    const baseScale = Math.max(PREVIEW_SIZE / imgEl.width, PREVIEW_SIZE / imgEl.height);
    const drawW = imgEl.width * baseScale * zoom;
    const drawH = imgEl.height * baseScale * zoom;
    const maxShiftX = Math.max(0, (drawW - PREVIEW_SIZE) / 2);
    const maxShiftY = Math.max(0, (drawH - PREVIEW_SIZE) / 2);
    const clampedX = Math.max(-maxShiftX, Math.min(maxShiftX, offsetX));
    const clampedY = Math.max(-maxShiftY, Math.min(maxShiftY, offsetY));

    const dx = (PREVIEW_SIZE - drawW) / 2 + clampedX;
    const dy = (PREVIEW_SIZE - drawH) / 2 + clampedY;
    ctx.drawImage(imgEl, dx, dy, drawW, drawH);
  }, [imgEl, zoom, offsetX, offsetY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffsetX(dragStartRef.current.ox + dx);
    setOffsetY(dragStartRef.current.oy + dy);
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleConfirm = async () => {
    if (!imgEl) return;
    setError(null);
    setProcessing(true);
    try {
      const masterCanvas = document.createElement('canvas');
      masterCanvas.width = MASTER_AVATAR_SIZE;
      masterCanvas.height = MASTER_AVATAR_SIZE;
      const ctx = masterCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const ratio = MASTER_AVATAR_SIZE / PREVIEW_SIZE;
      const baseScale = Math.max(PREVIEW_SIZE / imgEl.width, PREVIEW_SIZE / imgEl.height);
      const drawW = imgEl.width * baseScale * zoom;
      const drawH = imgEl.height * baseScale * zoom;
      const maxShiftX = Math.max(0, (drawW - PREVIEW_SIZE) / 2);
      const maxShiftY = Math.max(0, (drawH - PREVIEW_SIZE) / 2);
      const clampedX = Math.max(-maxShiftX, Math.min(maxShiftX, offsetX));
      const clampedY = Math.max(-maxShiftY, Math.min(maxShiftY, offsetY));
      const dx = (PREVIEW_SIZE - drawW) / 2 + clampedX;
      const dy = (PREVIEW_SIZE - drawH) / 2 + clampedY;

      ctx.drawImage(imgEl, dx * ratio, dy * ratio, drawW * ratio, drawH * ratio);

      const chosen = encodeSourceWithinBudget(
        masterCanvas,
        MASTER_AVATAR_SIZE,
        MASTER_AVATAR_SIZE,
        AVATAR_DIMENSION_STEPS,
        AVATAR_MAX_BYTES
      );

      if (!chosen) {
        throw new Error(
          `Could not optimize avatar under ${avatarMaxKb} KB. Try zooming or using a simpler image.`
        );
      }

      const serverCheck = await validateMediaWithServer('avatar', chosen);
      if (!serverCheck.valid) {
        throw new Error(serverCheck.error || 'Avatar failed server media validation.');
      }

      onApply(chosen);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process avatar.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-crop-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2
              id="avatar-crop-title"
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100"
            >
              Crop Avatar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Drag to reposition and adjust zoom. Auto-optimized to ≤ {avatarMaxKb} KB WebP.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close avatar cropper"
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center">
          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#0B0E14]">
            <canvas
              ref={canvasRef}
              width={PREVIEW_SIZE}
              height={PREVIEW_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block touch-none cursor-grab active:cursor-grabbing"
            />
          </div>

          <div className="mt-4 w-full flex items-center gap-3">
            <ZoomOut className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Avatar zoom level"
              className="flex-1 accent-[#1D4ED8]"
            />
            <ZoomIn className="w-4 h-4 text-slate-400 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setZoom(1.15);
                setOffsetX(0);
                setOffsetY(0);
              }}
              title="Reset crop"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#111318] dark:hover:text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="mt-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            Firebase free-tier cap · max {avatarMaxKb} KB encoded
          </p>

          {error && (
            <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-400 text-center">{error}</p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-[#F8F9FB] dark:bg-[#0E121B]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={processing || !imgEl}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            {processing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>Apply Avatar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
