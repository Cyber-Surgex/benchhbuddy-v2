type Source = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
export type FrameMetrics = {
  resolution: string;
  processingLatencyMs: number;
  sharpnessScore: number;
  contrastRangeBefore: string;
  contrastRangeAfter: string;
  bytesSent: number;
};
export type ProcessedV1 = { dataUrl: string; metrics: FrameMetrics };
export type ProcessedV2 = { enhancedDataUrl: string; focusDataUrl: string; metrics: FrameMetrics };
function canvasFor(source: Source, maxWidth: number) {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!width || !height) throw new Error("Frame is not ready yet");
  // Bound both axes to prevent pathological portrait images from allocating enormous buffers.
  const scale = Math.min(1, maxWidth / width, maxWidth / height), w = Math.max(1,Math.round(width * scale)), h = Math.max(1,Math.round(height * scale));
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas, ctx, w, h };
}
function measureGray(data: Uint8ClampedArray, w: number, h: number) {
  const gray = new Float32Array(w * h);
  let min = 255, max = 0, edge = 0, edgeCount = 0;
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, y = 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
    gray[i] = y; min = Math.min(min, y); max = Math.max(max, y);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x) { edge += Math.abs(gray[i] - gray[i - 1]); edgeCount++; }
    if (y) { edge += Math.abs(gray[i] - gray[i - w]); edgeCount++; }
  }
  return { gray, min, max, sharpnessScore: edgeCount ? edge / edgeCount : 0 };
}
function bytesOf(dataUrl: string) { const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1); return Math.ceil(base64.length * 3 / 4); }
function range(min: number, max: number) { return `${Math.round(min)}–${Math.round(max)}`; }
function encodeJpeg(canvas:HTMLCanvasElement,quality:number){const url=canvas.toDataURL("image/jpeg",quality);if(!url.startsWith("data:image/jpeg;base64,"))throw new Error("JPEG encoding failed");return url;}

export function processForV1(source: Source): ProcessedV1 {
  const started = performance.now();
  const { canvas, ctx, w, h } = canvasFor(source, 640);
  const stats = measureGray(ctx.getImageData(0, 0, w, h).data, w, h);
  const dataUrl = encodeJpeg(canvas,0.65);
  return { dataUrl, metrics: { resolution:`${w} × ${h}`, processingLatencyMs:Math.round(performance.now()-started), sharpnessScore:Math.round(stats.sharpnessScore*100)/100, contrastRangeBefore:range(stats.min,stats.max), contrastRangeAfter:range(stats.min,stats.max), bytesSent:bytesOf(dataUrl) } };
}

export function processForV2(source: Source): ProcessedV2 {
  const started = performance.now();
  const { canvas, ctx, w, h } = canvasFor(source, 1280), image = ctx.getImageData(0, 0, w, h), data = image.data;
  const stats = measureGray(data, w, h), { gray, min, max } = stats;
  const out = new Uint8ClampedArray(data.length), stretch = max > min ? 255 / (max - min) * 1.22 : 1;
  let afterMin = 255, afterMax = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let sharpened = 5 * gray[i];
    if (x) sharpened -= gray[i - 1];
    if (x + 1 < w) sharpened -= gray[i + 1];
    if (y) sharpened -= gray[i - w];
    if (y + 1 < h) sharpened -= gray[i + w];
    sharpened = gray[i] + (sharpened - gray[i]) * 0.45;
    const normalized = Math.max(0, Math.min(255, (sharpened - min) * stretch));
    afterMin = Math.min(afterMin, normalized); afterMax = Math.max(afterMax, normalized);
    const p = i * 4; out[p] = out[p + 1] = out[p + 2] = normalized; out[p + 3] = 255;
  }
  image.data.set(out); ctx.putImageData(image, 0, 0);
  const cropW = Math.round(w * 0.72), cropH = Math.round(h * 0.72), cropX = Math.round((w - cropW) / 2), cropY = Math.round((h - cropH) / 2);
  const focus = document.createElement("canvas"); focus.width = Math.min(1280, Math.round(cropW * 1.35)); focus.height = Math.round(focus.width * cropH / cropW);
  const focusCtx = focus.getContext("2d"); if (!focusCtx) throw new Error("Canvas unavailable");
  focusCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, focus.width, focus.height);
  const enhancedDataUrl=encodeJpeg(canvas,0.9), focusDataUrl=encodeJpeg(focus,0.88);
  return { enhancedDataUrl, focusDataUrl, metrics:{resolution:`${w} × ${h}`,processingLatencyMs:Math.round(performance.now()-started),sharpnessScore:Math.round(stats.sharpnessScore*100)/100,contrastRangeBefore:range(min,max),contrastRangeAfter:range(afterMin,afterMax),bytesSent:bytesOf(enhancedDataUrl)+bytesOf(focusDataUrl)} };
}
