"""Small gallery previews stored alongside originals."""
from io import BytesIO
from pathlib import PurePosixPath
import warnings

from PIL import Image, ImageOps


def upload_preview(bucket, original_path, source):
    path = str(PurePosixPath(original_path).with_name('preview.jpg'))
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(source) as image:
                image.thumbnail((480, 480))
                preview = ImageOps.exif_transpose(image).convert('RGB')
                stream = BytesIO()
                preview.save(stream, format='JPEG', quality=82)
    except (OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        return {}
    bucket.blob(path).upload_from_string(stream.getvalue(), content_type='image/jpeg')
    return {'thumbnailPath': path}
