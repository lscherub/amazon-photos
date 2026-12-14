"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ProductImage } from "@/types/asset-finder";
import { formatBytes } from "@/lib/image/processor";

interface ImageViewerModalProps {
  image: ProductImage;
  onClose: () => void;
}

export function ImageViewerModal({ image, onClose }: ImageViewerModalProps) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);

  const src = image.processedVariant?.dataUrl || image.originalDataUrl || image.sourceUrl || "";

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function clampScale(next: number) {
    return Math.min(5, Math.max(0.25, Number(next.toFixed(2))));
  }

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setScale((prev) => clampScale(prev + delta));
  }

  function handlePointerDown(e: React.PointerEvent) {
    if (scale <= 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  }

  function handlePointerUp() {
    setIsDragging(false);
  }

  function handleTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartScaleRef.current = scale;
    }
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      setScale(clampScale(pinchStartScaleRef.current * ratio));
    }
  }

  function handleTouchEnd() {
    pinchStartDistRef.current = null;
  }

  function resetFit() {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }

  function setActualSize() {
    setScale(2);
    setPan({ x: 0, y: 0 });
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 text-white">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{image.filename}</p>
          <p className="text-xs text-zinc-400">
            {image.width} × {image.height}px · {image.format.toUpperCase()} ·{" "}
            {formatBytes(image.sizeBytes)}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => clampScale(s - 0.25))}
            aria-label="Zoom out"
            className="rounded-lg border border-white/15 p-2 hover:bg-white/10"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-14 text-center text-xs tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => clampScale(s + 0.25))}
            aria-label="Zoom in"
            className="rounded-lg border border-white/15 p-2 hover:bg-white/10"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs hover:bg-white/10"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            Fit
          </button>
          <button
            type="button"
            onClick={setActualSize}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs hover:bg-white/10"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            100%
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="ml-2 rounded-lg border border-white/15 p-2 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Canvas Area */}
      <div
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`relative flex flex-1 items-center justify-center overflow-hidden select-none ${
          scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-default"
        }`}
      >
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={image.filename}
            draggable={false}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transition: isDragging ? "none" : "transform 120ms ease-out",
            }}
            className="max-h-[85vh] max-w-[90vw] object-contain"
          />
        )}
      </div>
    </div>
  );
}
