from datetime import datetime, timedelta, timezone
import hashlib
from io import BytesIO
from thumbnails import upload_preview
import json
import os
import re
import tempfile
import zipfile
from pathlib import PurePosixPath
from functools import lru_cache

import firebase_admin
from firebase_admin import firestore, storage
from firebase_functions import https_fn, options
from domain import normalize_message, rankings

firebase_admin.initialize_app()
@lru_cache
def database():
    if os.environ.get('FIRESTORE_EMULATOR_HOST'):
        from google.auth.credentials import AnonymousCredentials
        from google.cloud.firestore import Client
        return Client(project=firebase_admin.get_app().project_id, credentials=AnonymousCredentials())
    return firestore.client()


def authorized(request):
    if not request.auth or request.auth.token.get('dashboard') is not True:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.PERMISSION_DENIED, 'Dashboard access required')


def project(request):
    authorized(request)
    year = str(request.data.get('year', ''))
    if not re.fullmatch(r'\d{4}', year):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'A four-digit year is required')
    return database().collection('awards').document(year)


@https_fn.on_call()
def create_project(request):
    ref = project(request)
    try:
        ref.create({'year': ref.id, 'status': 'empty', 'createdAt': firestore.SERVER_TIMESTAMP})
    except Exception as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ALREADY_EXISTS, 'Project already exists') from exc
    return {'year': ref.id}


@https_fn.on_call(timeout_sec=540, memory=options.MemoryOption.GB_2)
def preprocess(request):
    ref = project(request)
    path = request.data.get('path', '')
    if not path.startswith(f'awards/{ref.id}/imports/') or not path.endswith('/messages.zip'):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Invalid archive path')
    bucket = storage.bucket()
    blob = bucket.blob(path)
    blob.reload()
    generation = blob.generation
    ref.set({'status': 'processing', 'error': None}, merge=True)
    try:
        with tempfile.TemporaryFile() as temp:
            blob.download_to_file(temp, if_generation_match=generation)
            temp.seek(0)
            with zipfile.ZipFile(temp) as archive:
                entries = {item.filename: item for item in archive.infolist() if not item.is_dir()}
                pages = [name for name in entries if re.search(r'(^|/)message_\d+\.json$', name)]
                threads = sorted({str(PurePosixPath(name).parent) for name in pages})
                chosen = request.data.get('thread')
                if len(threads) > 1 and chosen not in threads:
                    ref.set({'status': 'select_thread', 'threads': threads, 'archive': path}, merge=True)
                    return {'threads': threads}
                if not threads:
                    raise ValueError('No Messenger message files found')
                chosen = chosen or threads[0]
                messages = []
                for name in sorted(pages):
                    if str(PurePosixPath(name).parent) == chosen:
                        messages.extend(json.loads(archive.read(name))['messages'])
                for index, raw in enumerate(messages):
                    message_id = hashlib.sha256(json.dumps(raw, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:24]
                    message_ref = ref.collection('messages').document(message_id)
                    data = normalize_message(raw)
                    data['id'] = message_id
                    if not message_ref.get().exists:
                        message_ref.create(data)
                    for photo_index, photo in enumerate(raw.get('photos', [])):
                        uri = photo.get('uri', '')
                        candidates = [uri, str(PurePosixPath(chosen) / 'photos' / PurePosixPath(uri).name)]
                        entry = next((candidate for candidate in candidates if candidate in entries), None)
                        if not entry:
                            matches = [name for name in entries if name.endswith('/photos/' + PurePosixPath(uri).name)]
                            if len(matches) == 1:
                                entry = matches[0]
                        if not entry:
                            raise ValueError(f'Photo missing or ambiguous: {uri}')
                        image_id = f'{message_id}-{photo_index}'
                        image_ref = ref.collection('images').document(image_id)
                        if not image_ref.get().exists:
                            destination = f'awards/{ref.id}/images/{image_id}/original'
                            original = archive.read(entry)
                            bucket.blob(destination).upload_from_string(original, content_type='image/jpeg')
                            preview = upload_preview(bucket, destination, BytesIO(original))
                            image_ref.create({**preview, 'id': image_id, 'messageId': message_id, 'path': destination, 'timestamp': data['timestamp'], 'sender': data['sender'], 'labels': [], 'guests': [], 'curated': False, 'revise': False, 'wrapUp': False})
                    if index % 100 == 0:
                        ref.set({'processed': index, 'total': len(messages)}, merge=True)
                ref.set({'status': 'ready', 'processed': len(messages), 'total': len(messages), 'archive': path, 'threads': []}, merge=True)
                return {'count': len(messages)}
    except Exception as exc:
        ref.set({'status': 'failed', 'error': str(exc)}, merge=True)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INTERNAL, str(exc)) from exc


