#!/usr/bin/env bash
#
# release-recover.sh — print / optionally run the safest recovery path for a
# failed tag release (e.g. v1.2.0) AFTER the fixed release.yml is on main.
#
# Does NOT create or move tags. Does NOT force-push.
#
# Usage:
#   bash scripts/release-recover.sh                 # dry-run (prints commands)
#   bash scripts/release-recover.sh --dispatch      # actually workflow_dispatch
#
# Env overrides:
#   TAG=v1.2.0
#   PREV_RUN_ID=49584245271
#   PLATFORMS=mac-arm64,mac-x64
#   PUBLISH_MODE=release
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TAG="${TAG:-v1.2.0}"
PREV_RUN_ID="${PREV_RUN_ID:-49584245271}"
# Default: rebuild only macOS arches; reuse Windows from PREV_RUN_ID.
PLATFORMS="${PLATFORMS:-mac-arm64,mac-x64}"
PUBLISH_MODE="${PUBLISH_MODE:-release}"
DISPATCH=false
[[ "${1:-}" == "--dispatch" ]] && DISPATCH=true

echo "Tag:            $TAG"
echo "Previous run:   $PREV_RUN_ID"
echo "Platforms:      $PLATFORMS"
echo "Publish mode:   $PUBLISH_MODE"
echo

echo "## Preconditions"
echo "1. Fixed .github/workflows/release.yml is on origin/main (reviewed + pushed)."
echo "2. Tag $TAG still points at the intended app commit (do not move/delete it)."
echo "3. Windows artifact from run $PREV_RUN_ID is unexpired."
echo

if ! command -v gh >/dev/null; then
  echo "gh CLI not found — print-only mode."
  DISPATCH=false
fi

CMD=(
  gh workflow run release.yml
  --ref main
  -f "tag=${TAG}"
  -f "platforms=${PLATFORMS}"
  -f "previous_run_id=${PREV_RUN_ID}"
  -f "publish_mode=${PUBLISH_MODE}"
  -f "allow_partial_public=false"
)

echo "## Command"
printf ' %q' "${CMD[@]}"
echo
echo

if [[ "$DISPATCH" == true ]]; then
  echo "Dispatching…"
  "${CMD[@]}"
  echo
  echo "Watch with:"
  echo "  gh run list --workflow=release.yml --limit 3"
  echo "  gh run watch"
else
  echo "Dry-run only. Re-run with --dispatch after the workflow fix is on main."
fi
