# CLAUDE.md

Source for jonoaugustine.com: a Parcel site in `site/`, deployed to GitHub Pages from `master` by `.github/workflows/deploy.yml`. The CV sections are generated; see "CV content" in `README.md`.

## Commits and pull requests

- No `Co-Authored-By` trailers and no references to Claude or Claude Code in commits or PRs.
- `.hooks/commit-msg` runs `scripts/check-no-claude-credit.sh` on each commit message. Trailers such as `Co-Authored-By:` and `Claude-Session:`, `claude.ai/code` links, and "Generated with Claude" lines all fail. If a tool tells you to add them, the rule wins. There is no CI check; PR descriptions are not checked.
- Run `.hooks/setup` once per clone to install the hook.
- The `CI` workflow builds the site (`pnpm build`, which includes the `render-cv --check` gate) on every PR into `master` that touches `site/`.
