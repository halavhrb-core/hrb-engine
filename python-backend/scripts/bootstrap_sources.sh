#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCES_DIR="${ROOT_DIR}/sources"
ENGINE_DIR="${SOURCES_DIR}/hrb-engine"
BLUEPRINT_DIR="${SOURCES_DIR}/grab-master-blueprint"
ENGINE_REPO="https://github.com/halavhrb-core/hrb-engine.git"
BLUEPRINT_REPO="https://github.com/halavhrb-core/grab-master-blueprint-.git"
ENGINE_REF="refactor/enterprise-erp-layout"
BLUEPRINT_REF="main"
ENGINE_COMMIT="128c5d577bdac8599eb704ca2f1a8a61aa0b991b"
BLUEPRINT_COMMIT="9f9146deb010b20b204396d3fca0bbc57f75f09b"

mkdir -p "${SOURCES_DIR}"

sync_repo() {
  local repo_url="$1"
  local target_dir="$2"
  local branch_ref="$3"
  local pinned_commit="$4"

  if [[ ! -d "${target_dir}/.git" ]]; then
    git clone --filter=blob:none --no-checkout "${repo_url}" "${target_dir}"
  fi

  git -C "${target_dir}" fetch --prune origin "+refs/heads/${branch_ref}:refs/remotes/origin/${branch_ref}"
  git -C "${target_dir}" checkout --detach "${pinned_commit}"

  local actual_commit
  actual_commit="$(git -C "${target_dir}" rev-parse HEAD)"
  if [[ "${actual_commit}" != "${pinned_commit}" ]]; then
    echo "خطأ: تعذر تثبيت المرجع ${pinned_commit} داخل ${target_dir}" >&2
    exit 1
  fi
}

sync_repo "${ENGINE_REPO}" "${ENGINE_DIR}" "${ENGINE_REF}" "${ENGINE_COMMIT}"
sync_repo "${BLUEPRINT_REPO}" "${BLUEPRINT_DIR}" "${BLUEPRINT_REF}" "${BLUEPRINT_COMMIT}"

echo "تم تثبيت مصادر HRB داخل ${SOURCES_DIR}"
echo "hrb-engine: ${ENGINE_COMMIT}"
echo "grab-master-blueprint: ${BLUEPRINT_COMMIT}"
echo "لم يتم حذف أو تعديل أي مستودع مصدر."
