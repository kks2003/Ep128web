#!/usr/bin/env bash
# Puts the program catalog on the live site (gh-pages branch) without
# building the emulator: only the two list files change there.
set -euo pipefail
cd "$(dirname "$0")/.."
tree=$(mktemp -d)
trap 'git worktree remove --force "$tree" 2>/dev/null || true' EXIT

# a build or a preview may push to gh-pages meanwhile: try again on top of it
for attempt in 1 2 3 4 5; do
  git fetch -q --depth 1 origin gh-pages
  git worktree remove --force "$tree" 2>/dev/null || true
  git worktree add -q --detach "$tree" FETCH_HEAD
  mkdir -p "$tree/catalog"
  cp web/shell/catalog.json "$tree/catalog.json"
  cp web/catalog/programs.json "$tree/catalog/programs.json"
  git -C "$tree" add catalog.json catalog/programs.json
  if git -C "$tree" diff --cached --quiet; then
    echo "The live site already has this catalog."
    exit 0
  fi
  git -C "$tree" -c user.name='github-actions[bot]' \
      -c user.email='41898713+github-actions[bot]@users.noreply.github.com' \
      commit -q -m "Update the TVC program catalog"
  if git -C "$tree" push -q origin HEAD:gh-pages; then
    echo "The catalog is on the live site."
    exit 0
  fi
  sleep $((attempt * 3))
done
echo "The catalog could not be pushed to gh-pages." >&2
exit 1
