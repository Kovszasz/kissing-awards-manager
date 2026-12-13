"""Create a dashboard user with Firebase Admin credentials."""
import argparse
import getpass
import os
from pathlib import Path

import firebase_admin
from firebase_admin import auth, credentials

DEFAULT_KEY = Path(__file__).resolve().parents[1] / 'servicekey.json'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True, help='Firebase project ID')
    parser.add_argument('--email', required=True)
    parser.add_argument('--credentials', type=Path, help='Service account JSON file')
    args = parser.parse_args()

    credential = None
    if args.credentials:
        key_path = args.credentials.expanduser()
    elif os.environ.get('FIREBASE_AUTH_EMULATOR_HOST'):
        key_path = None
    elif os.environ.get('GOOGLE_APPLICATION_CREDENTIALS'):
        key_path = Path(os.environ['GOOGLE_APPLICATION_CREDENTIALS']).expanduser()
    else:
        key_path = DEFAULT_KEY if DEFAULT_KEY.is_file() else None

    if key_path:
        try:
            credential = credentials.Certificate(str(key_path))
        except (OSError, ValueError) as error:
            parser.error(f'Cannot load service account credentials from {key_path}: {error}')
        if credential.project_id != args.project:
            parser.error(f'Service account belongs to {credential.project_id}, not {args.project}')

    firebase_admin.initialize_app(credential, options={'projectId': args.project})
    password = getpass.getpass('Password: ')
    user = auth.create_user(email=args.email, password=password)
    try:
        auth.set_custom_user_claims(user.uid, {'dashboard': True})
    except Exception:
        print(f'Account {user.uid} was created, but dashboard access could not be granted. '
              'Remove or update the account before retrying.')
        raise
    print(f'Created dashboard user {user.uid}')


if __name__ == '__main__':
    main()
