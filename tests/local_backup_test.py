import importlib.util
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tarfile
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('backup', Path(__file__).resolve().parent.parent / 'scripts/backup-local-data.py')
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class LocalBackupTests(unittest.TestCase):
    def test_closed_wal_database_without_sidecars_can_be_backed_up(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            state = root / '.wrangler/state'
            state.mkdir(parents=True)
            with closing(sqlite3.connect(state / 'notes.sqlite')) as db:
                db.execute('PRAGMA journal_mode=WAL')
                db.execute('CREATE TABLE notes(content TEXT)')
                db.commit()
                db.execute('PRAGMA wal_checkpoint(TRUNCATE)').fetchall()
            for suffix in ['-wal', '-shm']:
                (state / f'notes.sqlite{suffix}').unlink(missing_ok=True)
            self.assertFalse((state / 'notes.sqlite-wal').exists())
            archive = backup.create_backup(root)
            with tarfile.open(archive) as bundle:
                restored = root / 'restored.sqlite'
                restored.write_bytes(bundle.extractfile('.wrangler/state/notes.sqlite').read())
            with closing(sqlite3.connect(restored)) as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM notes').fetchone()[0], 0)

    def test_snapshot_restores_committed_wal_and_pdf_without_secrets(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            state = root / '.wrangler/state/v3'
            state.mkdir(parents=True)
            with sqlite3.connect(state / 'notes.sqlite') as connection:
                connection.execute('PRAGMA journal_mode=WAL')
                connection.execute('CREATE TABLE notes(content TEXT)')
                connection.execute("INSERT INTO notes VALUES ('学習メモ')")
                connection.commit()
                (state / 'textbook.pdf').write_bytes(b'%PDF-study')
                (root / '.dev.vars').write_text('SECRET=private')
                (root / '.legacy').mkdir()
                (root / '.legacy/old.txt').write_text('old')
                archive = backup.create_backup(root)
                with tarfile.open(archive) as bundle:
                    names = bundle.getnames()
                    self.assertNotIn('.dev.vars', names)
                    self.assertNotIn('.legacy', names)
                    self.assertFalse(any(name.endswith(('-wal', '-shm')) for name in names))
                    self.assertEqual(bundle.extractfile('.wrangler/state/v3/textbook.pdf').read(), b'%PDF-study')
                    manifest = json.load(bundle.extractfile('backup-manifest.json'))
                    self.assertIn('.wrangler/state/v3/notes.sqlite', manifest['files'])
                    restored = root / 'restored.sqlite'
                    restored.write_bytes(bundle.extractfile('.wrangler/state/v3/notes.sqlite').read())
                with sqlite3.connect(restored) as restored_db:
                    self.assertEqual(restored_db.execute('SELECT content FROM notes').fetchone(), ('学習メモ',))

    def test_missing_data_does_not_create_an_empty_backup(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with self.assertRaisesRegex(RuntimeError, '保存データがありません'):
                backup.create_backup(root)
            self.assertFalse((root / 'backups').exists())

    def test_changing_data_is_rejected_and_partial_files_are_removed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            state = root / '.wrangler/state'
            state.mkdir(parents=True)
            with sqlite3.connect(state / 'notes.sqlite') as db:
                db.execute('CREATE TABLE notes(content TEXT)')
            with patch.object(backup, 'fingerprint', side_effect=[{'before': 1}, {'after': 2}]):
                with self.assertRaisesRegex(RuntimeError, 'アプリを停止'):
                    backup.create_backup(root)
            self.assertEqual(list((root / 'backups').iterdir()), [])
