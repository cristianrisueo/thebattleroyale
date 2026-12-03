// Chart bake off the main thread: the survey chart and its sea-over (land punched
// out) are baked on OffscreenCanvas and handed back as ImageBitmaps. Summit
// heights are drawn on the page, which has the font.

import { bakeChartCore, bakeLandMask } from "./chart";

let mask: OffscreenCanvas | null = null;

self.onmessage = (e: MessageEvent<{ id: number; size: number }>) => {
  const { id, size } = e.data;
  try {
    const { canvas, labels } = bakeChartCore(size);
    mask ??= bakeLandMask(1024) as OffscreenCanvas;
    const sea = new OffscreenCanvas(size, size);
    const sx = sea.getContext("2d")!;
    sx.drawImage(canvas, 0, 0);
    sx.globalCompositeOperation = "destination-out";
    sx.drawImage(mask, 0, 0, size, size);
    const chart = (canvas as OffscreenCanvas).transferToImageBitmap();
    const seaBmp = sea.transferToImageBitmap();
    (self as unknown as Worker).postMessage({ id, chart, sea: seaBmp, labels }, [chart, seaBmp]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
