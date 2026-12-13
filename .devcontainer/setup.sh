#!/usr/bin/env bash
set -euo pipefail
npm ci
bash scripts/prepare-functions.sh
