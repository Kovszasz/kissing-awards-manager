"""Migrate the primary legacy annotation files and member reference images."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))

parser = argparse.ArgumentParser()
parser.add_argument('--data-root', type=Path, default=Path('/home/ubuntu/kissing-awards/kissing_awards_full/kissing-awards/data'))
parser.add_argument('--project', required=True)
parser.add_argument('--bucket')
parser.add_argument('--workers', type=int, default=8, help='Concurrent message imports')
parser.add_argument('--apply', action='store_true')
args = parser.parse_args()
if args.workers < 1:
    parser.error('--workers must be at least one')

members = json.loads((args.data_root / 'members.json').read_text())
counts = {'messages': 0, 'images': 0, 'references': 0, 'missing': 0}
if args.apply:
    import firebase_admin
    from thumbnails import upload_preview
    from firebase_admin import firestore, storage
    firebase_admin.initialize_app(options={'projectId': args.project, 'storageBucket': args.bucket or f'{args.project}.appspot.com'})
    db = firestore.client()
    bucket = storage.bucket()

for name, data in members.items():
    paths = []
    for reference in data.get('referenceImages', []):
        source = args.data_root / 'members' / name / Path(reference).name
        if not source.is_file():
            print('Missing reference:', source)
            counts['missing'] += 1
            continue
        counts['references'] += 1
        destination = f'members/{name}/references/{source.name}'
        paths.append(destination)
        if args.apply:
            blob = bucket.blob(destination)
            if not blob.exists():
                blob.upload_from_filename(str(source))
    if args.apply:
        ref = db.collection('members').document(name)
        if not ref.get().exists:
            ref.create({'name': data.get('name', name), 'referenceImages': paths})

for year in ('2023', '2024', '2025'):
    root = args.data_root / 'messages' / 'puszilos_main' / 'messages' / 'inbox' / f'puszilos{year}'
    annotations = json.loads((args.data_root / 'output' / year / 'annotatedMessages.json').read_text())
    def import_message(entry):
        key, message = entry
        image_count = missing = 0
        if args.apply:
            ref = db.collection('awards').document(year)
            message_ref = ref.collection('messages').document(str(key))
            if not message_ref.get().exists:
                message_ref.create({'id': str(key), 'timestamp': message['timestamp'], 'sender': message['sender'], 'message': message.get('message') or '', 'reactions': message.get('reactions', []), 'labels': message.get('labels', []), 'curated': message.get('curated', False), 'revise': message.get('revise', False), 'previousMessage': message.get('previousMessage'), 'nextMessage': message.get('nextMessage'), 'replyFor': message.get('replyFor')})
        for number, image in enumerate(message.get('images', [])):
            image_count += 1
            source = root / 'photos' / Path(image['url']).name
            if not source.is_file():
                print('Missing image:', source)
                missing += 1
                continue
            if args.apply:
                image_id = f'{key}-{number}'
                image_ref = ref.collection('images').document(image_id)
                if image_ref.get().exists:
                    continue
                destination = f'awards/{year}/images/{image_id}/original'
                bucket.blob(destination).upload_from_filename(str(source))
                image_ref.create({**upload_preview(bucket, destination, source), 'id': image_id, 'messageId': str(key), 'path': destination, 'timestamp': message['timestamp'], 'sender': message['sender'], 'labels': image.get('labels', []), 'guests': image.get('guests', []), 'curated': image.get('curated', message.get('curated', False)), 'revise': message.get('revise', False), 'wrapUp': False})
        return image_count, missing

    print(f'{year}: processing {len(annotations)} messages', flush=True)
    with ThreadPoolExecutor(max_workers=args.workers if args.apply else 1) as pool:
        for index, (image_count, missing) in enumerate(pool.map(import_message, annotations.items()), 1):
            counts['messages'] += 1
            counts['images'] += image_count
            counts['missing'] += missing
            if args.apply and index % 500 == 0:
                print(f'{year}: {index}/{len(annotations)} messages', flush=True)
    if args.apply and not counts['missing']:
        db.collection('awards').document(year).set({'year': year, 'status': 'ready'}, merge=True)
print(json.dumps(counts, indent=2))
if counts['missing']:
    raise SystemExit(1)
