import inspect
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))
import main
from recaps import media_labels, upload_fields, validate_snapshot


class RecapTest(unittest.TestCase):
    def test_only_dashboard_users_can_manage_recaps(self):
        for handler in (main.save_recap, main.manage_recap_media):
            for auth in (None, SimpleNamespace(token={'dashboard': False}), SimpleNamespace(token={'dashboard': 'false'})):
                with self.assertRaises(main.https_fn.HttpsError) as error:
                    inspect.unwrap(handler)(SimpleNamespace(auth=auth, data={'year': '2024'}))
                self.assertEqual(error.exception.code, main.https_fn.FunctionsErrorCode.PERMISSION_DENIED)

    def test_upload_metadata_and_labels(self):
        blob = SimpleNamespace(content_type='video/mp4', size=1024, name='awards/2024/recap/clip')
        data = {'labels': ['outro', ' party ', 'outro'], 'duration': 3.5, 'filename': 'last.mp4'}
        self.assertEqual(media_labels(data), ['outro', 'party'])
        self.assertEqual(upload_fields(blob, data)['duration'], 3.5)
        for seconds in (None, -1, 0, float('nan'), 601, True):
            with self.assertRaises(ValueError):
                upload_fields(blob, {**data, 'duration': seconds})
        for mime, size in [('text/html', 33), ('image/svg+xml', 32), ('image/jpeg', 0),
                           ('image/png', 21 * 1024**2), ('video/mp4', 101 * 1024**2)]:
            with self.assertRaises(ValueError):
                upload_fields(SimpleNamespace(content_type=mime, size=size), data)

    def test_validate_snapshot(self):
        asset = {'src': 'gs://bucket/awards/2024/recap/cup', 'seconds': 5}
        settings = {'pace': 1, 'fit': 'contain', 'palette': 'classic', 'title': 'Awards', 'credits': ''}
        config = {'year': '2024', 'version': 1, 'settings': settings,
                  'members': [{'avatar': 'gs://bucket/members/A/avatars/profile.jpg', 'id': 'A',
                               'name': 'Alice', 'color': '#a83353', 'images': 55, 'rate': .5}],
                  'stories': [{'id': 'cup', 'kind': 'cup', 'title': 'Cup', 'seconds': 5, 'media': [asset]}]}
        data = {'config': config, 'editor': {'order': {}, 'settings': settings}}
        self.assertEqual(validate_snapshot(data, '2024', 'bucket'), data)
        for changes in ({'settings': {**settings, 'palette': 'unknown'}}, {'order': {'main-1': 42}},
                        {'previousTotal': -1}, {'newcomers': 'A'}):
            with self.assertRaises(ValueError):
                validate_snapshot({**data, 'editor': {**data['editor'], **changes}}, '2024', 'bucket')
        for url in ('https://example.test/photo', 'gs://other/awards/2024/recap/a',
                    'gs://bucket/awards/2024/recap/../imports/a', 'gs://bucket/awards/2025/images/b'):
            asset['src'] = url
            with self.assertRaises(ValueError):
                validate_snapshot(data, '2024', 'bucket')

    @patch.object(main, 'database')
    @patch.object(main.firestore, 'transactional', lambda fn: fn)
    def test_saved_revision_rejects_lost_updates(self, db):
        ref = db.return_value.document.return_value
        ref.get.return_value.to_dict.return_value = {'revision': 3}
        with self.assertRaises(main.https_fn.HttpsError) as error:
            main.write_recap_document(ref, {'revision': 2}, {})
        self.assertEqual(error.exception.code, main.https_fn.FunctionsErrorCode.ABORTED)
        db.return_value.transaction.return_value.set.assert_not_called()
        self.assertEqual(main.write_recap_document(ref, {'revision': 3}, {}), {'revision': 4})
