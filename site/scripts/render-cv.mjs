#!/usr/bin/env node
// Renders the CV sections of src/index.html from src/data/cv.json (exported
// from career-ops-data/cv.md) and src/data/cv-site.json (site-only extras).
//
// It replaces the HTML between <!-- cv:NAME --> and <!-- /cv:NAME --> markers,
// so the page stays static and readable without JavaScript. Runs before every
// dev and build; `--check` exits 1 if index.html is out of date instead.
//
// It also links the CV PDF (src/images/JonoAugustineResume.pdf, rendered by
// career-ops in the jono design) and checks src/data/cv-pdf.json, which
// records the cv.json and PDF it was made from. `--check` fails when either
// has changed since, so the downloadable CV cannot drift from the page.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const src = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const cv = JSON.parse(readFileSync(resolve(src, "data/cv.json"), "utf8"));
const site = JSON.parse(readFileSync(resolve(src, "data/cv-site.json"), "utf8"));
const htmlPath = resolve(src, "index.html");

// The CV PDF and its provenance record (written by career-ops-data's
// cv-export.mjs --pdf). PDF_HREF is relative to index.html. Parcel keeps the
// name of a file reached by <a href>, so the PDF ships at the stable URL
// /images/JonoAugustineResume.pdf.
const PDF_PATH = resolve(src, "images/JonoAugustineResume.pdf");
const PDF_HREF = "./images/JonoAugustineResume.pdf";
const PDF_RECORD = resolve(src, "data/cv-pdf.json");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// "2025-07" -> "Jul 2025"; "2022" -> "2022"; null -> "present"
const fmt = (d) => {
  if (d == null) return "present";
  const [y, m] = d.split("-");
  return m ? `${MON[Number(m) - 1]} ${y}` : y;
};
// "October 2019 - April 2020" -> "Oct 2019 – Apr 2020"
const fmtText = (s) =>
  s.replace(/\b([A-Z][a-z]+)\s+(\d{4})\b/g, (all, mo, y) => {
    const i = MONTHS.indexOf(mo.toLowerCase());
    return i < 0 ? all : `${MON[i]} ${y}`;
  }).replace(/\s+-\s+/g, " – ");

const linkify = (text) => {
  let out = esc(text);
  for (const [label, href] of Object.entries(site.links ?? {})) {
    out = out.split(esc(label)).join(`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`);
  }
  return out;
};

const pad = (n) => " ".repeat(n);
const block = (lines, n) => lines.map((l) => (l ? pad(n) + l : l)).join("\n");

function role(job, indent) {
  const extra = site.roles?.[job.company] ?? {};
  const open = (site.open ?? []).includes(job.company) ? " open" : "";
  const note = job.note ? ` <span class="aside">(${esc(job.note)})</span>` : "";
  const lines = [
    `<li>`,
    `  <details${open}>`,
    `    <summary>`,
    `      <span class="company">${esc(job.company)}${note}</span>`,
    `      <span class="dates">${fmt(job.firstStart)} – ${fmt(job.end)}</span>`,
    `      <span class="role">${esc(job.title)} <span class="where">· ${esc(job.location)}</span></span>`,
  ];
  if (extra.gist) lines.push(`      <span class="gist">${esc(extra.gist)}</span>`);
  lines.push(`    </summary>`);
  if (job.earlierTitles?.length) {
    const titles = job.earlierTitles.map((e) => `${esc(e.title)} (${fmt(e.start)} – ${fmt(e.end)})`).join("; ");
    lines.push(`    <p class="earlier-titles">Earlier: ${titles}</p>`);
  }
  lines.push(`    <ul>`);
  for (const b of job.bullets) lines.push(`      <li>${linkify(b)}</li>`);
  lines.push(`    </ul>`);
  if (extra.stack?.length) {
    lines.push(`    <p class="stack">${extra.stack.map((s) => `<span>${esc(s)}</span>`).join("")}</p>`);
  }
  lines.push(`  </details>`, `</li>`);
  return block(lines, indent);
}

function experience() {
  const order = site.order ?? [];
  const rank = (j) => { const i = order.indexOf(j.company); return i < 0 ? order.length : i; };
  // Pinned companies first, the rest in cv.md order (stable sort)
  const jobs = cv.experience.map((j, i) => ({ j, i })).sort((a, b) => rank(a.j) - rank(b.j) || a.i - b.i).map((x) => x.j);
  for (const j of jobs) if (!site.roles?.[j.company]) console.warn(`render-cv: no cv-site.json entry for "${j.company}"`);
  const visible = jobs.slice(0, site.visibleRoles ?? jobs.length);
  const rest = jobs.slice(visible.length);
  const out = [`<ol class="timeline">`, ...visible.map((j) => role(j, 2))];
  if (rest.length) {
    out.push(
      `  <li class="earlier">`,
      `    <details>`,
      `      <summary class="more">Show ${rest.length} earlier role${rest.length === 1 ? "" : "s"}</summary>`,
      `      <ol class="timeline">`,
      ...rest.map((j) => role(j, 8)),
      `      </ol>`,
      `    </details>`,
      `  </li>`,
    );
  }
  out.push(`</ol>`);
  return out.join("\n");
}

