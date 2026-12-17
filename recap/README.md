# Kissing Awards Wrapped

The [manager](https://kissing-awards.web.app) and the [interactive recap](https://kissing-awards-wrapped.web.app/recap/2024) share one Firebase project. Each site has its own sign-in session. Use a dashboard account on both.

## Prepare a year

1. Open a project in the manager. In **Gallery**, star photos for the shortlist. In a photo’s **+ Recap tag** menu, select a placement to star and tag the photo together. The same menu is available under **Review details** in Processor. Save the review there.
2. Open **Recap**. **Media** lists starred photos and uploads. Filter to **Unassigned** to find items with no placement. A photo can appear in more than one story. Removing its last placement keeps it in the shortlist until you remove its star.
3. In **Stories**, the numbered blocks follow the original Hungarian awards film. Select a story name to jump to it in the preview. The **+** button attaches something from Media or accepts a new file. Use the arrows under each thumbnail to change the order within a placement.
4. Use **+ Upload** for a separate trophy photo or the closing clip. Images accept JPEG, PNG and WebP up to 20 MB. Videos accept MP4 and WebM up to 100 MB and ten minutes. Use a codec supported by the viewer’s browser. Multiple clips play in order, muted. Remove a placement to keep an upload in the library without including it in the recap.
5. The preview uses the latest evaluation. On an unevaluated project you can organize media first. **Evaluate** writes fresh rankings and enables the preview, export and save. When the manager warns that rankings are stale, review them before choosing **Re-evaluate**.
6. In **Style & details**, edit the opening title, palette, photo fit, speed, credits, previous total and new members. The last two default to a comparison with the previous year's evaluation, when available. Group shots and the KHH cutaway always show the entire image. The closing clip retains its measured duration.
7. **Export JSON** downloads the current draft as Remotion input props. **Save recap** updates the private snapshot for that year. If another editor has already saved a revision, reload it before saving again.

Gallery tags, media tags and uploads persist when you change them. Photo order and styling are local edits until **Save recap**. If you change tags or rankings after a save, save again to update the hosted stories.

## Placement tags

The numbers identify third, second and first place, in reveal order. Tags are case-sensitive. Custom tags can coexist with the placements.

| Gallery or upload tag | Story |
| --- | --- |
| `kozos-3`, `kozos-2`, `kozos-1` | Shared appearances, with the corresponding pair and count |
| `group-3`, `group-2`, `group-1` | Largest group photos |
| `khh-3` | Cutaway after the KHH podium |
| `reaction-3`, `reaction-2`, `reaction-1` | Most reactions on a photo post |
| `main-3`, `main-2`, `main-1` | Main award for most submitted photos |
| `cup` | Winner's cup image, with an illustrated trophy as the default |
| `outro` | Optional closing video after the New Year's wish |

The opening, participant list, activity summaries, shared appearances, guest and spam awards, reaction counts, streaks, success rates, KHH, main winners, closing charts and last-place story come from processed results. For a group or reaction placement, the first tagged gallery photo determines the sender and the people or reaction count. Messenger counts reactions per post. The manager can infer missing reaction placements from its loaded posts. The automatic web preview only reads posts needed for explicitly tagged reaction photos.

## Watch a recap

Visit `/recap/<year>` on Wrapped. Before the first save, **Auto preview** builds the stories from the latest evaluation, current tags and default settings without writing anything. A saved snapshot takes precedence. **Open JSON** previews a local export for that year without publishing it. Missing portraits show initials. Each time the viewer loads, it checks member profiles for new avatars.

Use the side arrows, tap the sides, swipe, or press the left or right arrow key to change stories. Tap the center or press Space to play or pause. Drag along the top progress segments to seek. The story count opens the chapter list.

## Run inside the devcontainer

Run commands from the repository root. The devcontainer setup runs `npm ci` and prepares the Python Functions environment. See the [manager instructions](../README.md) for seed data and dashboard accounts.

- `make emulate` starts the demo Firebase services.
- `npm run dev` starts the manager on port 5173.
- `npm run dev:recap` starts Wrapped on port 5174. Open [a local year](http://localhost:5174/recap/2024).
- `npm run studio` opens the sample composition in Remotion Studio on port 3000.
- `npm run studio:recap -- /path/to/kissing-awards-2024.json` launches Studio with an exported recap. For a live export, configure the corresponding Firebase web app settings in the root environment and run `VITE_USE_EMULATORS=false npm run studio:recap -- /path/to/kissing-awards-2024.json`.

The export wrapper prompts in the terminal for a dashboard sign-in and fetches the referenced media into a temporary directory. It rewrites paths only in temporary props and cleans up on normal Studio exit. Keep the local Studio server private. The export can contain member names, rankings and file paths. Keep JSON files and any rendered media out of source control and Hosting directories.

## Data and rendering

The manager, hosted player and Studio use the same portrait composition, **KissingAwards**, at 1080 × 1920 and 30 fps. There is no soundtrack. [The generator](../src/recap.js) builds versioned `{ config }` input props with the year, settings, members and ordered stories. [The shared model](src/model.ts) defines the schema, validates imports and converts seconds to frame ranges. Motion and styling live in [the composition](src/Composition.tsx), the scene components and the original VectorCraft artwork under `src/art`.

- `awards/{year}/recaps/current` holds the config, editor inputs, revision and update time. The `save_recap` callable uses a transaction to detect simultaneous edits.
- `awards/{year}/recapMedia/{id}` holds metadata and labels registered through `manage_recap_media`. Uploads are stored under `awards/{year}/recap/{id}` in Cloud Storage. Gallery images stay at their existing paths.
- All media links in exports use `gs://`. The player signs in with Firebase Auth and requests blobs through the Firebase Storage SDK. The browser releases object URLs when a view unmounts. No download tokens, chat text or face matching references are included in the config.
- Only accounts with the `dashboard` claim set to `true` have access. The static sites contain the application code and artwork. Yearly data and photos are fetched after authorization.

## Deployment and verification

The root `firebase.json` deploys the manager. `firebase.recap.json` deploys only `recap/dist` to the separate `recap` target mapped in `.firebaserc` to `kissing-awards-wrapped`. Its rewrite serves the viewer for deep links. Both builds read the root Vite environment. Set `VITE_RECAP_FIREBASE_APP_ID` and `VITE_RECAP_ORIGIN` to override the Wrapped app ID and manager link for another project. Configure its hosting target and allow the origin in any custom bucket CORS policy.

Run `npm test`, `functions/venv/bin/python -m unittest discover -s tests` and `npm run lint -w recap` first. Use `make deploy-recap DRY_RUN=1` to validate the Wrapped target. To deploy only the recap backend followed by the two sites, run these from the root with an authenticated Firebase CLI.

```sh
make prepare-functions
npx -y firebase-tools@15.39.0 deploy --project kissing-awards --only functions:save_recap,functions:manage_recap_media,storage
make deploy-hosting
make deploy-recap
```

A Hosting deploy does not create, evaluate or save any award year.
