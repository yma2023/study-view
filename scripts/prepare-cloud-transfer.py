"""Export ONLY a verified backup; never read or modify live learning data."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tarfile
import tempfile

TABLES = ['documents', 'marks', 'bookmarks', 'daily_notes']

def export(snapshot, output):
    state = snapshot / '.wrangler/state/v3'
    def database(kind):
        paths = [p for p in (state / kind).glob('*/*.sqlite') if p.name != 'metadata.sqlite']
        if len(paths) != 1: raise RuntimeError('Expected exactly one ' + kind + ' database')
        return sqlite3.connect(str(paths[0]))
    output.mkdir(parents=True, exist_ok=False)
    records = {}
    statements = []
    with database('d1') as db:
        for table in TABLES:
            db.row_factory = sqlite3.Row
            rows = [dict(r) for r in db.execute(f'SELECT * FROM "{table}" ORDER BY 1')]
            records[table] = rows
            for row in rows:
                values = []
                for value in row.values():
                    if value is None: values.append('NULL')
                    elif isinstance(value, (float, int)): values.append(str(value))
                    else: values.append("'" + str(value).replace("'", "''") + "'")
                columns = ','.join('"' + name + '"' for name in row)
                statements.append(f'INSERT INTO "{table}" ({columns}) VALUES ({",".join(values)});')
    objects = []
    with database('r2') as db:
        db.row_factory = sqlite3.Row
        for index, obj in enumerate(db.execute('SELECT * FROM _mf_objects ORDER BY key')):
            parts = [dict(r) for r in db.execute('SELECT blob_id,size,checksum_md5 FROM _mf_multipart_parts WHERE object_key=? ORDER BY part_number', (obj['key'],))] if obj['blob_id'] is None else [{'blob_id': obj['blob_id'], 'size': obj['size']}]
            if not parts: raise RuntimeError('Missing completed multipart data')
            path = output / f'object-{index:04d}.bin'
            sha = hashlib.sha256()
            whole_md5 = hashlib.md5()
            part_digests = []
            with path.open('wb') as dest:
                for part in parts:
                    matches = list((state / 'r2').glob('*/blobs/' + part['blob_id']))
                    if len(matches) != 1: raise RuntimeError('Missing or ambiguous blob')
                    digest = hashlib.md5()
                    size = 0
                    with matches[0].open('rb') as source:
                        while chunk := source.read(1024 * 1024):
                            dest.write(chunk); sha.update(chunk); digest.update(chunk); whole_md5.update(chunk); size += len(chunk)
                    if size != part['size']: raise RuntimeError('Part size mismatch')
                    if 'checksum_md5' in part and digest.hexdigest() != part['checksum_md5'].lower(): raise RuntimeError('Part checksum mismatch')
                    part_digests.append(digest.digest())
            expected_etag = whole_md5.hexdigest() if obj['blob_id'] is not None else hashlib.md5(b''.join(part_digests)).hexdigest() + '-' + str(len(parts))
            if path.stat().st_size != obj['size'] or expected_etag != obj['etag'].strip('"'): raise RuntimeError('Reconstructed object mismatch')
            metadata = json.loads(obj['http_metadata'])
            objects.append({'key': obj['key'], 'file': path.name, 'size': obj['size'], 'sha256': sha.hexdigest(), 'contentType': metadata.get('contentType', 'application/octet-stream')})
    by_key = {obj['key']: obj for obj in objects}
    for doc in records['documents']:
        if doc['storage_key'] not in by_key or by_key[doc['storage_key']]['size'] != doc['size']: raise RuntimeError('PDF record/object mismatch')
    (output / 'data.sql').write_text('\n'.join(statements) + '\n')
    (output / 'records.json').write_text(json.dumps(records, ensure_ascii=False))
    manifest = {'format': 1, 'counts': {t: len(rows) for t, rows in records.items()}, 'objects': objects,
        'sqlSha256': hashlib.sha256((output / 'data.sql').read_bytes()).hexdigest(),
        'recordsSha256': hashlib.sha256((output / 'records.json').read_bytes()).hexdigest()}
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    return manifest

if __name__ == '__main__':
    archive = Path(sys.argv[1]).resolve()
    output = Path(sys.argv[2]).resolve()
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp).resolve()
        with tarfile.open(archive) as bundle: bundle.extractall(root, filter='data')
        manifest = json.loads((root / 'backup-manifest.json').read_text())
        for name, checksum in manifest['files'].items():
            path = (root / name).resolve()
            if not path.is_relative_to(root) or hashlib.file_digest(path.open('rb'), 'sha256').hexdigest() != checksum: raise RuntimeError('Backup verification failed')
        result = export(root, output)
    print(json.dumps({'output': str(output), 'counts': result['counts'], 'objects': len(result['objects']), 'bytes': sum(obj['size'] for obj in result['objects'])}))
