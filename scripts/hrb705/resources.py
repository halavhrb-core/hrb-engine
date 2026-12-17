"""Offline rendering and fail-closed cgroup v2 verification for HRB705."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

SRC = Path(__file__).resolve().parents[2] / "ops/hrb705"
UNITS = Path("/etc/systemd/system")
CG = Path("/sys/fs/cgroup")
MEDIA = "hrb-media.slice"
BG = "hrb-autonomy-bg.slice"
BASE = "hrb-autonomy.slice"
WORKERS = ("hrb-autonomy.service", "hrb-autonomy-n8n.service")
EXTRAS = ("hrb-coordinator.service", "hrb-platform-maintenance.service",
          "hrb-local-inference.service")
DROP = ".d/92-hrb705-resources.conf"
MODES = ("--dry-run", "--stage", "--apply", "--verify", "--print-bg-cpus", "--rollback")


def require(value, error):
    if not value:
        raise ValueError(error)


def cpus(spec):
    ids = set()
    for part in re.split(r"[,\s]+", spec.strip()):
        require(re.fullmatch(r"[0-9]{1,5}(-[0-9]{1,5})?", part), "INVALID_CPU_LIST")
        a, b = int(part.split("-")[0]), int(part.split("-")[-1])
        require(a <= b, "REVERSED_CPU_RANGE")
        ids.update(range(a, b + 1))
    return ids


def fmt(ids):
    return " ".join(map(str, sorted(ids)))


def siblings(cpu, dry):
    f = Path(f"/sys/devices/system/cpu/cpu{cpu}/topology/thread_siblings_list")
    if dry and not f.exists():
        return {cpu}  # no physical topology claim during isolated simulation
    return cpus(f.read_text())


def partition(available, groups, env):
    media, bg = env.get("HRB_MEDIA_CPUS"), env.get("HRB_BG_CPUS")
    require(bool(media) == bool(bg), "BOTH_CPU_LISTS_REQUIRED")
    if bg:
        media, bg = cpus(media), cpus(bg)
    else:
        bg = groups[max(available)] & available
        media = available - bg
    require(media and bg and (media | bg) <= available, "NEED_TWO_AVAILABLE_CORES")
    require(not media & bg and all(groups[i].isdisjoint(media) for i in bg),
            "CPU_OR_SMT_OVERLAP")
    return media, bg


def config(env, dry=False):
    available = os.sched_getaffinity(0)
    groups = {i: siblings(i, dry) for i in available}
    media, bg = partition(available, groups, env)
    quota = int(env.get("HRB_BG_QUOTA", "50"))
    require(5 <= quota <= 100, "INVALID_CPU_QUOTA_PERCENT")
    videos = env.get("HRB_MEDIA_UNITS", "hrb-media-example.service" if dry else "").split()
    workers = list(WORKERS) + env.get("HRB_BG_UNITS", "").split()
    require(videos, "HRB_MEDIA_UNITS_REQUIRED")
    for unit in videos + workers:
        require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_@.-]{0,190}\.service", unit),
                "INVALID_SERVICE_NAME")
    require(len(set(videos + workers)) == len(videos + workers), "DUPLICATE_SERVICE")
    require(set(videos).isdisjoint(EXTRAS), "BACKGROUND_SERVICE_MARKED_AS_MEDIA")
    return videos, workers, media, bg, quota


def render(videos, workers, media, bg, quota):
    files = {u: (SRC / u).read_text() for u in (MEDIA, BASE, BG)}
    for unit, mask in ((MEDIA, media), (BG, bg)):
        files[unit + DROP] = f"[Slice]\nAllowedCPUs=\nAllowedCPUs={fmt(mask)}\n"
    files[BG + DROP] += f"CPUQuota={quota}%\n"
    for unit in sorted(set(videos + workers + list(EXTRAS))):
        video = unit in videos
        mask = fmt(media if video else bg)
        files[unit + DROP] = (
            "[Service]\n"
            f"Slice={MEDIA if video else BG}\n"
            f"CPUAffinity=\nCPUAffinity={mask}\nAllowedCPUs=\nAllowedCPUs={mask}\n"
            + ("" if video else "Nice=19\nIOSchedulingClass=idle\n"))
    return files


def validate(files):
    # Use local stubs so verification does not require real services or their secrets.
    with tempfile.TemporaryDirectory(prefix="hrb-units-") as d:
        folder = Path(d)
        for rel, data in files.items():
            f = folder / rel
            f.parent.mkdir(exist_ok=True)
            f.write_text(data)
            if ".service.d/" in rel:
                (folder / rel.split(".d/")[0]).write_text(
                    "[Unit]\nDescription=Resource validation\n[Service]\nExecStart=/bin/true\n")
        argv = ["systemd-analyze", "verify", "--man=no", "--generators=no",
                "--recursive-errors=yes", *sorted(str(p) for p in folder.iterdir() if p.is_file())]
        result = subprocess.run(argv, env={"PATH": os.environ["PATH"], "LC_ALL": "C",
                                         "SYSTEMD_UNIT_PATH": d + ":"},
                                capture_output=True, text=True, timeout=30)
        require(result.returncode == 0 and not result.stderr.strip(),
                "SYSTEMD_VERIFY_FAILED " + result.stderr[:500])


def check_dir(p):
    require(p.is_absolute() and p.resolve() == p and p.is_dir()
            and p.stat().st_uid == 0 and not (p.stat().st_mode & 0o022), "UNSAFE_DIRECTORY " + str(p))


def check_files(files, allow_new=False):
    check_dir(UNITS)
    missing = {}
    for rel, data in files.items():
        f = UNITS / rel
        if f.parent.exists() or f.parent.is_symlink():
            check_dir(f.parent)
        require(not f.is_symlink(), "SYMLINK_REFUSED " + rel)
        if f.exists():
            require(f.is_file() and f.stat().st_uid == 0 and not f.stat().st_mode & 0o022
                    and f.read_text() == data, "RESOURCE_FILE_CONFLICT " + rel)
        else:
            require(allow_new, "STAGE_REQUIRED " + rel)
            missing[rel] = hashlib.sha256(data.encode()).hexdigest()
    return missing


def stage(files, journal):
    missing = check_files(files, allow_new=True)
    if not missing:
        return
    # The journal is exclusive to a deployment. Never overwrite a pre-existing file.
    with journal.open("x") as f:
        json.dump(missing, f)
        f.flush()
        os.fsync(f.fileno())
    for rel in missing:
        dest = UNITS / rel
        dest.parent.mkdir(mode=0o755, exist_ok=True)
        check_dir(dest.parent)
        with tempfile.NamedTemporaryFile(dir=dest.parent, delete=False) as tmp:
            tmp.write(files[rel].encode())
            tmp.flush()
            os.fsync(tmp.fileno())
            os.fchmod(tmp.fileno(), 0o644)
        try:
            os.link(tmp.name, dest)
        finally:
            os.unlink(tmp.name)


def rollback(journal):
    if not journal.exists():
        return
    files = json.loads(journal.read_text())
    remove = []
    for rel, digest in files.items():
        path = UNITS / rel
        require(rel in (MEDIA, BG, BASE) or (
            rel.endswith(DROP) and "/" not in rel[:-len(DROP)] and
            rel[:-len(DROP)].endswith((".service", ".slice"))), "INVALID_RESOURCE_PATH")
        require(path.resolve() == path and UNITS in path.parents, "UNSAFE_RESOURCE_PATH")
        if path.exists():
            require(hashlib.sha256(path.read_bytes()).hexdigest() == digest, "ROLLBACK_CONFLICT " + rel)
            remove.append(path)
    for f in remove:
        f.unlink()
    journal.rename(journal.with_suffix(".rolled-back"))


def systemctl(*args):
    return subprocess.check_output(["systemctl", "--system", *args], text=True, timeout=30).strip()


def group(unit, expected):
    require(systemctl("show", "-p", "ActiveState", "--value", unit) == "active",
            "INACTIVE " + unit)
    path = systemctl("show", "-p", "ControlGroup", "--value", unit)
    require(path == expected, "CONTROL_GROUP_MISMATCH " + unit)
    return CG / path[1:]


def check_pool(unit, mask, quota=None):
    expected = "/hrb.slice/" + (BASE + "/" if unit == BG else "") + unit
    path = group(unit, expected)
    require(cpus((path / "cpuset.cpus.effective").read_text()) == mask, "CPUSET_MISMATCH " + unit)
    if quota is not None:
        budget, period = (path / "cpu.max").read_text().split()
        require(budget != "max" and int(budget) * 100 == int(period) * quota,
                "CPU_QUOTA_MISMATCH")
    return expected


def check_service(unit, expected, mask, bg=False):
    path = group(unit, expected + "/" + unit)
    require(cpus((path / "cpuset.cpus.effective").read_text()) == mask, "UNIT_CPUSET " + unit)
    pid = int(systemctl("show", "-p", "MainPID", "--value", unit))
    require(pid > 1 and str(pid) in (path / "cgroup.procs").read_text().split(), "PID_MISMATCH " + unit)
    require(os.sched_getaffinity(pid) <= mask, "SERVICE_AFFINITY " + unit)
    if bg:
        require(os.getpriority(os.PRIO_PROCESS, pid) == 19, "SERVICE_NICE " + unit)
        require(subprocess.check_output(["ionice", "-p", str(pid)], text=True,
                                        timeout=5).strip() == "idle", "SERVICE_IONICE " + unit)


def verify(mode, videos, workers, media, bg, quota):
    location = check_pool(MEDIA, media)
    for unit in videos:
        check_service(unit, location, media)
    if mode == "--apply":
        systemctl("start", BG)
    location = check_pool(BG, bg, quota)
    if mode == "--verify":
        for unit in workers:
            check_service(unit, location, bg, True)
        for unit in set(EXTRAS) - set(workers):
            if systemctl("show", "-p", "ActiveState", "--value", unit) == "active":
                check_service(unit, location, bg, True)


def main(mode):
    require(mode in MODES, "USAGE " + " | ".join(MODES))
    dry = mode == "--dry-run"
    if not dry:
        require(os.geteuid() == 0, "ROOT_REQUIRED")
        state = Path(os.environ.get("HRB_STATE_DIR", "/var/lib/hrb705-resources"))
        state.mkdir(mode=0o700, exist_ok=True)
        check_dir(state)
        require(not state.stat().st_mode & 0o077, "PRIVATE_STATE_REQUIRED")
        journal = state / "resources.json"
        lock = os.open("/run/hrb705-resources.lock", os.O_NOFOLLOW | os.O_CREAT | os.O_RDWR, 0o600)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if mode == "--rollback":
            rollback(journal)
            print(json.dumps({"operation": mode, "media_restarts": 0}))
            return
        require({"cpu", "cpuset", "io"} <= set((CG / "cgroup.controllers").read_text().split()),
                "CGROUP_V2_CPU_CPUSET_IO_REQUIRED")
    settings = config(os.environ, dry)
    files = render(*settings)
    if dry or mode == "--stage":
        validate(files)
        if not dry:
            stage(files, journal)
    else:
        check_files(files)
        verify(mode, *settings)
        if mode == "--print-bg-cpus":
            print(fmt(settings[3]))
            return
    print(json.dumps({"operation": mode, "media_cpus": sorted(settings[2]),
                      "background_cpus": sorted(settings[3]), "quota_percent": settings[4],
                      "media_restarts": 0, "slices": 3, "files": len(files),
                      "media_checked": 0 if dry or mode == "--stage" else len(settings[0]),
                      "workers_checked": len(settings[1]) if mode == "--verify" else 0}))


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) == 2 else None)
    except (OSError, ValueError, subprocess.SubprocessError) as err:
        print("RESOURCES_ERROR", err, file=sys.stderr)
        sys.exit(1)