function skills() {
  const out = [`<dl class="skills">`];
  for (const s of cv.skills) out.push(`  <div><dt>${esc(s.group)}</dt><dd>${esc(s.items)}</dd></div>`);
  out.push(`</dl>`);
  const edu = cv.education.map((e) => esc([e.school, e.detail].filter(Boolean).join(", ")) + ` (${esc(fmtText(e.dates))})`).join(" · ");
  out.push(`<p class="education"><strong>Education</strong> ${edu}</p>`);
  return out.join("\n");
}

// Contact panel in the section nav: a link and a labeled copy button per row
function contact() {
  const { phone, email } = cv.contact;
  const row = (href, text, what) => [
    `<li>`,
    `  <a href="${esc(href)}">${esc(text)}</a>`,
    `  <button type="button" class="sn-copy" data-copy="${esc(text)}" data-what="${what}" aria-label="Copy ${what.toLowerCase()}">Copy</button>`,
    `</li>`,
  ];
  return [
    ...row(`mailto:${email}`, email, "Email"),
    ...row(`tel:${telHref(phone)}`, phone, "Phone"),
    `<li class="sn-contact-cv">`,
    `  <a href="${PDF_HREF}" download="${esc(pdfName)}">Download CV (PDF)</a>`,
    `</li>`,
  ].join("\n");
}

// Footer: the same details as plain links, visible without JavaScript
function footer() {
  const { phone, email } = cv.contact;
  return [
    `<a href="mailto:${esc(email)}">${esc(email)}</a>`,
    `<a href="tel:${esc(telHref(phone))}">${esc(phone)}</a>`,
    `<a href="${PDF_HREF}" download="${esc(pdfName)}">CV (PDF)</a>`,
  ].join("\n");
}

// Desktop nav: a compact CV button beside Contact (hidden on phones)
function pdfNav() {
  return [
    `<a class="sn-cv" href="${PDF_HREF}" download="${esc(pdfName)}" aria-label="Download CV (PDF)">`,
    `  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>`,
    `  <span>CV</span>`,
    `</a>`,
  ].join("\n");
}

// Under the Experience heading
function pdfLink() {
  return `<a href="${PDF_HREF}" download="${esc(pdfName)}">Download this CV as a PDF</a>`;
}

const telHref = (phone) => phone.replace(/[^+\d]/g, "");
// "Jonathan \"Jono\" Augustine" -> "Jonathan-Augustine-CV.pdf"
const pdfName = `${cv.name.replace(/\s*"[^"]*"\s*/g, " ").trim().replace(/\s+/g, "-")}-CV.pdf`;

const renderers = { contact, footer, "pdf-nav": pdfNav, "pdf-link": pdfLink, experience, skills };

let html = readFileSync(htmlPath, "utf8");
const before = html;
for (const [name, fn] of Object.entries(renderers)) {
  const re = new RegExp(`([ \\t]*)<!-- cv:${name} -->[\\s\\S]*?<!-- /cv:${name} -->`);
  const m = html.match(re);
  if (!m) throw new Error(`index.html is missing the <!-- cv:${name} --> markers`);
  const ind = m[1];
  const body = fn().split("\n").map((l) => (l ? ind + l : l)).join("\n");
  html = html.replace(re, () => `${ind}<!-- cv:${name} -->\n${body}\n${ind}<!-- /cv:${name} -->`);
}

// Is the PDF still the one recorded for this cv.json?
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
function pdfProblems() {
  if (!existsSync(PDF_PATH)) return ["src/images/JonoAugustineResume.pdf is missing"];
  if (!existsSync(PDF_RECORD)) return ["src/data/cv-pdf.json is missing"];
  const rec = JSON.parse(readFileSync(PDF_RECORD, "utf8"));
  const out = [];
  if (rec.cvJsonSha256 !== sha256(resolve(src, "data/cv.json"))) {
    out.push("cv.json changed since the CV PDF was made; re-render the general CV in career-ops and copy it in");
  }
  if (rec.pdfSha256 !== sha256(PDF_PATH)) {
    out.push("JonoAugustineResume.pdf does not match src/data/cv-pdf.json; copy it in with cv-export.mjs --pdf");
  }
  return out;
}
const pdfIssues = pdfProblems();
const pdfHint = "(career-ops-data: node scripts/cv-export.mjs --portfolio ../portfolio --pdf <rendered general CV>)";

if (process.argv.includes("--check")) {
  if (html !== before) { console.error("render-cv: index.html is out of date; run `node scripts/render-cv.mjs`"); process.exit(1); }
  if (pdfIssues.length) {
    for (const p of pdfIssues) console.error(`render-cv: ${p}`);
    console.error(`render-cv: ${pdfHint}`);
    process.exit(1);
  }
  console.log("render-cv: index.html is up to date");
} else if (html !== before) {
  writeFileSync(htmlPath, html);
  console.log("render-cv: updated index.html");
} else {
  console.log("render-cv: index.html already up to date");
}
// Outside --check (pnpm dev), a stale PDF only warns.
if (!process.argv.includes("--check")) for (const p of pdfIssues) console.warn(`render-cv: warning: ${p} ${pdfHint}`);
