FIREBASE := npx -y firebase-tools@15.39.0
FIREBASE_PROJECT ?= kissing-awards
EMULATOR_PROJECT ?= demo-kissing-awards

.PHONY: prepare-functions deploy deploy-hosting deploy-functions deploy-db deploy-storage deploy-firestore deploy-realtime build emulate check-project check-web-config

check-project:
	@test -n "$(FIREBASE_PROJECT)" || { echo 'Set FIREBASE_PROJECT to the Firebase project ID.' >&2; exit 1; }

check-web-config: check-project
	@FIREBASE_PROJECT="$(FIREBASE_PROJECT)" node scripts/check-deploy-config.mjs

build: check-web-config
	VITE_USE_EMULATORS=false npm run build

deploy-hosting: build
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only hosting

deploy-functions: check-project prepare-functions
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only functions

deploy-firestore: check-project
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only firestore:rules

deploy-storage: check-project
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only storage

deploy-realtime: check-project
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only database

deploy-db: check-project
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only firestore:rules,storage,database

deploy: build prepare-functions
	$(FIREBASE) deploy --project "$(FIREBASE_PROJECT)" --only hosting,functions,firestore:rules,storage,database $(if $(filter 1,$(DRY_RUN)),--dry-run)

prepare-functions:
	bash scripts/prepare-functions.sh

emulate: prepare-functions
	$(FIREBASE) emulators:start --project "$(EMULATOR_PROJECT)"

.PHONY: build-recap deploy-recap
build-recap: check-web-config
	VITE_USE_EMULATORS=false npm run build:recap

deploy-recap: build-recap
	$(FIREBASE) deploy --config firebase.recap.json --project "$(FIREBASE_PROJECT)" --only hosting:recap $(if $(filter 1,$(DRY_RUN)),--dry-run)
