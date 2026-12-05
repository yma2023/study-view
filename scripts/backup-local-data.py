"""Snapshot local D1 and R2 together. Stop the app before running this script."""
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import sqlite3
import tarfile
import tempfile
import uuid

ROOT = Path(__file__).resolve().parent.parent


def fingerprint(directory):
    return {
        str(path.relative_to(directory)): (path.stat().st_size, path.stat().st_mtime_ns)
        for path in directory.rglob('*') if path.is_file()
    }


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def create_backup(root):
    state = root / '.wrangler/state'
    if not state.is_dir() or not any(state.rglob('*.sqlite')):
        raise RuntimeError('保存データがありません。起動済みのプロジェクトで実行してください。')
    before = fingerprint(state)
    output = root / 'backups'
    output.mkdir(exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
    archive = output / f'study-view-{timestamp}-{uuid.uuid4().hex[:8]}.tar.gz'
    partial = archive.with_suffix('.partial')
    try:
        with tempfile.TemporaryDirectory(prefix='.snapshot-', dir=output) as temporary:
            # Copy first so SQLite never creates WAL/SHM files beside live data.
            raw_state = Path(temporary) / 'raw'
            shutil.copytree(state, raw_state)
            snapshot = Path(temporary) / 'snapshot'
            copied_state = snapshot / '.wrangler/state'
            shutil.copytree(raw_state, copied_state, ignore=shutil.ignore_patterns('*.sqlite', '*-wal', '*-shm', '*-journal'))
            for database in raw_state.rglob('*.sqlite'):
                target = copied_state / database.relative_to(raw_state)
                target.parent.mkdir(parents=True, exist_ok=True)
                # SQLite's backup API includes committed WAL data.
                # The copied DB may need to recreate WAL bookkeeping before reading.
                with closing(sqlite3.connect(database)) as source:
                    with closing(sqlite3.connect(target)) as destination:
                        source.backup(destination)
                        destination.execute('PRAGMA journal_mode=DELETE')
                        if destination.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
                            raise RuntimeError(f'DB検証に失敗しました: {database.name}')
                # SQLite may leave a shared-memory file after leaving WAL mode.
                # All snapshot connections are closed; the DB is standalone now.
                for suffix in ['-wal', '-shm', '-journal']:
                    target.with_name(target.name + suffix).unlink(missing_ok=True)
            if fingerprint(state) != before:
                raise RuntimeError('保存データが変更されました。アプリを停止して再実行してください。')
            for relative in ['drizzle', 'wrangler.local.jsonc', '.openai/hosting.json']:
                source = root / relative
                if source.exists():
                    target = snapshot / relative
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if source.is_dir():
                        shutil.copytree(source, target)
                    else:
                        shutil.copy2(source, target)
            checksums = {
                str(path.relative_to(snapshot)): checksum(path)
                for path in snapshot.rglob('*') if path.is_file()
            }
            manifest = {'format': 1, 'createdAt': timestamp, 'files': checksums}
            (snapshot / 'backup-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
            with tarfile.open(partial, 'w:gz') as bundle:
                for path in sorted(snapshot.iterdir()):
                    bundle.add(path, arcname=path.name)
            # Read the completed archive and verify every file before publishing it.
            with tarfile.open(partial, 'r:gz') as bundle:
                for name, expected in checksums.items():
                    with bundle.extractfile(name) as stream:
                        if hashlib.file_digest(stream, 'sha256').hexdigest() != expected:
                            raise RuntimeError(f'アーカイブの検証に失敗しました: {name}')
            partial.rename(archive)
        return archive
    finally:
        partial.unlink(missing_ok=True)


if __name__ == '__main__':
    print('アプリを停止した状態で実行してください。ローカルのDB・PDF・画像を保存します。', flush=True)
    try:
        print(f'バックアップと検証が完了しました: {create_backup(ROOT)}')
    except (OSError, RuntimeError, sqlite3.Error) as error:
        raise SystemExit(f'バックアップできませんでした: {error}')
