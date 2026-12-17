#!/usr/bin/env bash
# Optional one-shot registration only. See scripts/hrb705/register.md.
set +x
set -euo pipefail
umask 077
export PATH=/usr/local/bin:/usr/bin:/bin
here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/hrb705" && pwd -P)"
case "${1:-}" in
  --dry-run)
    [[ $# == 1 ]] || exit 64
    exec python3 -IB "$here/register.py" --dry-run ;;
  --run)
    [[ $# == 4 && $2 = /* && $3 =~ ^[0-9a-f]{64}$ && $4 =~ ^[0-9a-f]{40}$ ]] || exit 64 ;;
  *) echo 'Usage: hrb-register-runner.sh --dry-run | --run /path/runner.tar.gz ARCHIVE_SHA256 GIT_SHA < registration-token' >&2; exit 64 ;;
esac
[[ $EUID == 0 && ! -t 0 ]] || exit 77
archive="$(realpath -e -- "$2")"
for file in "$archive" "$here/register.py"; do
  [[ -f $file && $file =~ ^/[-a-zA-Z0-9_./+]+$ ]] || exit 65
  # The one-off user must be able to read the bound, nonsecret file.
  mode="$(stat -c %a "$file")"
  (( (8#$mode & 0004) && !(8#$mode & 0022) )) || exit 77
done
cpus="$(bash "$here/resources.sh" --print-bg-cpus)"
[[ $cpus =~ ^[0-9]+([[:blank:]][0-9]+)*$ ]] || exit 77
name="hrb705-ci-$(cat /proc/sys/kernel/random/uuid)"
echo "receipt=/var/log/$name/receipt.json" >&2
exec systemd-run --no-ask-password --pipe --quiet --wait --collect --service-type=exec --unit="$name" \
  --slice=hrb-autonomy-bg.slice -p "CPUAffinity=$cpus" -p Nice=19 -p IOSchedulingClass=idle \
  -p DynamicUser=yes -p NoNewPrivileges=yes -p CapabilityBoundingSet= -p PrivateDevices=yes \
  -p ProtectSystem=strict -p ProtectHome=yes -p ProtectProc=invisible -p PrivateTmp=yes \
  -p ProtectKernelModules=yes -p ProtectKernelTunables=yes -p ProtectControlGroups=yes \
  -p RestrictSUIDSGID=yes -p UMask=0077 -p RuntimeMaxSec=7200 \
  -p "LogsDirectory=$name" -p LogsDirectoryMode=0700 \
  -p 'InaccessiblePaths=-/etc/hrb -/etc/nginx -/etc/letsencrypt -/etc/ssl/private -/srv -/opt -/mnt -/media -/var/www -/var/lib -/var/backups -/run/docker.sock -/run/containerd -/run/hrb -/run/postgresql' \
  -p "BindReadOnlyPaths=$archive:/run/hrb705-runner.tar.gz $here/register.py:/run/hrb705-register.py" \
  /usr/bin/python3 -IB /run/hrb705-register.py "$3" "$4"
