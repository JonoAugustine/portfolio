# [Portfolio of Jonathan Augustine](https://jonoaugustine.com)

Source for [jonoaugustine.com](https://jonoaugustine.com),
showcasing my competence in full-stack software development.
I occassionally update this with new projects or refactors
for fun.

## Stack

- Parcel bundler
- Sass for styling
- Animate.css for animations
- GitHub Pages hosting

## Development

```sh
pnpm install
pnpm dev
```

Install the commit hook once per clone (it blocks AI attribution in commit messages; see `CLAUDE.md`):

```sh
.hooks/setup
```

## Build

```sh
pnpm build
```

## CV content

The Experience and Skills sections, the contact panel in the section nav and
the footer's email and phone are generated, not hand-written.
`scripts/render-cv.mjs` fills the HTML between the `<!-- cv:* -->` markers in
`src/index.html` from two files:

- `src/data/cv.json`: exported from `cv.md` in the private career-ops-data
  repo by `node scripts/cv-export.mjs --portfolio ../portfolio`. Do not edit
  it by hand; edit `cv.md` and re-export.
- `src/data/cv-site.json`: site-only presentation, keyed by company name:
  a one-line `gist` and `stack` tags per role, plus `order` (companies pinned
  first), `open` (roles expanded on load), `visibleRoles` (shown before
  "Show earlier roles") and `links` (text auto-linked in bullets).

The downloadable CV, `src/images/JonoAugustineResume.pdf` (served at
`/images/JonoAugustineResume.pdf`), is the curated two-page CV that career-ops
renders in the jono design, not an export of `cv.json`. It is linked from the
contact panel, the desktop nav, the Experience heading and the footer.
`src/data/cv-pdf.json` records the `cv.json` and PDF it was made from; copy a
new PDF in with `node scripts/cv-export.mjs --portfolio ../portfolio --pdf
<file>` from career-ops-data, which rewrites that record.

`pnpm dev` re-renders on start; `pnpm render-cv` re-renders on demand.
`pnpm build` runs the render with `--check` and fails if `index.html` is out
of date with those files, or if `cv.json` or the PDF changed since
`cv-pdf.json` was written, so stale CV content cannot deploy.

## Blackwater talk media kit

`/talks/blackwater/` is an unlisted page where hosts add a date, time, venue and
host club to the talk's promo graphics, pick a background photo, and download
them (one PNG per format, or all of them as a zip). It is not linked from the
homepage and is marked `noindex`.

Each graphic is drawn in the browser from three parts:

- **Background photo**: every image in `src/talks/blackwater/backgrounds/`
  (`.jpg`, `.png`, `.webp`) is offered as a choice, in file name order; the first
  is the default. Add or delete files to change them. `backgrounds.json` in the
  same folder can give a photo a label, a `focus` point to keep in frame, a `zoom`
  to crop in around that point, or exact `crops` per format, as fractions of the
  photo. The page applies the talk's warm grade to every photo. Keep them around
  2400px on the long side.
- **Type layer**: a transparent PNG per format in `src/talks/blackwater/layers/`
  (`square.png`, `portrait.png`, `4x3.png`, `16x9.png`) with the talk's title,
  wash and leaves, and a see-through window where the photo shows. Extra PNGs
  named after a format, like `square-leaves.png`, become alternate styles for that
  size, with a style picker on its card; their labels are under `styles` in
  `layout.json`.
- **Event details**: the text the host types, placed per `layout.json`.

Everything in both folders is public on GitHub and on the site.
`scripts/gen-kit.mjs` runs before every dev and build and wires the backgrounds
and layers into the page; the build fails if a format's layer is missing. If
Parcel errors after you remove a style, delete `site/.parcel-cache` and build
again.

Overlay positions, type sizes and each format's photo window are in
`src/talks/blackwater/layout.json`.

## License

Licensed under the
[GNU General Public License version 3](https://opensource.org/licenses/GPL-3.0).

Copyright (C) 2026 Jonathan Augustine.
