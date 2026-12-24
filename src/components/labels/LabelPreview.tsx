"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, LoadingIndicator } from "@/components/ui";
import { apiFetch } from "@/lib/api-client";

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}

function renderInto<V>(canvas: HTMLCanvasElement, viewport: V) {
  return { canvas, canvasContext: canvas.getContext("2d")!, viewport };
}

// Scale of the drawing used to measure the label, and the paper kept around it, in PDF points.
const PROBE = 2;
const MARGIN = 2;

/** The part of the page with anything printed on it, in PDF points. */
function printedArea(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 245) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return { x: 0, y: 0, width: width / PROBE, height: height / PROBE };
  return { x: left / PROBE, y: top / PROBE, width: (right + 1 - left) / PROBE, height: (bottom + 1 - top) / PROBE };
}

/** Draws a one-page label PDF scaled to fit the space available, so it never needs scrolling. */
export function LabelPreview({ url, title, onRatio }: { url: string; title: string; onRatio: (ratio: number) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let task: { destroy: () => Promise<void> } | undefined;
    setState("loading");
    setRatio(null);

    (async () => {
      try {
        const [pdfjs, res] = await Promise.all([import("pdfjs-dist"), apiFetch(url, { cache: "no-store", signal: abort.signal })]);
        if (!res.ok) throw new Error(`Label request failed (${res.status})`);
        const data = new Uint8Array(await res.arrayBuffer());
        if (abort.signal.aborted) return;

        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loading = pdfjs.getDocument({ data, verbosity: 0, isEvalSupported: false });
        task = loading;
        const page = await (await loading.promise).getPage(1);

        // A quick small drawing finds the printed area, so blank paper does not shrink the label.
        const probe = page.getViewport({ scale: PROBE });
        const draft = newCanvas(probe.width, probe.height);
        await page.render(renderInto(draft, probe)).promise;
        const area = printedArea(draft);

        // Drawn at twice the size it is shown, so small print and barcodes stay sharp.
        const canvas = canvasRef.current;
        if (abort.signal.aborted || !canvas) return;
        const paper = { width: area.width + MARGIN * 2, height: area.height + MARGIN * 2 };
        const fit = Math.min(canvas.clientWidth / paper.width, canvas.clientHeight / paper.height);
        const scale = Math.min(Math.max(fit * 2, 1), 4);
        const viewport = page.getViewport({ scale, offsetX: (MARGIN - area.x) * scale, offsetY: (MARGIN - area.y) * scale });
        const drawing = newCanvas(paper.width * scale, paper.height * scale);
        await page.render(renderInto(drawing, viewport)).promise;

        // Meesho leaves the right border out of the top half, so the outer border is completed here.
        const pen = drawing.getContext("2d")!;
        const line = 2 * scale;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.lineWidth = line;
        pen.strokeStyle = "#000";
        pen.strokeRect(MARGIN * scale + line / 2, MARGIN * scale + line / 2, area.width * scale - line, area.height * scale - line);

        if (abort.signal.aborted) return;
        canvas.width = drawing.width;
        canvas.height = drawing.height;
        canvas.getContext("2d")!.drawImage(drawing, 0, 0);
        setRatio(drawing.width / drawing.height);
        onRatio(drawing.width / drawing.height);
        setState("ready");
      } catch (error) {
        if (abort.signal.aborted) return;
        console.error("Label Preview Error:", error);
        setState("error");
      }
    })();

    return () => {
      abort.abort();
      task?.destroy().catch(() => {});
    };
  }, [url, onRatio]);

  return (
    <div className={`relative min-h-0 bg-surface ${ratio ? "" : "h-[90dvh]"}`} style={ratio ? { aspectRatio: ratio } : undefined}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={title}
        className={`absolute inset-0 h-full w-full object-contain p-2 ${state === "ready" ? "" : "invisible"}`}
      />
      {state === "loading" && <LoadingIndicator label="Loading label..." />}
      {state === "error" && (
        <div className="p-5">
          <Alert tone="negative" title="Preview not available">The label could not be shown here. Use Open or Download PDF instead.</Alert>
        </div>
      )}
    </div>
  );
}
