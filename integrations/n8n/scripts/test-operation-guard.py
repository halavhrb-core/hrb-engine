#!/usr/bin/env python3
"""Run with Python 3, psycopg2 and GUARD_TEST_DSN pointing to hrb_guard_test."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import psycopg2
from psycopg2.extras import Json


SCHEMA = "guard_test_" + uuid4().hex
WORKERS = 12


def connect():
    db = psycopg2.connect(os.environ["GUARD_TEST_DSN"], connect_timeout=10)
    if db.info.dbname != "hrb_guard_test":
        db.close()
        raise SystemExit("Refusing to run outside hrb_guard_test")
    return db


def operation(key, tenant="A", action="submit"):
    return {"tenant_id": tenant, "action": action, "operation_id": key}


def admit(db, batch):
    with db.cursor() as cur:
        cur.execute("SET LOCAL statement_timeout = '15s'")
        cur.execute(f"SELECT * FROM {SCHEMA}.admit(%s::jsonb)", (Json(batch),))
        rows = cur.fetchall()
    assert [row[0] for row in rows] == list(range(len(batch))), rows
    return [row[1:] for row in rows]


def race(batch):
    barrier = Barrier(WORKERS, timeout=20)

    def worker(item):
        with closing(connect()) as db, db:
            barrier.wait()
            return admit(db, [item])[0]

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        return list(pool.map(worker, batch))


def check(db):
    duplicate = ("duplicate", None, False)
    first = ("accepted", 1, False)
    item = operation("same")
    with db:
        assert admit(db, [item, {}, item, operation("same", tenant="B")]) == [
            first, ("needs_identity", None, False), duplicate, first
        ]
        assert admit(db, [operation("same", action="cancel")]) == [("accepted", 2, False)]
    with db:
        assert admit(db, [item]) == [duplicate]
        batch = [operation(f"order-{i:03}", "budget") for i in range(1, 252)]
        assert admit(db, batch) == [("accepted", i, i > 250) for i in range(1, 252)]
        assert admit(db, [batch[-1], operation("next", "budget")]) == [
            duplicate, ("accepted", 252, True)
        ]

    retry = operation("rollback", "retry")
    assert admit(db, [retry]) == [first]
    db.rollback()
    with db:
        assert admit(db, [retry]) == [first]

    shared = operation("shared", "race")
    results = race([shared] * WORKERS)
    assert results.count(first) == 1 and results.count(duplicate) == WORKERS - 1, results
    with db, db.cursor() as cur:
        cur.execute(f"SELECT count(*) FROM {SCHEMA}.admissions WHERE tenant_id='race'")
        persisted = cur.fetchone()[0]
        cur.execute(f"SELECT sum(total) FROM {SCHEMA}.daily WHERE tenant_id='race'")
        counted = int(cur.fetchone()[0])
        assert persisted == counted == 1, (persisted, counted)
    print(json.dumps({
        "case": "T-002", "postgres": db.server_version, "copies": WORKERS,
        "accepted": results.count(first), "duplicates": results.count(duplicate),
        "persisted": persisted, "daily_count": counted,
    }))
    results = race([operation(f"unique-{i}", "race") for i in range(WORKERS)])
    assert sorted(results) == [("accepted", i, False) for i in range(2, WORKERS + 2)], results
    with db:
        assert admit(db, [shared, operation("last", "race")]) == [
            duplicate, ("accepted", WORKERS + 2, False)
        ]


def main():
    if not __debug__:
        raise SystemExit("Run without -O to enable assertions")
    ddl = Path(__file__).with_name("operation-guard.sql").read_text(encoding="utf-8")
    ddl = ddl.replace("hrb_n8n_guard", SCHEMA)
    with closing(connect()) as db:
        with db, db.cursor() as cur:
            cur.execute(ddl)
        try:
            with db, db.cursor() as cur:
                cur.execute(ddl)
            check(db)
        finally:
            db.rollback()
            with db, db.cursor() as cur:
                cur.execute(f"DROP SCHEMA {SCHEMA} CASCADE")
    print(f"PASS: repeat install, mixed batch, isolation, 251+, rollback, "
          f"{WORKERS} simultaneous copies and {WORKERS} concurrent unique IDs")


if __name__ == "__main__":
    main()
