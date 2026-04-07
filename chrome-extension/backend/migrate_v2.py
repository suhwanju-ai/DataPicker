"""
DataPicker v2.0 — SQLite Migration Script
Adds domain, path, selector, xhr_url columns to collected_items.
Backfills domain/path from existing url column.
Creates indexes on domain, collected_at, category.
Idempotent: safe to run multiple times.
"""

import sqlite3
import os
from urllib.parse import urlparse

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "datapicker.db")


def get_existing_columns(cursor, table_name):
    cursor.execute(f"PRAGMA table_info({table_name})")
    return {row[1] for row in cursor.fetchall()}


def get_existing_indexes(cursor):
    cursor.execute("SELECT name FROM sqlite_master WHERE type='index'")
    return {row[0] for row in cursor.fetchall()}


def migrate():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Check if table exists at all
    cursor.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='collected_items'"
    )
    if not cursor.fetchone():
        print("Table 'collected_items' does not exist. Nothing to migrate.")
        print("Run main.py first to create the table, then run this script.")
        conn.close()
        return

    # --- Add new columns (idempotent) ---
    existing = get_existing_columns(cursor, "collected_items")

    new_columns = {
        "domain": "VARCHAR(255)",
        "path": "VARCHAR(500)",
        "selector": "VARCHAR(500)",
        "xhr_url": "TEXT",
    }

    for col_name, col_type in new_columns.items():
        if col_name not in existing:
            cursor.execute(
                f"ALTER TABLE collected_items ADD COLUMN {col_name} {col_type}"
            )
            print(f"  Added column: {col_name} {col_type}")
        else:
            print(f"  Column already exists: {col_name}")

    conn.commit()

    # --- Backfill domain and path from url ---
    cursor.execute(
        "SELECT id, url FROM collected_items WHERE url IS NOT NULL AND (domain IS NULL OR path IS NULL)"
    )
    rows = cursor.fetchall()

    if rows:
        print(f"  Backfilling domain/path for {len(rows)} rows...")
        for row_id, url in rows:
            try:
                parsed = urlparse(url)
                domain = parsed.netloc or ""
                path = parsed.path or "/"
            except Exception:
                domain = ""
                path = "/"
            cursor.execute(
                "UPDATE collected_items SET domain = ?, path = ? WHERE id = ?",
                (domain, path, row_id),
            )
        conn.commit()
        print(f"  Backfill complete.")
    else:
        print("  No rows need backfilling.")

    # --- Create indexes (idempotent) ---
    existing_indexes = get_existing_indexes(cursor)

    indexes = {
        "ix_domain": "CREATE INDEX ix_domain ON collected_items(domain)",
        "ix_collected_at": "CREATE INDEX ix_collected_at ON collected_items(collected_at)",
        "ix_category": "CREATE INDEX ix_category ON collected_items(category)",
    }

    for idx_name, idx_sql in indexes.items():
        if idx_name not in existing_indexes:
            cursor.execute(idx_sql)
            print(f"  Created index: {idx_name}")
        else:
            print(f"  Index already exists: {idx_name}")

    conn.commit()
    conn.close()
    print("\nMigration complete.")


if __name__ == "__main__":
    print(f"Migrating database: {DB_PATH}\n")
    migrate()
