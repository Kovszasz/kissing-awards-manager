"""Generate reviewable image suggestions locally."""
import argparse
import io
import os
import sys

import firebase_admin
from firebase_admin import credentials, firestore, storage
from google.auth.credentials import AnonymousCredentials
from PIL import Image, ImageOps


class EmulatorCredentials(credentials.Base):
    def get_credential(self):
        return AnonymousCredentials()


class Detector:
    def __init__(self, members, bucket):
        import face_recognition
        import numpy as np
        import torch
        from transformers import OwlViTForObjectDetection, OwlViTProcessor

        self.face = face_recognition
        self.torch = torch
        self.device = 'cuda' if torch.cuda.is_available() else 'cpu'
        model = 'google/owlvit-large-patch14'
        self.processor = OwlViTProcessor.from_pretrained(model)
        self.model = OwlViTForObjectDetection.from_pretrained(model).to(self.device).eval()
        self.references = []
        for member in members:
            if member.to_dict().get("archived"):
                continue
            for path in member.to_dict().get('referenceImages', []):
                with Image.open(io.BytesIO(bucket.blob(path).download_as_bytes())) as raw:
                    image = ImageOps.exif_transpose(raw).convert('RGB')
                self.references.extend((member.id, code) for code in self.face.face_encodings(np.array(image)))

    def detect(self, image, prompts, threshold):
        inputs = self.processor(text=[prompts], images=image, return_tensors='pt').to(self.device)
        with self.torch.inference_mode():
            output = self.model(**inputs)
        sizes = self.torch.tensor([[image.height, image.width]], device=self.device)
        return self.processor.post_process_object_detection(output, threshold=threshold, target_sizes=sizes)[0]

    def annotate(self, image):
        import numpy as np

        detections = self.detect(image, ['head', 'excavator'], 0.14)
        labels, guests = set(), []
        for box, label in zip(detections['boxes'].tolist(), detections['labels'].tolist()):
            if label == 1:
                labels.add('excavator')
                continue
            bounds = [max(0, min(limit, round(value))) for value, limit in zip(box, image.size * 2)]
            x1, y1, x2, y2 = bounds
            if x1 >= x2 or y1 >= y2:
                continue
            crop = image.crop(bounds)
            encodings = self.face.face_encodings(np.array(crop))
            name = 'guest'
            if encodings and self.references:
                names, known = zip(*self.references)
                distances = self.face.face_distance(np.array(known), encodings[0])
                nearest = int(distances.argmin())
                if distances[nearest] <= 0.6:
                    name = names[nearest]
            scores = self.detect(crop, ['kiss lips'], 0.10)['scores'].tolist()
            guests.append({'name': name, 'box': [value / limit for value, limit in zip(bounds, image.size * 2)],
                           'is_kissing': bool(scores), 'score': max(scores, default=0)})
        return {'labels': sorted(labels), 'guests': guests}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--year', required=True)
    parser.add_argument('--project', default='demo-kissing-awards')
    parser.add_argument('--bucket')
    parser.add_argument('--live', action='store_true', help='Use application default credentials against a live project')
    parser.add_argument('--limit', type=int)
    args = parser.parse_args()
    if not args.year.isascii() or not args.year.isdecimal() or len(args.year) != 4:
        parser.error('year must contain four digits')
    if args.live and (args.project.startswith('demo-') or not args.bucket):
        parser.error('--live requires a live --project and an explicit --bucket')
    if not args.live:
        os.environ.setdefault('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080')
        host = os.environ.get('FIREBASE_STORAGE_EMULATOR_HOST', '127.0.0.1:9199')
        os.environ.setdefault('STORAGE_EMULATOR_HOST', f'http://{host}')
    firebase_admin.initialize_app(None if args.live else EmulatorCredentials(), options={
        'projectId': args.project, 'storageBucket': args.bucket or f'{args.project}.appspot.com',
    })
    db, bucket = firestore.client(), storage.bucket()
    award = db.collection('awards').document(args.year)
    if (award.get().to_dict() or {}).get('status') != 'ready':
        parser.error('the award must be imported and ready')
    detector = None
    processed = failures = 0

    @firestore.transactional
    def save(transaction, reference, suggestions):
        current = reference.get(transaction=transaction).to_dict()
        if current and not current.get('curated') and 'suggestions' not in current:
            transaction.update(reference, {'suggestions': suggestions})
            return True
        return False

    for snapshot in award.collection('images').get():
        if args.limit is not None and processed >= args.limit:
            break
        item = snapshot.to_dict()
        if item.get('curated') or 'suggestions' in item:
            continue
        if detector is None:
            detector = Detector(db.collection('members').stream(), bucket)
        try:
            with Image.open(io.BytesIO(bucket.blob(item['path']).download_as_bytes())) as raw:
                image = ImageOps.exif_transpose(raw).convert('RGB')
            if save(db.transaction(), snapshot.reference, detector.annotate(image)):
                processed += 1
        except Exception as exc:
            failures += 1
            print(f'{snapshot.id}: {exc}', file=sys.stderr)
    print(f'Saved suggestions for {processed} images, {failures} failed.')
    return int(bool(failures))


if __name__ == '__main__':
    sys.exit(main())
