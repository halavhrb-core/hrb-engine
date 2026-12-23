#!/usr/bin/env bash
# Run from the repository root. Business promotes a verified candidate only.
set -euo pipefail
platform=${1:?missing platform}
case "$platform" in business|office|ledger|house|sawti|farm) ;; *) exit 2 ;; esac
[[ $# == 2 ]] || exit 2
[[ "${VITE_HRB_APP_SCOPE-$platform}" == "$platform" ]] || exit 2
export VITE_HRB_APP_SCOPE="$platform"
service=hrb-$platform
case "$platform" in
  business) service=hrb-engine ;;
  house) service=hrb-smart-house ;;
esac
[[ "$2" == "$service" ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
branch=hrb-phase3-orchestration
[[ "$(git remote get-url origin)" =~ ^(https://github\.com/|git@github\.com:)halavhrb-core/hrb-engine(\.git)?$ ]]
sha=$(git rev-parse --verify 'HEAD^{commit}')
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
project=halavhrb
region=me-central1
run_cloud() { gcloud run "$@" --project="$project" --region="$region" --quiet; }
canonical_head() { git ls-remote --exit-code origin "refs/heads/$branch" | cut -f1; }
if [[ "$platform" == business ]]; then
  # Existing Doha build flow creates the tagged, zero-traffic candidate.
  # Never select 'latest', rebuild Business or move traffic from a satellite command.
  expected=$(canonical_head)
  [[ "$expected" =~ ^[0-9a-f]{40}$ ]]
  if node deploy/platforms/verify.mjs business https://hrb.it.com "$expected"; then
    echo "SHA_MATCH $expected — no traffic change"
    exit 0
  fi
  [[ "$expected" == "$sha" && "$(git symbolic-ref --short HEAD)" == "$branch" ]]
  candidate=${HRB_BUSINESS_REVISION:?Set HRB_BUSINESS_REVISION to the tagged, tested Cloud Run revision}
  [[ "$candidate" =~ ^hrb-engine-[a-z0-9-]+$ ]]
  state=$(run_cloud services describe hrb-engine --format=json)
  read -r previous url < <(node --input-type=module -e '
    import { readFileSync } from "node:fs"
    const traffic = JSON.parse(readFileSync(0)).status.traffic
    const current = traffic.find(x => x.percent === 100)
    const target = traffic.find(x => x.tag && x.url && x.revisionName === process.argv[1])
    if (!current || !target || current.revisionName === target.revisionName) process.exit(1)
    console.log(current.revisionName, target.url)
  ' "$candidate" <<< "$state")
  [[ "$previous" =~ ^hrb-engine-[a-z0-9-]+$ && "$url" == https://*run.app ]]
  node deploy/platforms/verify.mjs business "$url" "$expected"
  [[ "$(canonical_head)" == "$expected" ]]
  run_cloud services update-traffic hrb-engine --to-revisions="$candidate=100"
  if ! node deploy/platforms/verify.mjs business https://hrb.it.com "$expected"; then
    run_cloud services update-traffic hrb-engine --to-revisions="$previous=100"
    exit 1
  fi
  exit 0
fi
# A static login gate without its engine would lock out existing users.
node deploy/platforms/session-contract.mjs "$platform"
node deploy/platforms/provider-check.mjs "$platform"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
app=$platform
if [[ "$app" == house ]]; then app=smart-house; fi
inputs=("apps/$app" deploy/platforms/context.mjs deploy/platforms/seal.mjs deploy/platforms/session.mjs shared/app-scopes.mjs deploy/platforms/Dockerfile deploy/platforms/server.mjs)
if [[ "$app" == farm ]]; then inputs+=(platforms/farm/platform.json); fi
if [[ "$app" == smart-house ]]; then inputs+=(server/smartEdge/contracts.ts); fi
# Discard untracked files and any uncommitted changes. Never upload a repository tree.
git archive "$sha" -- "${inputs[@]}" | tar -xf - -C "$work"
node "$work/deploy/platforms/context.mjs" "$platform" "$sha" "$work/upload"
build=$(gcloud builds submit --no-source --project="$project" --region="$region" \
  --config="$work/upload/cloudbuild.json" \
  --suppress-logs --format='value(id)' --quiet)
[[ "$build" =~ ^[a-f0-9-]{36}$ ]]
digest=$(gcloud builds describe "$build" --project="$project" --region="$region" --format='value(results.images[0].digest)')
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
image=$region-docker.pkg.dev/$project/hrb/$service@$digest
# No private configuration or Business identity is available to these containers.
previous=$(run_cloud services list --filter="metadata.name=$service" --format='value(metadata.name)')
flags=()
if [[ -n "$previous" ]]; then
  [[ "$previous" == "$service" ]]
  previous=$(run_cloud services describe "$service" --format=json | node -e '
    const t=JSON.parse(require("node:fs").readFileSync(0)).status.traffic.find(t=>t.percent===100)
    if (!t?.revisionName) process.exit(1)
    console.log(t.revisionName)')
  flags+=(--no-traffic)
fi
revision=$(run_cloud deploy "$service" --image="$image" --service-account="$service-web@$project.iam.gserviceaccount.com" \
  --port=8080 --update-env-vars="VITE_HRB_APP_SCOPE=$platform" --ingress=internal-and-cloud-load-balancing --no-invoker-iam-check \
  --min-instances=0 --max-instances=2 --cpu=1 --memory=256Mi --concurrency=80 \
  "${flags[@]}" --format='value(status.latestReadyRevisionName)')
[[ "$revision" == "$service-"* ]]
if [[ -n "$previous" ]]; then
  run_cloud services update-traffic "$service" --to-revisions="$revision=100"
  if ! node deploy/platforms/verify.mjs "$platform" "https://$platform.hrb.it.com" "$sha"; then
    run_cloud services update-traffic "$service" --to-revisions="$previous=100"
    exit 1
  fi
else
  echo "First revision $revision. Verify the load balancer and certificate before publishing DNS."
fi
