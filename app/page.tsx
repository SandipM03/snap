"use client";
import NextImage from "next/image";


import { useEffect, useRef, useState } from "react";

type FilterName = "none" | "grayscale" | "sepia" | "contrast" | "invert" | "blur";

function applyFilterToCtx(ctx: CanvasRenderingContext2D, filter: FilterName) {
  const map: Record<FilterName, string> = {
    none: "none",
    grayscale: "grayscale(1)",
    sepia: "sepia(1)",
    contrast: "contrast(1.5)",
    invert: "invert(1)",
    blur: "blur(2px)",
  };
  // Using canvas filter property for simple effects
  // Note: blur uses CSS-like filter via canvas context
  // For broader support, more advanced per-pixel processing could be added.
  (ctx as unknown as { filter?: string }).filter = map[filter];
}

export default function Home() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [rows, setRows] = useState(2);
  const [cols, setCols] = useState(2);
  const [filters, setFilters] = useState<FilterName[]>([]);
  const [snaps, setSnaps] = useState<string[]>([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const [countdown, setCountdown] = useState<number>(20);
  const [finalDataUrl, setFinalDataUrl] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        setStreamError(msg || "Unable to access camera");
      }
    };
    init();
    const v = videoRef.current;
    return () => {
      const tracks = (v?.srcObject as MediaStream | null)?.getTracks() ?? [];
      tracks.forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    // Ensure filters match grid size
    const total = rows * cols;
    setFilters((prev) => {
      const next = prev.slice(0, total);
      while (next.length < total) next.push("none");
      return next;
    });
  }, [rows, cols]);

  const totalSnapsNeeded = rows * cols;

  const startCapture = async () => {
    setFinalDataUrl(null);
    setSnaps([]);
    setIsCapturing(true);
    setCountdown(20);
    const start = Date.now();

    const tick = () => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const left = Math.max(0, 20 - elapsed);
      setCountdown(left);
    };
    const timer = setInterval(tick, 250);

    const captureNext = () => {
      if (!videoRef.current) return;
      const canvas = document.createElement("canvas");
      const vw = videoRef.current.videoWidth || 1280;
      const vh = videoRef.current.videoHeight || 720;
      canvas.width = vw;
      canvas.height = vh;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(videoRef.current, 0, 0, vw, vh);
      const url = canvas.toDataURL("image/jpeg", 0.92);
      setSnaps((prev) => (prev.length < totalSnapsNeeded ? [...prev, url] : prev));
    };

    // Evenly distribute captures within 20s window
    const intervalMs = Math.floor((20 * 1000) / totalSnapsNeeded);
    let captures = 0;
    const captureInterval = setInterval(() => {
      if (captures >= totalSnapsNeeded) {
        clearInterval(captureInterval);
        clearInterval(timer);
        setIsCapturing(false);
        return;
      }
      captureNext();
      captures += 1;
    }, Math.max(500, intervalMs));

    // Safety stop at 20s
    setTimeout(() => {
      clearInterval(captureInterval);
      clearInterval(timer);
      setIsCapturing(false);
    }, 20000 + 200);
  };

  const buildGrid = () => {
    if (snaps.length !== totalSnapsNeeded) return;
    const cellSize = 300; // base size per cell, final scales with cols/rows
    const outW = cols * cellSize;
    const outH = rows * cellSize;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const img = new Image();
        img.src = snaps[idx];
        const x = c * cellSize;
        const y = r * cellSize;
        const filter = filters[idx] ?? "none";
        img.onload = () => {
          applyFilterToCtx(ctx, filter);
          ctx.drawImage(img, x, y, cellSize, cellSize);
          // reset filter for subsequent draws
          (ctx as unknown as { filter?: string }).filter = "none";
          // After last image loads, set data URL
          if (idx === totalSnapsNeeded - 1) {
            setFinalDataUrl(canvas.toDataURL("image/png"));
          }
        };
      }
    }
  };

  const download = () => {
    if (!finalDataUrl) return;
    const a = document.createElement("a");
    a.href = finalDataUrl;
    a.download = "photo-grid.png";
    a.click();
  };

  const updateFilter = (index: number, value: FilterName) => {
    setFilters((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  useEffect(() => {
    // draw live preview of last snap
    if (!previewCanvasRef.current || snaps.length === 0) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = new Image();
    img.src = snaps[snaps.length - 1];
    img.onload = () => {
      const size = Math.min(canvas.width, canvas.height);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, size, size);
    };
  }, [snaps]);

  return (
    <main className="min-h-screen p-6 md:p-10">
      <h1 className="text-2xl md:text-3xl font-semibold mb-4">Snap Grid Builder</h1>
      {streamError && (
        <div className="text-red-600 mb-4">Camera error: {streamError}</div>
      )}
      <section className="grid md:grid-cols-2 gap-6">
        <div>
          <div className="aspect-video bg-black rounded-md overflow-hidden mb-3">
            <video ref={videoRef} className="w-full h-full object-contain" playsInline muted />
          </div>
          <div className="flex items-center gap-3 mb-3">
            <label className="flex items-center gap-2">Rows
              <input type="number" min={1} max={5} value={rows} onChange={(e) => setRows(parseInt(e.target.value || "1"))} className="input" />
            </label>
            <label className="flex items-center gap-2">Cols
              <input type="number" min={1} max={5} value={cols} onChange={(e) => setCols(parseInt(e.target.value || "1"))} className="input" />
            </label>
            <button disabled={isCapturing} onClick={startCapture} className="btn">
              {isCapturing ? `Capturing... ${countdown}s` : `Start 20s Capture (${totalSnapsNeeded})`}
            </button>
          </div>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 8 }}>
            {Array.from({ length: totalSnapsNeeded }).map((_, i) => (
              <div key={i} className="p-2 border rounded-md">
                <div className="text-xs mb-2">Cell {i + 1}</div>
                <select value={filters[i] ?? "none"} onChange={(e) => updateFilter(i, e.target.value as FilterName)} className="select w-full">
                  <option value="none">None</option>
                  <option value="grayscale">Grayscale</option>
                  <option value="sepia">Sepia</option>
                  <option value="contrast">Contrast</option>
                  <option value="invert">Invert</option>
                  <option value="blur">Blur</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-3">
            <canvas ref={previewCanvasRef} width={300} height={300} className="w-full max-w-sm border rounded" />
          </div>
          <div className="flex gap-3">
            <button onClick={buildGrid} disabled={snaps.length !== totalSnapsNeeded} className="btn">
              Build Grid
            </button>
            <button onClick={download} disabled={!finalDataUrl} className="btn-secondary">
              Download PNG
            </button>
          </div>
          {finalDataUrl && (
            <div className="mt-4">
              <NextImage src={finalDataUrl} alt="Final grid" className="border rounded-md max-w-full h-auto" width={cols * 300} height={rows * 300} unoptimized />
            </div>
          )}
          <div className="mt-4 text-sm opacity-70">
            Tip: Choose rows/cols, set filters per cell, then start capture. It will take evenly spaced snaps over 20 seconds.
          </div>
        </div>
      </section>
    </main>
  );
}
