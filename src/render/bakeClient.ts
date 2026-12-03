// Runs chart bakes in a Web Worker (src/render/bake.worker.ts → public/workers/bake.js) so the page never
// stalls: the 2× zoom bake is up to 3072² pixels. Falls back to the time-sliced
// bake on the main thread when workers or OffscreenCanvas are unavailable.

import { bakeChartAsync, bakeLandMask, drawSummitLabels, type SummitLabel } from "./chart";

export interface BakedChart {
  chart: HTMLCanvasElement;
  sea: CanvasImageSource & { width: number; height: number };
}

let worker: Worker | null = null;
let workerBroken = false;
let seq = 0;
const pending = new Map<number, (r: { chart?: ImageBitmap; sea?: ImageBitmap; labels?: SummitLabel[]; error?: string }) => void>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return null;
  if (!worker) {
    try {
      // bundled by scripts/build-worker.mjs (predev / prebuild)
      worker = new Worker("/workers/bake.js");
      worker.onmessage = (e) => {
        const cb = pending.get(e.data.id);
        pending.delete(e.data.id);
        cb?.(e.data);
      };
      worker.onerror = () => {
        workerBroken = true;
        for (const cb of pending.values()) cb({ error: "worker failed" });
        pending.clear();
      };
    } catch {
      workerBroken = true;
      return null;
    }
  }
  return worker;
}

let mask: HTMLCanvasElement | null = null;
function mainThread(size: number): { promise: Promise<BakedChart>; cancel: () => void } {
  const job = bakeChartAsync(size, 8);
  return {
    cancel: job.cancel,
    promise: job.promise.then((chart) => {
      const sea = document.createElement("canvas");
      sea.width = sea.height = chart.width;
      const sx = sea.getContext("2d")!;
      sx.drawImage(chart, 0, 0);
      sx.globalCompositeOperation = "destination-out";
      sx.drawImage((mask ??= bakeLandMask(1024) as HTMLCanvasElement), 0, 0, chart.width, chart.width);
      return { chart, sea };
    }),
  };
}

export function bakeOffThread(size: number): { promise: Promise<BakedChart>; cancel: () => void } {
  const w = getWorker();
  if (!w) return mainThread(size);
  const id = ++seq;
  let cancelled = false;
  let fallback: { cancel: () => void } | null = null;
  const promise = new Promise<BakedChart>((resolve) => {
    pending.set(id, (r) => {
      if (cancelled) return;
      if (r.error || !r.chart || !r.sea) {
        workerBroken = true;
        const m = mainThread(size);
        fallback = m;
        m.promise.then(resolve);
        return;
      }
      // the summit heights need the page font: draw them over the worker's bitmap
      const chart = document.createElement("canvas");
      chart.width = chart.height = size;
      const cx = chart.getContext("2d")!;
      cx.drawImage(r.chart, 0, 0);
      r.chart.close();
      drawSummitLabels(cx, r.labels ?? [], size);
      resolve({ chart, sea: r.sea });
    });
    w.postMessage({ id, size });
  });
  return {
    promise,
    cancel: () => {
      cancelled = true;
      pending.delete(id);
      fallback?.cancel();
    },
  };
}
