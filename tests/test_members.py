import base64
import inspect
import io
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))
import main


class MembersTest(unittest.TestCase):
    @patch.object(main.storage, 'bucket')
    @patch.object(main, 'database')
    def test_profile(self, db, bucket):
        img = io.BytesIO()
        Image.new('RGB', (512, 512)).save(img, 'JPEG')
        request = SimpleNamespace(auth=SimpleNamespace(token={'dashboard': True}), data={
            'action': 'create', 'id': 'Test', 'displayName': 'Test Name',
            'color': '#3366cc', 'avatar': base64.b64encode(img.getvalue()).decode()
        })
        manage = inspect.unwrap(main.manage_member)
        manage(request)
        doc = db.return_value.collection.return_value.document.return_value
        profile = doc.create.call_args.args[0]
        self.assertTrue(profile['avatarPath'].startswith('members/Test/avatars/'))
        self.assertEqual(profile['color'], '#3366cc')
        for action in ('archive', 'restore'):
            request.data = {'action': action, 'id': 'Test'}
            manage(request)
            doc.update.assert_called_with({'archived': action == 'archive'})
