#!/usr/bin/env bash
set -euo pipefail

venv=functions/venv
# Re-running venv with a different Python rewrites pyvenv.cfg but can
# leave existing interpreter symlinks pointing at the previous installation.
if [[ -x "$venv/bin/python" ]]; then
  base=$(realpath "$venv/bin/python")
  "$base" -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 12) else "Functions requires Python 3.12")'
  if ! grep -Fxq "home = $(dirname "$base")" "$venv/pyvenv.cfg"; then
    echo "Repairing Functions environment with $base"
    "$base" -m venv --without-pip "$venv"
  fi
else
  python3.12 -m venv "$venv"
fi

"$venv/bin/python" -m pip install --quiet -r functions/requirements.txt
