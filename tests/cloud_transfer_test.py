import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('cloud_transfer', Path(__file__).resolve().parents[1] / 'scripts/prepare-cloud-transfer.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class CloudTransferTests(unittest.TestCase):
    def fixture(self, root):
        state = root / '.wrangler/state/v3'
        d1 = state / 'd1/db'
        r2 = state / 'r2/meta'
        blobs = state / 'r2/bucket/blobs'
        for folder in [d1, r2, blobs]: folder.mkdir(parents=True)
        content = [b'%PDF-1.7 first part\n', b'second part\n%%EOF']
        with sqlite3.connect(d1 / 'data.sqlite') as db:
            db.execute('CREATE TABLE documents(id TEXT PRIMARY KEY, storage_key TEXT, size INTEGER)')
            db.execute('INSERT INTO documents VALUES (?,?,?)', ('doc', 'pdf/key', sum(map(len, content))))
            for name in ['marks', 'bookmarks', 'daily_notes']:
                db.execute(f'CREATE TABLE {name}(id TEXT PRIMARY KEY, content TEXT)')
            db.execute("INSERT INTO daily_notes VALUES (?,?)", ('date', "note with 'quotes'\nand 日本語"))
        with sqlite3.connect(r2 / 'data.sqlite') as db:
            db.execute('CREATE TABLE _mf_objects(key TEXT, blob_id TEXT, size INTEGER, etag TEXT, http_metadata TEXT)')
            db.execute('CREATE TABLE _mf_multipart_parts(blob_id TEXT, size INTEGER, checksum_md5 TEXT, object_key TEXT, part_number INTEGER)')
            digests = []
            for index, data in enumerate(content):
                (blobs / str(index)).write_bytes(data)
                digests.append(hashlib.md5(data).digest())
                db.execute('INSERT INTO _mf_multipart_parts VALUES (?,?,?,?,?)', (str(index), len(data), hashlib.md5(data).hexdigest(), 'pdf/key', index + 1))
            etag = hashlib.md5(b''.join(digests)).hexdigest() + '-2'
            db.execute('INSERT INTO _mf_objects VALUES (?,?,?,?,?)', ('pdf/key', None, sum(map(len, content)), etag, json.dumps({'contentType': 'application/pdf'})))
        return b''.join(content), blobs

    def test_completed_multipart_is_reconstructed_and_sql_preserves_notes(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            expected, _ = self.fixture(root)
            manifest = module.export(root, root / 'export')
            self.assertEqual((root / 'export/object-0000.bin').read_bytes(), expected)
            self.assertEqual(manifest['objects'][0]['sha256'], hashlib.sha256(expected).hexdigest())
            with sqlite3.connect(':memory:') as db:
                db.executescript('CREATE TABLE documents(id TEXT PRIMARY KEY,storage_key TEXT,size INTEGER);CREATE TABLE daily_notes(id TEXT,content TEXT);')
                db.executescript((root / 'export/data.sql').read_text())
                self.assertEqual(db.execute('SELECT content FROM daily_notes').fetchone()[0], "note with 'quotes'\nand 日本語")

    def test_corrupt_multipart_cannot_be_exported_for_upload(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            _, blobs = self.fixture(root)
            (blobs / '0').write_bytes(b'corrupt')
            with self.assertRaises(RuntimeError): module.export(root, root / 'export')
            self.assertFalse((root / 'export/manifest.json').exists())
