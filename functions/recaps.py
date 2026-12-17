"""Validation for the dashboard's private recap snapshots and upload library."""
import json
import math
import re

IMAGE_TYPES = {'image/jpeg', 'image/png', 'image/webp'}
VIDEO_TYPES = {'video/mp4', 'video/webm'}


def upload_fields(blob, data):
    # Read MIME type and size from Storage, never from the client's form.
    if blob.content_type in IMAGE_TYPES and 0 < blob.size <= 20 * 1024**2:
        kind, duration = 'image', None
    elif blob.content_type in VIDEO_TYPES and 0 < blob.size <= 100 * 1024**2:
        kind, duration = 'video', data.get('duration')
        if type(duration) not in (int, float) or not 1 / 30 <= duration <= 600:
            raise ValueError('Choose a playable video up to 10 minutes long.')
    else:
        raise ValueError('Choose a JPEG, PNG or WebP up to 20 MB or an MP4 or WebM up to 100 MB.')
    filename = data.get('filename')
    if not isinstance(filename, str) or not 1 <= len(filename) <= 255:
        raise ValueError('Invalid file name.')
    return {'path': blob.name, 'kind': kind, 'duration': duration, 'filename': filename}


def media_labels(data):
    labels = data.get('labels')
    if not isinstance(labels, list) or len(labels) > 40 or not all(
            isinstance(tag, str) and 1 <= len(tag.strip()) <= 80 for tag in labels):
        raise ValueError('Use up to 40 tags of at most 80 characters each.')
    return list(dict.fromkeys(tag.strip() for tag in labels))


def validate_settings(settings):
    if (not isinstance(settings, dict) or settings.get('palette') not in ('classic', 'citrus', 'dusk')
            or type(settings.get('pace')) not in (int, float) or settings['pace'] not in (0.8, 1, 1.25)
            or settings.get('fit') not in ('cover', 'contain')
            or not isinstance(settings.get('title'), str) or len(settings['title']) > 24
            or not isinstance(settings.get('credits'), str) or len(settings['credits']) > 96):
        raise ValueError('Check the recap style settings.')


def validate_snapshot(data, year, bucket):
    config, editor = data.get('config'), data.get('editor')
    if not isinstance(config, dict) or config.get('version') != 1 or config.get('year') != year:
        raise ValueError('Check the recap year and version.')
    if not isinstance(editor, dict) or not isinstance(editor.get('order'), dict):
        raise ValueError('Invalid editor settings.')
    validate_settings(config.get('settings'))
    validate_settings(editor.get('settings'))
    total, names = editor.get('previousTotal'), editor.get('newcomers')
    if total is not None and (type(total) is not int or total < 0):
        raise ValueError('Use a whole number for the previous year’s total.')
    if names is not None and (not isinstance(names, list) or not all(isinstance(s, str) for s in names)):
        raise ValueError('Invalid new member selection.')
    for ids in editor['order'].values():
        if not isinstance(ids, list) or not all(isinstance(s, str) for s in ids):
            raise ValueError('Invalid photo order.')
    if len(json.dumps([config, editor], ensure_ascii=False).encode()) > 750000:
        raise ValueError('This recap is too large. Remove some media and try again.')

    def validate_path(src, member=False):
        root = f'gs://{bucket}/'
        prefix = 'members/[^/]+/avatars/' if member else f'awards/{year}/(images|recap)/'
        if (not isinstance(src, str) or not src.startswith(root) or
                not re.fullmatch(prefix + '.+', src[len(root):]) or
                any(part in ('', '.', '..') for part in src[len(root):].split('/'))):
            raise ValueError('Use private Storage links from this project.')

    try:
        if not isinstance(config['members'], list) or not isinstance(config['stories'], list) or not config['stories']:
            raise ValueError('A recap needs at least one story.')
        for member in config['members']:
            if (not isinstance(member['id'], str) or not isinstance(member['name'], str)
                    or not re.fullmatch('#[a-fA-F0-9]{6}', member['color'])
                    or not math.isfinite(member['images']) or not math.isfinite(member['rate'])):
                raise ValueError('Invalid member data.')
            if member['avatar'] is not None:
                validate_path(member['avatar'], member=True)
        seen = set()
        for story in config['stories']:
            if (not isinstance(story['id'], str) or not story['id'] or story['id'] in seen
                    or not isinstance(story['title'], str) or story['kind'] not in (
                        'cover', 'welcome', 'roster', 'stats', 'award', 'podium', 'feature',
                        'main', 'cup', 'totals', 'rates', 'last', 'wish', 'outro')):
                raise ValueError('Invalid recap story.')
            seen.add(story['id'])
            if not math.isfinite(story['seconds']) or story['seconds'] < 1 / 30:
                raise ValueError('Invalid story timing.')
            for media in story.get('media', []):
                validate_path(media['src'])
                if not math.isfinite(media['seconds']) or media['seconds'] < 1 / 30:
                    raise ValueError('Invalid media timing.')
    except (AttributeError, KeyError, TypeError) as exc:
        raise ValueError('Incomplete recap. Reload the editor and try again.') from exc
    return {'config': config, 'editor': editor}
