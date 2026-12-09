import layout from "./layout.json";
import { backgrounds, layerFiles } from "./generated";
import { draw, gradePhoto, type Background, type Details, type FormatId, type Photo } from "./overlay";
import { makeZip } from "./zip";

const ORDER = Object.keys(layout.formats) as FormatId[];
const STYLE_LABELS: Record<string, string> = layout.styles;

// A style is a type layer for one format: "square" is the classic square,
// "square-leaves" another look for the same size.
const formatOf = (style: string) => ORDER.find((f) => style === f || style.startsWith(`${f}-`));
const styleLabel = (style: string) => STYLE_LABELS[style] ?? style;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loadMsg = $<HTMLParagraphElement>("load-msg");
const kit = $<HTMLElement>("kit");
const details = $<HTMLFormElement>("details");
const bgPicker = $<HTMLFieldSetElement>("bg-picker");
const bgOptions = $<HTMLDivElement>("bg-options");
const previews = $<HTMLDivElement>("previews");
const allBtn = $<HTMLButtonElement>("download-all");
const allMsg = $<HTMLSpanElement>("all-msg");

const layers = new Map<string, ImageBitmap>();
const cards = new Map<FormatId, { canvas: HTMLCanvasElement; style: string }>();
const graded = new Map<string, Promise<Photo>>();
let photo: Photo | null = null;

function stylesFor() {
  const byFormat = new Map<FormatId, string[]>();
  const known = Object.keys(STYLE_LABELS);
  const ids = Object.keys(layerFiles).sort((a, b) => {
    const [ia, ib] = [known.indexOf(a), known.indexOf(b)];
    return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || a.localeCompare(b);
  });
  for (const id of ids) {
    const f = formatOf(id);
    if (!f) continue;
    const list = byFormat.get(f) ?? [];
    if (id === f) list.unshift(id);
    else list.push(id);
    byFormat.set(f, list);
  }
  return byFormat;
}

async function loadLayers(ids: string[]) {
  await Promise.all(
    ids.map(async (id) => {
      const res = await fetch(layerFiles[id]);
      if (!res.ok) throw new Error(`fetch ${id}: ${res.status}`);
      layers.set(id, await createImageBitmap(await res.blob()));
    }),
  );
}

function loadPhoto(bg: Background) {
  let p = graded.get(bg.id);
  if (!p) {
    p = (async () => {
      const res = await fetch(bg.url);
      if (!res.ok) throw new Error(`fetch ${bg.id}: ${res.status}`);
      const bitmap = await createImageBitmap(await res.blob());
      return { bg, image: bg.grade ? gradePhoto(bitmap) : bitmap };
    })();
    p.catch(() => graded.delete(bg.id));
    graded.set(bg.id, p);
  }
  return p;
}

function readDetails(): Details {
  const f = new FormData(details);
  const get = (k: string) => String(f.get(k) ?? "");
  return { date: get("date"), time: get("time"), venue: get("venue"), host: get("host") };
}

function fileName(id: FormatId, style: string, d: Details) {
  const f = layout.formats[id];
  return `blackwater-talk-${style}-${f.w}x${f.h}${d.date ? `-${d.date}` : ""}.png`;
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob"))), "image/png"));

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Phones get the share sheet (Save Image, AirDrop, Messages); everything else downloads.
async function deliver(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
    }
  }
  saveBlob(blob, name);
}

function buildBackgrounds() {
  bgOptions.replaceChildren();
  bgPicker.hidden = backgrounds.length < 2;
  backgrounds.forEach((bg, i) => {
    const label = document.createElement("label");
    label.className = "bg-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "background";
    input.value = bg.id;
    input.checked = i === 0;
    const img = document.createElement("img");
    img.src = bg.url.href;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    const text = document.createElement("span");
    text.textContent = bg.label;
    label.append(input, img, text);
    bgOptions.append(label);
  });
}

async function chooseBackground(id: string) {
  const bg = backgrounds.find((b) => b.id === id);
  if (!bg) return;
  bgPicker.setAttribute("aria-busy", "true");
  try {
    const p = await loadPhoto(bg);
    // Ignore a slow load if another photo was picked meanwhile.
    if ((bgOptions.querySelector("input:checked") as HTMLInputElement | null)?.value === id) {
      photo = p;
      render();
    }
  } catch {
    allMsg.textContent = `Couldn't load the ${bg.label} photo.`;
  } finally {
    bgPicker.removeAttribute("aria-busy");
  }
}

function buildPreviews(styles: Map<FormatId, string[]>) {
  previews.replaceChildren();
  cards.clear();
  for (const id of ORDER) {
    const list = styles.get(id);
    if (!list?.length) continue;
    const f = layout.formats[id];
    const card = document.createElement("figure");
    card.className = "preview";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-label", `${f.label} graphic preview`);
    const meta = document.createElement("figcaption");
    meta.className = "meta";
    const name = document.createElement("span");
    name.innerHTML = `<strong>${f.label}</strong> <span class="size">${f.w} × ${f.h}</span>`;
    meta.append(name);
    const entry = { canvas, style: list[0] };
    if (list.length > 1) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `${f.label} style`);
      for (const s of list) select.add(new Option(styleLabel(s), s));
      select.addEventListener("change", () => {
        entry.style = select.value;
        render();
      });
      meta.append(select);
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost";
    btn.textContent = "Download PNG";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await deliver(await toBlob(canvas), fileName(id, entry.style, readDetails()));
      } finally {
        btn.disabled = false;
      }
    });
    meta.append(btn);
    card.append(canvas, meta);
    previews.append(card);
    cards.set(id, entry);
  }
}

let frame = 0;
function render() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const d = readDetails();
    for (const [id, { canvas, style }] of cards) draw(canvas, layers.get(style)!, photo, id, d);
  });
}

async function downloadAll() {
  allBtn.disabled = true;
  allMsg.textContent = "Building zip…";
  try {
    const d = readDetails();
    const entries = await Promise.all(
      [...cards].map(async ([id, { canvas, style }]) => ({
        name: fileName(id, style, d),
        data: new Uint8Array(await (await toBlob(canvas)).arrayBuffer()),
      })),
    );
    saveBlob(makeZip(entries), `blackwater-talk-media-kit${d.date ? `-${d.date}` : ""}.zip`);
    allMsg.textContent = "";
  } catch {
    allMsg.textContent = "Couldn't build the zip. Try the single downloads.";
  } finally {
    allBtn.disabled = false;
  }
}

async function open() {
  const styles = stylesFor();
  const ids = ORDER.flatMap((f) => styles.get(f) ?? []);
  if (!ids.length) throw new Error("no graphics");
  const first = backgrounds[0] ? loadPhoto(backgrounds[0]) : null;
  await loadLayers(ids);
  await Promise.all([document.fonts.load('400 27px "Open Sans"'), document.fonts.load('600 28px "Open Sans"')]);
  photo = first ? await first.catch(() => null) : null;
  loadMsg.hidden = true;
  kit.hidden = false;
  buildBackgrounds();
  buildPreviews(styles);
  render();
  details.addEventListener("input", render);
  bgOptions.addEventListener("change", (e) => chooseBackground((e.target as HTMLInputElement).value));
  allBtn.addEventListener("click", downloadAll);
}

open().catch(() => {
  loadMsg.textContent = "Couldn't load the graphics. Reload the page to try again.";
});
