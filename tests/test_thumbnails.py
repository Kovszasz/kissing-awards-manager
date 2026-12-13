from io import BytesIO
from unittest import TestCase
from unittest.mock import Mock

from PIL import Image
from functions.thumbnails import upload_preview


class PreviewTest(TestCase):
    def test_preview(self):
        bucket = Mock()
        source = BytesIO()
        Image.new('RGB', (1600, 800)).save(source, 'JPEG')
        path = 'awards/2025/images/1/original'
        self.assertEqual(upload_preview(bucket, path, source),
                         {'thumbnailPath': 'awards/2025/images/1/preview.jpg'})
        data = bucket.blob.return_value.upload_from_string.call_args.args[0]
        self.assertEqual(Image.open(BytesIO(data)).size, (480, 240))
        self.assertEqual(upload_preview(bucket, path, BytesIO(b'invalid')), {})
