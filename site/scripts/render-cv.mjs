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

// Profile buttons under the hero: Download CV (the one primary action),
// then GitHub, GitLab and LinkedIn. Brand marks are the single-color glyphs
// the old shields badges embedded; they take the button's text color.
const ICONS = {
  download: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" class="is-stroke"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>`,
  github: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>`,
  gitlab: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M23.956 13.587l-1.344-4.133a4549.814 4549.814 0 0 0-2.663-8.189.456.456 0 0 0-.87 0l-2.658 8.189H7.585L4.92 1.265a.456.456 0 0 0-.87 0A4549.814 4549.814 0 0 0 .044 13.587a.908.908 0 0 0 .336 1.02L12 23.054l11.62-8.447a.908.908 0 0 0 .336-1.02" /></svg>`,
  linkedin: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg>`,
};
const https = (u) => (/^https?:\/\//.test(u) ? u : `https://${u}`);
function profiles() {
  const ext = (href, icon, label) =>
    `<a class="profile-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${ICONS[icon]}<span>${label}</span></a>`;
  const out = [
    `<a class="profile-btn is-primary" href="${PDF_HREF}" download="${esc(pdfName)}">${ICONS.download}<span>Download CV</span></a>`,
    ext(https(cv.contact.github), "github", "GitHub"),
  ];
  if (site.profiles?.gitlab) out.push(ext(site.profiles.gitlab, "gitlab", "GitLab"));
  out.push(ext(https(cv.contact.linkedin.replace(/^(https?:\/\/)?(www\.)?/, "www.")), "linkedin", "LinkedIn"));
  return out.join("\n");
}

const telHref = (phone) => phone.replace(/[^+\d]/g, "");
// "Jonathan \"Jono\" Augustine" -> "Jonathan-Augustine-CV.pdf"
const pdfName = `${cv.name.replace(/\s*"[^"]*"\s*/g, " ").trim().replace(/\s+/g, "-")}-CV.pdf`;

const renderers = { contact, footer, "pdf-nav": pdfNav, "pdf-link": pdfLink, profiles, experience, skills };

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