def annotation_target(request):
    award = project(request)
    image_id = request.data.get('id')
    lease_id = request.data.get('lease')
    if not isinstance(image_id, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', image_id):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Invalid image')
    if not isinstance(lease_id, str) or not re.fullmatch(r'[0-9a-f-]{36}', lease_id):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Invalid reservation')
    return award, award.collection('images').document(image_id), lease_id


def owns_reservation(reservation, request, lease_id):
    return reservation.get('uid') == request.auth.uid and reservation.get('lease') == lease_id


@https_fn.on_call()
def reserve_image(request):
    _, image, lease_id = annotation_target(request)
    release = request.data.get('release') is True

    @firestore.transactional
    def reserve(transaction):
        data = image.get(transaction=transaction).to_dict()
        if data is None:
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Image does not exist')
        current = data.get('reservation', {})
        owned = owns_reservation(current, request, lease_id)
        now = datetime.now(timezone.utc)
        if release:
            if owned:
                transaction.update(image, {'reservation': firestore.DELETE_FIELD})
            return {'reserved': False}
        if current and current['expiresAt'] > now and not owned:
            return {'reserved': False}
        expires = now + timedelta(seconds=75)
        transaction.update(image, {'reservation': {
            'uid': request.auth.uid, 'lease': lease_id, 'expiresAt': expires,
            'name': request.auth.token.get('email') or 'Reviewer',
        }})
        return {'reserved': True, 'expiresAt': int(expires.timestamp() * 1000),
                'revision': data.get('annotationRevision', 0)}

    return reserve(database().transaction())


@https_fn.on_call()
def update_image(request):
    award, image, lease_id = annotation_target(request)
    allowed = {'labels', 'guests', 'curated', 'revise', 'wrapUp'}
    changes = {key: value for key, value in request.data.get('changes', {}).items() if key in allowed}
    if not changes:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Invalid update')

    @firestore.transactional
    def save(transaction):
        data = image.get(transaction=transaction).to_dict() or {}
        reservation = data.get('reservation', {})
        # A gallery star changes no annotations. Respect any active editor.
        if set(changes) == {'wrapUp'} and isinstance(changes['wrapUp'], bool):
            if reservation and reservation['expiresAt'] > datetime.now(timezone.utc):
                raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ABORTED, 'An editor is working on this photo. Try again later.')
            if request.data.get('revision') != data.get('annotationRevision', 0):
                raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ABORTED, 'Selection changed. Refresh and retry.')
            transaction.update(image, {**changes, 'annotationRevision': firestore.Increment(1)})
            return
        if not owns_reservation(reservation, request, lease_id) or reservation['expiresAt'] <= datetime.now(timezone.utc):
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, 'Reserve this image before saving')
        revision = data.get('annotationRevision', 0)
        if request.data.get('revision') != revision:
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ABORTED, 'Annotations changed. Reopen this image to load the latest version.')
        transaction.update(image, {
            **changes, 'annotationRevision': revision + 1,
            'lastAnnotatedBy': request.auth.token.get('email') or 'Reviewer',
        })
        transaction.update(award, {'evaluationStale': True})

    save(database().transaction())
    return {'ok': True}


@https_fn.on_call(timeout_sec=540)
def evaluate_project(request):
    ref = project(request)
    messages = [doc.to_dict() for doc in ref.collection('messages').stream()]
    images = [doc.to_dict() for doc in ref.collection('images').stream()]
    results = rankings(messages, images)
    ref.collection('results').document('current').set({**results, 'computedAt': firestore.SERVER_TIMESTAMP})
    ref.set({'evaluationStale': False}, merge=True)
    return results


