#!/usr/bin/env python3
"""HRB705 local origin verification and opt-in rotation of preinstalled TLS bundles."""
import argparse
import datetime
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import ssl
import stat
import subprocess
import time

HOST = "hrb.it.com"
ROOT = Path("/etc/hrb/tls") / HOST
LOOPBACK = "127.0.0.1"


class GuardError(Exception):
    pass


def require(condition, code):
    if not condition:
        raise GuardError(code)


def run(*args, payload=None, code="COMMAND_FAILED"):
    # No shell. Never copy certificate/key contents, credentials or nginx config to logs.
    env = {k: v for k, v in os.environ.items() if k in {"PGPASSFILE", "PGPASSWORD", "HOME"}}
    env.update(PATH="/usr/sbin:/usr/bin:/sbin:/bin", LC_ALL="C", PGCONNECT_TIMEOUT="3")
    try:
        return subprocess.run(args, input=payload if payload else b"", capture_output=True,
                              timeout=8, check=True, env=env).stdout
    except (OSError, subprocess.SubprocessError):
        raise GuardError(code) from None


def bundle(root, name, ca=None):
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", name) and name != "current", "BUNDLE_NAME")
    path = root / name
    chain = path / "fullchain.pem"
    key = path / "privkey.pem"
    for directory in (root, path):
        require(directory.resolve() == directory and directory.is_dir(), "BUNDLE_PATH")
        st = directory.stat()
        require(st.st_uid == os.geteuid() and not st.st_mode & 0o022, "DIRECTORY_PERMISSIONS")
    for file in (chain, key):
        st = file.lstat()
        require(stat.S_ISREG(st.st_mode) and st.st_uid == os.geteuid() and
                not st.st_mode & (0o077 if file == key else 0o022), "FILE_PERMISSIONS")
    san = run("openssl", "x509", "-in", chain, "-noout", "-ext", "subjectAltName").decode()
    require(re.search(r"(?:^|[\s,])DNS:hrb\.it\.com(?=[\s,]|$)", san), "TLS_SAN")
    run("openssl", "x509", "-in", chain, "-noout", "-checkend", "86400", code="TLS_EXPIRY")
    trust = ["-CAfile", ca] if ca else []
    run("openssl", "verify", *trust, "-purpose", "sslserver", "-verify_hostname", HOST,
        "-untrusted", chain, chain, code="TLS_CHAIN")
    public = run("openssl", "x509", "-in", chain, "-pubkey", "-noout")
    require(public == run("openssl", "pkey", "-in", key, "-passin", "pass:", "-pubout"),
            "TLS_KEY_MISMATCH")
    return hashlib.sha256(run("openssl", "x509", "-in", chain, "-outform", "DER")).hexdigest()


def read(port, route, context=None, digest=None):
    connection = http.client.HTTPConnection(LOOPBACK, port, timeout=4)
    try:
        connection.connect()
        if context:
            connection.sock = context.wrap_socket(connection.sock, server_hostname=HOST)
            cert = connection.sock.getpeercert()
            require(("DNS", HOST) in cert["subjectAltName"], "TLS_SAN")
            leaf = hashlib.sha256(connection.sock.getpeercert(binary_form=True)).hexdigest()
            require(not digest or digest == leaf, "SERVED_CERTIFICATE_MISMATCH")
        connection.request("GET", route, headers={"Host": HOST if context else LOOPBACK,
                                                 "Accept": "application/json"})
        response = connection.getresponse()
        require(response.status == 200, "HTTP_STATUS_" + str(response.status))
        data = response.read(65537)
        require(len(data) <= 65536, "BODY_SIZE")
        value = json.loads(data)
        require(isinstance(value, dict), "INVALID_JSON")
        return value
    finally:
        connection.close()


def release(expected, fetch):
    require(re.fullmatch(r"[0-9a-f]{40}", expected or ""), "EXPECTED_SHA")
    version, health, ready = [fetch(p) for p in ("/api/version", "/api/health", "/ready")]
    require(health.get("ok") is True and health.get("service") == version.get("service") == "hrb-engine",
            "SERVICE_IDENTITY")
    require(ready.get("ready") is True, "NOT_READY")
    for info in (version, ready.get("release", {})):
        require(info.get("commit") == info.get("canonicalHead") == expected and
                info.get("canonicalAligned") is True, "RELEASE_SHA")
        require(re.fullmatch("[a-f0-9]{64}", info.get("assetDigest") or "") and
                info["assetDigest"] == version["assetDigest"], "ASSET_DIGEST")
    states = {d["name"]: d["state"] for d in ready["dependencies"]}
    require(states.get("database") == states.get("release_identity") == "ok", "DEPENDENCIES")
    return version["assetDigest"]


