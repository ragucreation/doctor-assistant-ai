"""Shared SQLite bootstrap and hospital-local timestamps. No network calls."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parent
HOSPITAL_ZONE = timezone(timedelta(hours=5, minutes=30), "Asia/Kolkata")


def hospital_now() -> datetime:
    return datetime.now(HOSPITAL_ZONE)


def _execute_script(conn: sqlite3.Connection, script: str) -> None:
    # executescript implicitly commits; execute individual statements instead.
    for statement in script.split(";"):
        if statement.strip():
            conn.execute(statement)


def initialize_database(db_path: str) -> None:
    Path(db_path).resolve().parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=30)
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("BEGIN IMMEDIATE")
        _execute_script(conn, (ROOT / "dashboard/db/schema.sql").read_text())
        for table, columns in {
            "doctors": {"floor": "TEXT NOT NULL DEFAULT '1st Floor'", "address": "TEXT NOT NULL DEFAULT ''"},
            "patients": {"photo_url": "TEXT NOT NULL DEFAULT ''", "face_vector": "BLOB"},
        }.items():
            existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
            for name, definition in columns.items():
                if name not in existing:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
        if not conn.execute("PRAGMA foreign_key_list(tokens)").fetchall():
            _execute_script(conn, (ROOT / "dashboard/db/migrate-tokens.sql").read_text())
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Initialize or migrate the shared SQLite database")
    parser.add_argument("--db", default=str(ROOT / "dashboard/data/meddesk.db"))
    args = parser.parse_args()
    initialize_database(args.db)
    print("Database initialized; legacy orphan token identifiers are preserved in token_orphans.")
