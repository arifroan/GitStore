import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { AVATAR_MAX_BYTES, COVER_MAX_BYTES } from '../lib/profileRoutes';

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}

const PREVIEW_SIZE = 240;
const OUTPUT_SIZE = 220;

export async function validateMediaWithServer(
  kind: 'avatar' | 'cover',
  dataUrl: string
): Promise<{ valid: boolean; error?: string }> {
  try {
    const res = await fetch('/api/profile/validate-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, dataUrl }),
    });
    const data = (await res.json()) as { valid?: boolean; error?: string };
    if (!res.ok || !data.valid) {
      return { valid: false, error: data.error || 'Media validation failed.' };
    }
    return { valid: true };
  } catch {
    // Allow local client-validated fallback if offline/transient
    return { valid: true };
  }
}

/**
 * Compresses an uploaded cover banner file onto a 1200x320 canvas into WebP/JPEG within size limits.
 */
export async function processCoverImageFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Cover image must be under 6 MB before optimization.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const targetW = 1200;
    const targetH = 320;
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');

    const scale = Math.max(targetW / img.width, targetH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    for (const quality of [0.82, 0.72, 0.6, 0.48]) {
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp') && webp.length <= COVER_MAX_BYTES) {
        return webp;
      }
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.length <= COVER_MAX_BYTES) {
        return jpeg;
      }
    }

    throw new Error('Cover image could not be compressed below 180 KB. Try a simpler image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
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

  useEffect(() => {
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
      const outCanvas = document.createElement('canvas');
      outCanvas.width = OUTPUT_SIZE;
      outCanvas.height = OUTPUT_SIZE;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const ratio = OUTPUT_SIZE / PREVIEW_SIZE;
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

      let chosen: string | null = null;
      for (const quality of [0.85, 0.74, 0.62, 0.5]) {
        const webp = outCanvas.toDataURL('image/webp', quality);
        if (webp.startsWith('data:image/webp') && webp.length <= AVATAR_MAX_BYTES) {
          chosen = webp;
          break;
        }
        const jpeg = outCanvas.toDataURL('image/jpeg', quality);
        if (jpeg.length <= AVATAR_MAX_BYTES) {
          chosen = jpeg;
          break;
        }
      }

      if (!chosen) {
        throw new Error('Could not optimize avatar under 72 KB. Try zooming or using another image.');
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
              Drag to reposition and adjust zoom. Saved as optimized square WebP/JPEG.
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

          {error && (
            <p className="mt-3 text-xs text-rose-600 dark:text-rose-400 text-center">{error}</p>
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
