// Draws one graphic: the background photo in its window, the talk's type layer on top,
// then the event details. Positions and type sizes live in layout.json so every format
// keeps the slot that was left empty for them.

import layout from "./layout.json";

export type FormatId = keyof typeof layout.formats;
export type Details = { date: string; time: string; venue: string; host: string };
type Crop = [number, number, number, number];
export type Background = {
  id: string;
  label: string;
  url: URL;
  grade: boolean;
  focus?: [number, number];
  zoom?: number;
  crops?: Partial<Record<string, Crop>>;
};
type Box = { x: number; y: number; w: number; h: number };

const FAMILY = '"Open Sans", sans-serif';
const font = (weight: number, size: number) => `${weight} ${size}px ${FAMILY}`;

function spacedWidth(ctx: CanvasRenderingContext2D, s: string, spacing: number) {
  let w = 0;
  for (const ch of s) w += ctx.measureText(ch).width + spacing;
  return s ? w - spacing : 0;
}

function drawSpaced(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, spacing: number) {
  if (!spacing) return ctx.fillText(s, x, y);
  for (const ch of s) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + spacing;
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, spacing = 0) {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || spacedWidth(ctx, next, spacing) <= maxWidth) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

type Block = {
  weight: number;
  size: number;
  minSize?: number;
  spacing?: number;
  lineHeight?: number;
  maxLines?: number;
};

// Fits text into maxLines at the largest size that fits, down to minSize; past that the
// last line is cut with an ellipsis.
function fit(ctx: CanvasRenderingContext2D, text: string, b: Block, maxWidth: number) {
  const spacing = b.spacing ?? 0;
  const maxLines = b.maxLines ?? 1;
  const min = b.minSize ?? b.size;
  let size = b.size;
  let lines: string[];
  for (;;) {
    ctx.font = font(b.weight, size);
    lines = wrap(ctx, text, maxWidth, spacing);
    const fits = lines.length <= maxLines && lines.every((l) => spacedWidth(ctx, l, spacing) <= maxWidth);
    if (fits || size <= min) break;
    size -= 1;
  }
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last && spacedWidth(ctx, last + "…", spacing) > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = last.trimEnd() + "…";
  }
  return { size, lines };
}

export function formatWhen(date: string, time: string) {
  const parts: string[] = [];
  if (date) {
    const [y, m, d] = date.split("-").map(Number);
    const day = new Date(y, m - 1, d);
    if (!Number.isNaN(day.getTime())) {
      parts.push(day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }));
    }
  }
  if (time) {
    const [h, min] = time.split(":").map(Number);
    if (!Number.isNaN(h)) {
      const h12 = h % 12 || 12;
      const ampm = h < 12 ? "AM" : "PM";
      parts.push(min ? `${h12}:${String(min).padStart(2, "0")} ${ampm}` : `${h12} ${ampm}`);
    }
  }
  return parts.join(" · ");
}

