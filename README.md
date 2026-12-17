# Kissing Awards Manager

A Vue and Firebase workspace for yearly Messenger exports.

## Local development

Use the devcontainer, or install Node 24, Python 3.12 and Java 21. Run `npm install`, run `make prepare-functions` with Python 3.12 available. Start the Firebase emulators with `npx -y firebase-tools@15.39.0 emulators:start --project demo-kissing-awards`, then run `npm run dev`. The app defaults to emulator connections. Copy `.env.example` to `.env.local` for configuration.

Create a dashboard user with `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 python scripts/add_user.py --project demo-kissing-awards --email person@example.com`. Install the Admin SDK from `functions/requirements.txt` in the Python environment running scripts.

Preview legacy migration with `python scripts/migrate_legacy.py --project demo-kissing-awards`. Pass `--apply` to import. Set the Firebase emulator host variables and `--bucket demo-kissing-awards.appspot.com` to target the emulators, or configure application default credentials and explicitly provide the live project and bucket.

For deployment, set `VITE_USE_EMULATORS=false` and the Firebase web app settings in `.env.local`, configure the Firebase project and bucket, enable email/password authentication, disable client signup, then build and deploy Hosting, Functions, Firestore rules, and Storage rules with the Firebase CLI. Provision dashboard users with `python scripts/add_user.py --project <project-id> --email <email>`. The script uses `servicekey.json` in the project root when available. You can instead pass `--credentials /path/to/key.json` or set `GOOGLE_APPLICATION_CREDENTIALS`. If neither is set, it uses application default credentials.

## Yearly recaps

Open **Recap** in a project to arrange starred photos, add tagged uploads, preview the generated stories and save or export a Remotion config. The [Wrapped site](https://kissing-awards-wrapped.web.app/recap/2024) uses the same dashboard accounts with a separate session. Before the first save it generates a read-only preview from the year's existing rankings and tagged media.

Run `npm run dev:recap` for the local viewer and `npm run studio` for Remotion Studio. The viewer has a separate Firebase Hosting target. Use `make deploy-recap DRY_RUN=1` to check it and `make deploy-recap` to publish it. See the [recap guide](recap/README.md) for the placement tags, Studio export workflow, data layout and deployment commands.

## Automatic annotation

Activate the environment with `source functions/venv/bin/activate`, then run `python -m pip install cmake` and `python -m pip install -r scripts/requirements-annotation.txt`. Building dlib from source requires a C++ compiler. With the Firestore and Storage emulators running and an imported award ready, run `functions/venv/bin/python scripts/auto_annotate.py --year 2025 --limit 5`. Omit the limit to process the year. The first run downloads OWL-ViT model weights. Existing member reference images are used for matching, and unmatched faces are marked as guests. In the Processor, use **Apply auto-annotation suggestions**, review them, and save. Existing manual boxes take precedence.

## Collaborating on images

The Processor reserves the open image for one browser tab at a time. It skips images reserved by other reviewers when choosing an available image. Reservations expire after 75 seconds without renewal, and the server checks the reservation and annotation revision on every save. The Gallery shows live viewing, selection, and labeling activity, alongside the last saved reviewer.

The local Realtime Database emulator runs on port 9000. For a live deployment, create the Realtime Database, set `VITE_FIREBASE_DATABASE_URL` to its URL, and deploy `database.rules.json` with the other Firebase rules.

## Deployment targets

Run `make deploy DRY_RUN=1` to validate the build, rules and Functions discovery without publishing. Both the full deploy and Functions deploy prepare the Python environment automatically.

Set the live Firebase web configuration in `.env.local` or `.env.production`, then use `make deploy FIREBASE_PROJECT=<project-id>` to build and deploy Hosting, Functions, Firestore rules, Storage rules, and Realtime Database rules. The web configuration must use the same project ID. The build always disables emulator connections.

Use `make deploy-hosting`, `make deploy-functions`, `make deploy-db`, `make deploy-firestore`, `make deploy-storage`, or `make deploy-realtime` with the same `FIREBASE_PROJECT` argument to deploy individual services. `make emulate` starts the local emulators with the demo project, and accepts an `EMULATOR_PROJECT` override. The project and its services must already be configured in Firebase.

## Gallery and review

The gallery opens first. Filter by message or image tag, search by person, and star a photo to select it for the wrap-up. Use the Wrap-up filter to see the shortlist. A star is saved immediately. Open a photo in Processor to edit names, labels and kissing status. Tap an existing box to focus its name. Draw a new box by dragging. Save before navigating away. Legacy boxes use original image pixels and new boxes use fractions, so existing imports need no rewrite.

Authenticated browser downloads require bucket CORS. Merge the origins in cors.json with any existing bucket policy before applying it with `gcloud storage buckets update gs://YOUR_BUCKET --cors-file=cors.json`. Deploy Hosting and Functions together for the updated star and rankings operations.

Evaluation uses the first photo in each post for group and pair awards, all photos for image totals, and Budapest time for activity. Kissing rates use observed annotations, counting each named person once per post. Group rates average the fraction of kissing guests in posts with at least two people besides the sender.

Run `node --test tests/*.test.js` and `functions/venv/bin/python -m unittest discover -s tests` inside the devcontainer.
