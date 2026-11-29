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

`pnpm dev` re-renders on start; `pnpm render-cv` re-renders on demand.
`pnpm build` runs the render with `--check` and fails if `index.html` is out
of date with those files, so stale CV content cannot deploy.

## License

Licensed under the
[GNU General Public License version 3](https://opensource.org/licenses/GPL-3.0).

Copyright (C) 2026 Jonathan Augustine.
