#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCES_DIR="$ROOT_DIR/sources"
mkdir -p "$SOURCES_DIR"

clone_at_commit() {
  local repo_url="$1"
  local target_dir="$2"
  local commit_sha="$3"

  if [ -d "$target_dir/.git" ]; then
    git -C "$target_dir" fetch --all --tags --prune
  else
    git clone --no-checkout "$repo_url" "$target_dir"
  fi

  git -C "$target_dir" checkout --detach "$commit_sha"
}

clone_at_commit \
  "https://github.com/halavhrb-core/hrb-backend.git" \
  "$SOURCES_DIR/hrb-backend" \
  "30e002734258713bafd580f4477c59a22baa69b2"

clone_at_commit \
  "https://github.com/halavhrb-core/grab-master-blueprint-.git" \
  "$SOURCES_DIR/grab-master-blueprint" \
  "9f9146deb010b20b204396d3fca0bbc57f75f09b"

printf '%s\n' "تم تثبيت المصادر المرجعية داخل $SOURCES_DIR"
