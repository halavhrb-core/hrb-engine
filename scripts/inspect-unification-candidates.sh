#!/usr/bin/env bash
# Read-only HRB unification inventory.
#
# This command fetches remote refs and reports ancestry/difference metadata. It
# does not check out, merge, reset, delete, deploy, or inspect environment files.
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CANONICAL_BRANCH="${1:-hrb-phase3-orchestration}"
REPORT_DIR="${HRB_UNIFICATION_EVIDENCE_DIR:-$ROOT_DIR/docs/operations/evidence}"
mkdir -p "$REPORT_DIR"
REPORT="$REPORT_DIR/unification-branch-inventory-$(date -u +%Y%m%dT%H%M%SZ).tsv"

cd "$ROOT_DIR"
git fetch origin --prune --quiet
git show-ref --verify --quiet "refs/remotes/origin/$CANONICAL_BRANCH" \
  || { echo "Canonical branch not found: $CANONICAL_BRANCH" >&2; exit 64; }

CANONICAL_SHA="$(git rev-parse "origin/$CANONICAL_BRANCH")"
LOCAL_SHA="$(git rev-parse HEAD)"

classify_branch() {
  local unique_to_branch="$1" unique_to_canonical="$2"
  if [[ "$unique_to_branch" == "0" ]]; then
    printf 'ALREADY_RETAINED_OR_HISTORICAL'
  elif [[ "$unique_to_canonical" == "0" ]]; then
    printf 'REVIEW_CANDIDATE_CONTAINS_CANONICAL'
  else
    printf 'DIVERGENT_REVIEW_REQUIRED'
  fi
}

{
  printf 'canonical_branch\tcanonical_remote_sha\tcanonical_local_sha\n'
  printf '%s\t%s\t%s\n\n' "$CANONICAL_BRANCH" "$CANONICAL_SHA" "$LOCAL_SHA"
  printf 'branch\tsha\tunique_to_branch\tunique_to_canonical\tchanged_files\tmerge_base\tclassification\n'

  while IFS= read -r remote_ref; do
    branch="${remote_ref#origin/}"
    [[ "$remote_ref" == "origin" || "$branch" == "HEAD" || "$branch" == "$CANONICAL_BRANCH" ]] && continue
    IFS=$'\t' read -r unique_to_canonical unique_to_branch <<< "$(git rev-list --left-right --count "origin/$CANONICAL_BRANCH...$remote_ref")"
    changed_files="$(git diff --name-only "origin/$CANONICAL_BRANCH...$remote_ref" | wc -l | tr -d ' ')"
    merge_base="$(git merge-base "origin/$CANONICAL_BRANCH" "$remote_ref")"
    classification="$(classify_branch "$unique_to_branch" "$unique_to_canonical")"
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
      "$branch" \
      "$(git rev-parse "$remote_ref")" \
      "$unique_to_branch" \
      "$unique_to_canonical" \
      "$changed_files" \
      "$merge_base" \
      "$classification"
  done < <(git for-each-ref --format='%(refname:short)' 'refs/remotes/origin/*' | sort)
} > "$REPORT"

printf '%s\n' "$REPORT"