@https_fn.on_call()
def manage_member(request):
    """Preserve the identity used by previous awards and face references."""
    authorized(request)
    data = request.data
    action = data.get('action')
    key = data.get('id')
    invalid = https_fn.FunctionsErrorCode.INVALID_ARGUMENT
    if (not isinstance(key, str) or not key.strip() or '/' in key or len(key.encode()) > 1500
            or key in ('.', '..') or re.fullmatch(r'__.*__', key)):
        raise https_fn.HttpsError(invalid, 'Choose a valid member name.')
    ref = database().collection('members').document(key)
    if action in ('archive', 'restore'):
        ref.update({'archived': action == 'archive'})
        return {'id': key}
    if action not in ('create', 'edit'):
        raise https_fn.HttpsError(invalid, 'Unknown member action.')
    if action == 'create' and (key.lower() == 'guest' or key != key.strip()):
        raise https_fn.HttpsError(invalid, 'Choose a unique member name other than Guest.')
    name, color = data.get('displayName'), data.get('color')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        raise https_fn.HttpsError(invalid, 'Enter a display name of up to 100 characters.')
    if not isinstance(color, str) or not re.fullmatch('#[a-fA-F0-9]{6}', color):
        raise https_fn.HttpsError(invalid, 'Choose a valid color.')
    fields = {'displayName': name.strip(), 'color': color}
    if 'avatar' in data:
        fields['avatarPath'] = None
        if data['avatar'] is not None:
            from avatars import encode_avatar
            try:
                jpeg = encode_avatar(data['avatar'])
            except (ValueError, OSError) as exc:
                raise https_fn.HttpsError(invalid, 'Choose a valid avatar image.') from exc
            path = f'members/{key}/avatars/{hashlib.sha256(jpeg).hexdigest()}.jpg'
            storage.bucket().blob(path).upload_from_string(jpeg, content_type='image/jpeg')
            fields['avatarPath'] = path
    if action == 'create':
        from google.api_core.exceptions import AlreadyExists
        try:
            ref.create({**fields, 'name': key, 'referenceImages': [], 'archived': False})
        except AlreadyExists as exc:
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                                      'This member already exists. Edit or restore their profile.') from exc
    else:
        ref.update(fields)
    return {'id': key}


def write_recap_document(ref, data, fields, create=False):
    """Reject stale edits from another dashboard tab, including initial saves."""
    @firestore.transactional
    def save(transaction):
        existing = ref.get(transaction=transaction).to_dict()
        revision = (existing or {}).get('revision', 0)
        if data.get('revision') != revision or (create and existing):
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.ABORTED,
                                      'Another editor saved changes. Reload the recap and try again.')
        if not existing and not create and ref.parent.id == 'recapMedia':
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Upload not found.')
        transaction.set(ref, {**(existing or {}), **fields, 'revision': revision + 1,
                              'updatedAt': firestore.SERVER_TIMESTAMP})
        return {'revision': revision + 1}

    return save(database().transaction())


@https_fn.on_call()
def save_recap(request):
    from recaps import validate_snapshot
    award = project(request)
    if not award.get().exists:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Project not found.')
    try:
        fields = validate_snapshot(request.data, award.id, storage.bucket().name)
    except ValueError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc
    return write_recap_document(award.collection('recaps').document('current'), request.data, fields)


@https_fn.on_call()
def manage_recap_media(request):
    from google.api_core.exceptions import NotFound
    from recaps import media_labels, upload_fields
    award = project(request)
    if not award.get().exists:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Project not found.')
    data = request.data
    key = data.get('id')
    if not isinstance(key, str) or not re.fullmatch(r'[0-9a-f-]{36}', key):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Invalid upload ID.')
    ref = award.collection('recapMedia').document(key)
    create = data.get('action') == 'register'
    try:
        fields = {'labels': media_labels(data)}
        if create:
            blob = storage.bucket().blob(f'awards/{award.id}/recap/{key}')
            blob.reload()
            fields.update(upload_fields(blob, data), createdAt=firestore.SERVER_TIMESTAMP)
        elif data.get('action') != 'tag':
            raise ValueError('Invalid upload action.')
    except ValueError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc
    except NotFound as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Upload not found.') from exc
    return write_recap_document(ref, data, fields, create=create)
