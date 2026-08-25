"""Real database connection test — no mocks, no patches."""

import os

import psycopg


def test_real_db_connection():
    """Opens a real connection to PostgreSQL and executes SELECT 1."""
    url = os.environ.get(
        "SYNC_DATABASE_URL",
        "postgresql://postgres:postgres@localhost:5432/hrb",
    )
    with psycopg.connect(url, connect_timeout=5) as conn:
        result = conn.execute("SELECT 1").fetchone()
        assert result is not None
        assert result[0] == 1
