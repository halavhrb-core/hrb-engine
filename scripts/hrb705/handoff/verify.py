"""Compare local delivery bytes with the catalog. No extraction or execution."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import BadZipFile, ZipFile

HERE = Path(__file__).resolve().parent
CATALOG = json.loads((HERE / "catalog.json").read_bytes())


def verify(path, catalog=CATALOG):
    record = catalog["packages"].get(path.name)
    if record is None:
        raise ValueError("UNKNOWN_PACKAGE")
    if path.is_symlink() or not path.is_file():
        raise ValueError("REGULAR_FILE_REQUIRED")
    with path.open("rb") as source:
        digest = hashlib.sha256()
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
        if digest.hexdigest() != record["sha256"]:
            raise ValueError("DIGEST_MISMATCH")
        if "files" in record:
            with ZipFile(source) as archive:
                names = archive.namelist()
                if len(set(names)) != len(names) or len(names) != record["files"]:
                    raise ValueError("MEMBER_LIST_MISMATCH")
                if archive.testzip() is not None:
                    raise ValueError("BAD_MEMBER")
                for name, relative in catalog["references"].get(path.name, {}).items():
                    if name not in names or archive.read(name) != (HERE / relative).read_bytes():
                        raise ValueError("REFERENCE_MISMATCH")
    return {"name": path.name, "sha256": digest.hexdigest(), "state": "BYTES_MATCH"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    failed = False
    for path in parser.parse_args().files:
        try:
            result = verify(path)
        except (OSError, BadZipFile, ValueError) as exc:
            failed = True
            reason = str(exc) if type(exc) is ValueError else type(exc).__name__
            result = {"name": path.name, "state": "FAILED", "reason": reason}
        print(json.dumps(result))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
