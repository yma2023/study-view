"""One-time, offline import of the retained PDF app's Miniflare data.

Run from the unified project, with both development servers stopped.
Original storage is never modified. Existing keys must have identical values.
"""
from pathlib import Path
import shutil
import sqlite3
import time

ROOT = Path(__file__).resolve().parent.parent


def database(base, kind):
    paths = [p for p in (base / kind).glob('*/*.sqlite') if p.name != 'metadata.sqlite']
    if len(paths) != 1:
        raise RuntimeError(f'Expected exactly one {kind} database in {base}, found {len(paths)}')
    return paths[0]


def merge_table(target, source, table):
    columns = [r[1] for r in source.execute(f'PRAGMA table_info("{table}")')]
    names = ','.join(f'"{c}"' for c in columns)
    for row in source.execute(f'SELECT {names} FROM "{table}"'):
        existing = target.execute(f'SELECT {names} FROM "{table}" WHERE "{columns[0]}"=?', (row[0],)).fetchone()
        if existing is not None:
            if existing != row:
                raise RuntimeError(f'Conflicting {table} record; original data preserved')
            continue
        target.execute(f'INSERT INTO "{table}" ({names}) VALUES ({",".join("?" for _ in columns)})', row)


def main():
    current = ROOT / '.wrangler/state/v3'
    legacy = ROOT / '.legacy/pdf-view/.wrangler/state/v3'
    backup = ROOT / '.legacy' / f'before-merge-{time.time_ns()}'
    backup.mkdir(parents=True)
    paths = {kind: database(current, kind) for kind in ['d1', 'r2']}
    for kind, path in paths.items():
        with sqlite3.connect(str(path)) as source, sqlite3.connect(str(backup / f'{kind}.sqlite')) as dest:
            source.backup(dest)

    with sqlite3.connect(str(paths['d1'])) as target:
        target.execute('PRAGMA foreign_keys=ON')
        columns = {r[1] for r in target.execute('PRAGMA table_info(daily_notes)')}
        if not {'title', 'images'}.issubset(columns):
            raise RuntimeError('Expected the current pomodoro notes schema')
        if 'document_id' not in columns:
            # executescript commits once; the DB snapshot above is the rollback copy.
            target.executescript((ROOT / 'drizzle/0002_classy_black_tom.sql').read_text())
        if 'image_widths' not in columns:
            target.executescript((ROOT / 'drizzle/0003_orange_texas_twister.sql').read_text())
        with sqlite3.connect(str(database(legacy, 'd1'))) as source:
            for table in ['documents', 'marks', 'bookmarks']:
                merge_table(target, source, table)
        # The old pomodoro DB was provisioned without Wrangler's migration ledger.
        target.execute('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)')
        for path in sorted((ROOT / 'drizzle').glob('*.sql')):
            target.execute('INSERT OR IGNORE INTO d1_migrations(name) VALUES (?)', (path.name,))
        if target.execute('PRAGMA foreign_key_check').fetchall():
            raise RuntimeError('Imported data failed foreign key validation')

    # Multipart uploads can own the blobs backing a completed large PDF.
    # Copy all blob files before making their metadata visible.
    for blob_dir in (legacy / 'r2').glob('*/blobs'):
        dest = current / 'r2' / blob_dir.parent.name / 'blobs'
        dest.mkdir(parents=True, exist_ok=True)
        for path in blob_dir.iterdir():
            output = dest / path.name
            if not output.exists():
                shutil.copy2(path, output)
    with sqlite3.connect(str(paths['r2'])) as target, sqlite3.connect(str(database(legacy, 'r2'))) as source:
        target.execute('PRAGMA defer_foreign_keys=ON')
        for table in ['_mf_objects', '_mf_multipart_uploads']:
            merge_table(target, source, table)
        # Composite primary key: use SQLite's conflict check and verify the full row.
        for row in source.execute('SELECT * FROM _mf_multipart_parts'):
            existing = target.execute('SELECT * FROM _mf_multipart_parts WHERE upload_id=? AND part_number=?', row[:2]).fetchone()
            if existing is not None and existing != row:
                raise RuntimeError('Conflicting multipart data; restore the backup before retrying')
            target.execute(f'INSERT OR IGNORE INTO _mf_multipart_parts VALUES ({",".join("?" for _ in row)})', row)
    print(f'Local PDF data merged. Backup: {backup.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
