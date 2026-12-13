"""Pure helpers shared by Messenger imports and evaluation."""
import re


def repair_text(value):
    if not isinstance(value, str):
        return value
    # Repair UTF-8 byte runs independently, preserving adjacent Unicode text.
    def decode(match):
        try:
            return match[0].encode('latin-1').decode('utf-8')
        except UnicodeDecodeError:
            return match[0]

    return re.sub(r'[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}', decode, value)


def normalize_message(message):
    text = repair_text(message.get('content', ''))
    labels = [label for label in ('khh', 'megbasztad') if label in text.lower()]
    if message.get('photos'):
        labels.append('image')
    return {
        'timestamp': message['timestamp_ms'],
        'sender': repair_text(message.get('sender_name', '')),
        'message': text,
        'reactions': [repair_text(item.get('actor', '')) for item in message.get('reactions', [])],
        'labels': labels,
        'curated': False,
        'revise': False,
    }


def evaluate(messages, images):
    by_message = {}
    for image in images:
        by_message.setdefault(image['messageId'], []).append(image)
    results = {}
    streaks = {}
    for message in sorted(messages, key=lambda item: (item['timestamp'], item['id'])):
        sender = message['sender']
        result = results.setdefault(sender, {'images': 0, 'reactionGet': 0, 'reactionGive': 0, 'streak': 0, 'labels': {}})
        photos = by_message.get(message['id'], [])
        for member in streaks:
            if member != sender or not photos:
                streaks[member] = 0
        if photos:
            streaks[sender] = streaks.get(sender, 0) + 1
            result['streak'] = max(result['streak'], streaks[sender])
        result['images'] += len(photos)
        result['reactionGet'] += len(message.get('reactions', []))
        for reaction in message.get('reactions', []):
            target = results.setdefault(reaction, {'images': 0, 'reactionGet': 0, 'reactionGive': 0, 'streak': 0, 'labels': {}})
            target['reactionGive'] += 1
        labels = set(message.get('labels', []))
        for photo in photos:
            labels.update(photo.get('labels', []))
        for label in labels:
            result['labels'][label] = result['labels'].get(label, 0) + 1
    return results


def rankings(messages, images):
    """Match the legacy first-photo convention for group and pair awards."""
    from collections import Counter, defaultdict
    from datetime import datetime
    from itertools import combinations
    from statistics import mean
    from zoneinfo import ZoneInfo

    personal = evaluate(messages, images)
    first = {}
    for image in sorted(images, key=lambda row: row['id']):
        first.setdefault(image['messageId'], image)
    groups, success, kissing = (defaultdict(list) for _ in range(3))
    guests, pairs, empty, months, days = (Counter() for _ in range(5))
    local = ZoneInfo('Europe/Budapest')
    for message in messages:
        photo = first.get(message['id'])
        if not photo:
            continue
        date = datetime.fromtimestamp(message['timestamp'] / 1000, local)
        days[date.date().isoformat()] += 1
        months[date.strftime('%Y-%m')] += 1
        sender = message['sender']
        people = photo.get('guests') or []
        groups[sender].append(len(people))
        empty[sender] += not people
        named = {}
        for person in people:
            name = person.get('name')
            if name and name != 'guest':
                named.setdefault(name, bool(person.get('is_kissing')))
        pairs.update(combinations(sorted(named), 2))
        for name, kissed in named.items():
            kissing[name].append(kissed)
            guests[name] += name != sender
        others = [p for p in people if p.get('name') != sender]
        if len(others) > 1:
            success[sender].append(mean(bool(p.get('is_kissing')) for p in others))

    for name in personal.keys() | kissing.keys():
        row = personal.setdefault(name, dict(images=0, reactionGet=0, reactionGive=0, streak=0, labels={}))
        sizes = groups[name]
        counts = [max(0, n - 1) for n in sizes]
        row.update(groupCounter=mean(counts or [0]), maxGroupSize=max(counts, default=0),
                   avgGroupSize=mean(sizes or [0]), asGuest=guests[name], bigSpammer=empty[name],
                   memberKissingSuccess=mean(kissing[name] or [0]),
                   groupKissingSuccess=mean(success[name] or [0]))
    return {'personal': personal, 'months': dict(sorted(months.items())),
            'days': dict(sorted(days.items())),
            'pairs': [{'members': list(pair), 'count': count} for pair, count in pairs.most_common()]}