def postgres(db, role, port, client="psql"):
    for identifier in (db, role):
        require(re.fullmatch("[A-Za-z_][A-Za-z0-9_]{0,62}", identifier or ""), "POSTGRES_SCOPE")
    result = run(client, "-X", "-w", "-h", LOOPBACK, "-p", str(port), "-U", role, "-d", db,
                 "-qAt", "-v", "ON_ERROR_STOP=1", "-c", "SELECT 1", code="POSTGRES_CONNECTION")
    require(result.strip() == b"1", "POSTGRES_QUERY")


def n8n(port=5678):
    for route in ("/healthz", "/healthz/readiness"):
        require(read(port, route).get("status") == "ok", "N8N_READINESS")


def switch(root, name):
    temp = root / (".pending-" + secrets.token_hex(12))
    try:
        os.symlink(name, temp)
        os.replace(temp, root / "current")
        directory = os.open(root, os.O_DIRECTORY | os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        temp.unlink(missing_ok=True)


def reload_nginx():
    run("nginx", "-t", code="NGINX_CONFIG")
    run("systemctl", "reload", "nginx", code="NGINX_RELOAD")


def rotate(root, name, fingerprint, verify, reload, ca=None):
    # Caller holds a single-host lock and has checked the application first.
    current = root / "current"
    require(current.is_symlink(), "MANAGED_TLS_LAYOUT_REQUIRED")
    previous = os.readlink(current)
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", previous) and previous != "current"
            and previous != name and (root / previous).is_dir()
            and (root / previous).resolve() == root / previous, "PREVIOUS_BUNDLE")
    for filename in ("privkey.pem", "fullchain.pem"):
        prior = root / previous / filename
        require(prior.is_file() and not prior.is_symlink(), "PREVIOUS_BUNDLE_FILES")
    require(fingerprint == bundle(root, name, ca), "CERTIFICATE_PIN")
    try:
        switch(root, name)
        reload()
        verify(fingerprint)
    except BaseException:
        try:
            switch(root, previous)
            reload()
            require(os.readlink(current) == previous, "ROLLBACK_LINK")
        except BaseException:
            raise GuardError("ROLLBACK_FAILED") from None
        raise GuardError("PREVIOUS_BUNDLE_RESTORED_AND_RELOADED") from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-sha", required=True)
    parser.add_argument("--db", required=True)
    parser.add_argument("--role", required=True)
    parser.add_argument("--pg-port", type=int, default=5432)
    parser.add_argument("--candidate")
    parser.add_argument("--certificate-sha256")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    result = {"scope": "loopback-only", "mutation_requested": args.apply,
              "expected_sha": args.expected_sha if re.fullmatch("[a-f0-9]{40}", args.expected_sha) else None, "checks": []}

    def check_origin(pin=None):
        context = ssl.create_default_context()
        context.hostname_checks_common_name = False
        observed = release(args.expected_sha, lambda path: read(443, path, context, pin))
        require(observed == asset, "PROXY_ASSET_MISMATCH")

    def post_reload(pin):
        for attempt in range(5):
            try:
                return check_origin(pin)
            except Exception:
                if attempt == 4:
                    raise
                time.sleep(0.4)

    try:
        asset = release(args.expected_sha, lambda path: read(3101, path))
        result["checks"].append("upstream_release")
        postgres(args.db, args.role, args.pg_port)
        result["checks"].append("postgres_query")
        n8n()
        result["checks"].append("n8n_readiness")
        if args.candidate:
            result["candidate_sha256"] = bundle(ROOT, args.candidate)
        if args.apply:
            require(os.geteuid() == 0 and args.candidate and args.certificate_sha256, "APPLY_ARGUMENTS")
            config = run("nginx", "-T", code="NGINX_PREFLIGHT")
            for directive, filename in (("ssl_certificate", "fullchain.pem"), ("ssl_certificate_key", "privkey.pem")):
                line = rf"^\s*{directive}\s+{re.escape(str(ROOT / 'current' / filename))}\s*;"
                require(re.search(line, config.decode(), re.M), "NGINX_BUNDLE_PATH")
            with (ROOT / ".rotation.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                rotate(ROOT, args.candidate, args.certificate_sha256, post_reload, reload_nginx)
            result["checks"].append("bundle_rotated")
        else:
            check_origin()
        result["checks"].append("origin_tls_san_chain_release")
        result["status"] = "PASS"
    except Exception as error:
        result["status"] = "BLOCKED"
        result["reason"] = str(error) if isinstance(error, GuardError) else type(error).__name__
    result["observed_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    print(json.dumps(result))
    return int(result["status"] != "PASS")


if __name__ == "__main__":
    raise SystemExit(main())
