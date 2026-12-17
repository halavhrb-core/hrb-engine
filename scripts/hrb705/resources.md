# HRB705 resource boundaries

The host must provide Linux cgroup v2 with cpu, cpuset and io controllers, CPU
topology in sysfs, systemd and systemd-analyze with recursive verification,
Python 3, and ionice. Use the same root-owned checkout and settings at staging
and verification. The low-priority workers and transient CI jobs share a single
budget, including child processes.

| Environment | Contract |
| --- | --- |
| `HRB_MEDIA_UNITS` | Required for host actions. Space-separated real service names, including every systemd service which owns the camera pipeline. Do not name a container launcher whose media processes run in another cgroup. |
| `HRB_BG_UNITS` | Additional space-separated background services required to be active at final verification. |
| `HRB_MEDIA_CPUS`, `HRB_BG_CPUS` | Optional pair of Linux CPU lists. By default the last available core and its hardware threads belong to background jobs, with the rest reserved between these two groups for media. Shared physical cores, offline CPUs and empty groups are rejected. |
| `HRB_BG_QUOTA` | Integer percentage of one CPU from 5 to 100. Default 50 across the entire slice. The default period is 20 ms. |
| `HRB_STATE_DIR` | Root-owned private transaction directory, mode 0700. Use a separate directory for initial staging and each activation. Staging defaults to /var/lib/hrb705-resources. |

`hrb-media.slice` and `hrb-autonomy.slice` are siblings. The latter is the
parent of `hrb-autonomy-bg.slice`. The installer generates AllowedCPUs settings
and service-specific drop-ins. Worker services receive CPUAffinity, Nice=19
and IOSchedulingClass=idle. The worker set includes hrb-autonomy.service and
hrb-autonomy-n8n.service. The coordinator, platform-maintenance and local-inference
units also get background drop-ins, without enabling any of them.

Run `bash scripts/hrb705/resources.sh --dry-run` for isolated rendering and
systemd syntax verification. The example service used when no media units are
declared exists only in the temporary validation directory.
`/usr/bin/python3 -IB scripts/hrb705/resources_test.py` runs the offline suite.

Run `bash scripts/hrb705/resources.sh --stage` once for the configured host.
This installs new files only. Existing conflicting files cause a stop.
Staging does not reload systemd or move an active video process. Service Slice
membership takes effect on the next planned start after systemd loads the
files. A host already serving media outside the intended slice must complete
that transition separately. No script in this module restarts a camera.

`--apply` first verifies live media membership and the effective mask. It can
start only the empty background slice. It checks the kernel quota and CPU set.
`--print-bg-cpus` validates both pools before emitting the systemd CPUAffinity
list for a transient job. `--verify` additionally checks worker cgroups, process
membership, nice and I/O class. Unknown units, inactive required workers and
unverified masks block activation. `--rollback` removes only unchanged files
created by the corresponding staging transaction. It performs no service
operations.

These checks cover resource placement. They do not measure live frame arrival,
network conditions or host-wide contention. The offline dry run has no live
stream or kernel-quota acceptance result.
