#!/usr/bin/env bash
# Pack draft cover images from an ebookgamez-books export ZIP (Cursor → Replit).
#
# Usage (Replit Shell — bash):
#   bash script/pack-draft-covers-from-export.sh
#   bash script/pack-draft-covers-from-export.sh tmp/exports/ebookgamez-books-2026-08-31.zip
#
# Usage (Windows PowerShell in Cursor):
#   bash script/pack-draft-covers-from-export.sh tmp/exports/ebookgamez-books-2026-08-31.zip
#
# Output: tmp/exports/ebookgamez-97-draft-covers.zip (covers/ folder inside)

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ZIP="${1:-$ROOT/tmp/exports/ebookgamez-books-2026-08-31.zip}"
EXTRACT_DIR="$ROOT/tmp/exports/ebookgamez-books-extracted"
OUT_ZIP="$ROOT/tmp/exports/ebookgamez-97-draft-covers.zip"
STAGE="$ROOT/tmp/exports/ebookgamez-97-covers-stage"

if [[ ! -f "$ZIP" ]]; then
  echo "ZIP not found: $ZIP"
  echo "Upload ebookgamez-books-YYYY-MM-DD.zip to tmp/exports/ first."
  exit 1
fi

echo "Extracting $ZIP ..."
rm -rf "$EXTRACT_DIR"
mkdir -p "$EXTRACT_DIR"
unzip -q -o "$ZIP" -d "$EXTRACT_DIR"

JSON="$(find "$EXTRACT_DIR" -maxdepth 1 -name 'ebookgamez-books-*.json' | head -1)"
if [[ -z "$JSON" || ! -f "$JSON" ]]; then
  echo "No ebookgamez-books-*.json found inside ZIP"
  exit 1
fi
echo "Using JSON: $JSON"

rm -rf "$STAGE"
mkdir -p "$STAGE/covers"

# Requires jq (Replit usually has it; apt install jq if missing)
if ! command -v jq >/dev/null 2>&1; then
  echo "jq is required. On Replit: apt-get update && apt-get install -y jq"
  exit 1
fi

COPIED=0
MISSING=0

while IFS= read -r line; do
  id="$(echo "$line" | jq -r '.id')"
  coverFile="$(echo "$line" | jq -r '.coverFile // empty')"
  if [[ -z "$coverFile" ]]; then
    echo "Missing coverFile for draft $id"
    ((MISSING++)) || true
    continue
  fi
  src="$EXTRACT_DIR/$coverFile"
  dst="$STAGE/$coverFile"
  if [[ -f "$src" ]]; then
    mkdir -p "$(dirname "$dst")"
    cp "$src" "$dst"
    ((COPIED++)) || true
  else
    echo "Missing file: $src"
    ((MISSING++)) || true
  fi
done < <(
  jq -c '
    .drafts[]
    | select(.status == "draft")
    | select(.coverIncluded == true)
    | select([669,670,671,672,674,675] | index(.id) | not)
  ' "$JSON"
)

COUNT="$(jq -r '
  [.drafts[]
   | select(.status == "draft")
   | select(.coverIncluded == true)
   | select([669,670,671,672,674,675] | index(.id) | not)
  ] | length
' "$JSON")"

rm -f "$OUT_ZIP"
(cd "$STAGE" && zip -r -q "$OUT_ZIP" covers)

SIZE_MB="$(du -m "$OUT_ZIP" | cut -f1)"
echo ""
echo "Draft records selected: $COUNT"
echo "Cover files copied: $COPIED"
echo "Missing files: $MISSING"
echo "ZIP created: $OUT_ZIP"
echo "ZIP size: ${SIZE_MB} MB"
