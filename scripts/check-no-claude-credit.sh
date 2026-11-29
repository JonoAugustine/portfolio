#!/usr/bin/env bash
#
# Fails when text on stdin credits Claude or another AI tool.
#
# The repo rule (CLAUDE.md): no `Co-Authored-By` trailers and no references to
# Claude or Claude Code in commits or PRs. Used by `.hooks/commit-msg` (commit
# message) and `.github/workflows/no-claude-credit.yaml` (PR body and every
# commit in the PR range).
#
# Usage: some-text | scripts/check-no-claude-credit.sh
# Exit:  1 and each offending line on stderr, 0 when clean.

# Case-insensitive extended regex. Only claude.ai/code session links match;
# ordinary claude.ai links (e.g. /artifact/...) are fine.
PATTERN='^co-authored-by:|^claude-session:|claude\.ai/code|generated with.*claude|noreply@anthropic\.com|claude code'

if offenders=$(grep -n -i -E "$PATTERN"); then
  echo "Claude/AI attribution is not allowed in commits or PRs (see CLAUDE.md):" >&2
  echo "$offenders" >&2
  exit 1
fi
exit 0
