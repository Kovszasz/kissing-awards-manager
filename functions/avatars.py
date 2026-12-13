import base64
from io import BytesIO

from PIL import Image


def encode_avatar(payload):
    if not isinstance(payload, str) or len(payload) > 1500000:
        raise ValueError('Invalid avatar')
    with Image.open(BytesIO(base64.b64decode(payload, validate=True)), formats=['JPEG']) as image:
        if image.size != (512, 512):
            raise ValueError('Expected a square profile image')
        output = BytesIO()
        image.convert('RGB').save(output, 'JPEG', quality=92)
        return output.getvalue()