// The same warm grade the original graphics used (PIL: brightness 1.22, colour 0.72,
// multiply by #ffd6aa, contrast 1.08 around the mean grey, brightness 0.92), so any photo
// dropped into backgrounds/ sits in the palette.
export function gradePhoto(src: ImageBitmap): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const p = img.data;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  const grey = (r: number, g: number, b: number) => (r * 299 + g * 587 + b * 114) / 1000;
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) {
    let r = clamp(p[i] * 1.22), g = clamp(p[i + 1] * 1.22), b = clamp(p[i + 2] * 1.22);
    const l = grey(r, g, b);
    r = clamp(l + (r - l) * 0.72);
    g = clamp(l + (g - l) * 0.72);
    b = clamp(l + (b - l) * 0.72);
    g = clamp((g * 214) / 255);
    b = clamp((b * 170) / 255);
    p[i] = r;
    p[i + 1] = g;
    p[i + 2] = b;
    sum += grey(r, g, b);
  }
  const mean = Math.round(sum / (p.length / 4));
  for (let i = 0; i < p.length; i += 4) {
    for (let k = 0; k < 3; k++) p[i + k] = clamp(clamp(mean + (p[i + k] - mean) * 1.08) * 0.92);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Source rectangle that fills the photo window: the largest piece of the crop (or of the
// whole photo) with the window's shape, centred on the crop or the focus point. A zoom
// above 1 then tightens it around the focus point, which stays put in the window.
export function cover(w: number, h: number, box: Box, bg: Background, id: FormatId): Crop {
  const crop = bg.crops?.[id];
  let rx = 0, ry = 0, rw = w, rh = h, fx: number, fy: number;
  if (crop) {
    [rx, ry, rw, rh] = [crop[0] * w, crop[1] * h, (crop[2] - crop[0]) * w, (crop[3] - crop[1]) * h];
    [fx, fy] = [rx + rw / 2, ry + rh / 2];
  } else {
    const [px, py] = bg.focus ?? [0.5, 0.4];
    [fx, fy] = [px * w, py * h];
  }
  const ratio = box.w / box.h;
  let [cw, ch] = rw / rh > ratio ? [rh * ratio, rh] : [rw, rw / ratio];
  let sx = Math.min(Math.max(fx - cw / 2, rx), rx + rw - cw);
  let sy = Math.min(Math.max(fy - ch / 2, ry), ry + rh - ch);
  const z = bg.zoom ?? 1;
  if (z > 1) {
    const [ax, ay] = bg.focus ? [bg.focus[0] * w, bg.focus[1] * h] : [sx + cw / 2, sy + ch / 2];
    const [cx, cy] = [Math.min(Math.max(ax, sx), sx + cw), Math.min(Math.max(ay, sy), sy + ch)];
    [sx, sy, cw, ch] = [cx - (cx - sx) / z, cy - (cy - sy) / z, cw / z, ch / z];
  }
  return [sx, sy, cw, ch];
}

export type Photo = { bg: Background; image: CanvasImageSource & { width: number; height: number } };

export function draw(canvas: HTMLCanvasElement, layer: ImageBitmap, photo: Photo | null, id: FormatId, d: Details) {
  const f = layout.formats[id];
  const t = layout.type;
  const c = layout.colors;
  canvas.width = f.w;
  canvas.height = f.h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = layout.background;
  ctx.fillRect(0, 0, f.w, f.h);
  if (photo) {
    const b = f.photo;
    const [sx, sy, sw, sh] = cover(photo.image.width, photo.image.height, b, photo.bg, id);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo.image, sx, sy, sw, sh, b.x, b.y, b.w, b.h);
  }
  ctx.drawImage(layer, 0, 0, f.w, f.h);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const x = f.x;
  let y = f.baseline;

  const when = formatWhen(d.date, d.time).toUpperCase();
  if (when) {
    const { size, lines } = fit(ctx, when, t.date, f.maxWidth);
    ctx.font = font(t.date.weight, size);
    ctx.fillStyle = c.date;
    drawSpaced(ctx, lines[0], x, y, t.date.spacing);
    y += layout.gaps.afterDate;
  }

  const venue = d.venue.trim().replace(/\s+/g, " ");
  if (venue) {
    const { size, lines } = fit(ctx, venue, t.venue, f.maxWidth);
    ctx.font = font(t.venue.weight, size);
    ctx.fillStyle = c.venue;
    lines.forEach((line, i) => {
      ctx.fillText(line, x, y);
      if (i < lines.length - 1) y += Math.round(size * t.venue.lineHeight);
    });
    y += layout.gaps.afterVenue;
  }

  const host = d.host.trim().replace(/\s+/g, " ");
  if (host) {
    const { size, lines } = fit(ctx, `Hosted by ${host}`, t.host, f.maxWidth);
    ctx.font = font(t.host.weight, size);
    ctx.fillStyle = c.host;
    lines.forEach((line, i) => {
      drawSpaced(ctx, line, x, y, t.host.spacing);
      if (i < lines.length - 1) y += Math.round(size * t.host.lineHeight);
    });
  }
}
