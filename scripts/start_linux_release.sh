#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8001}"

cd "${ROOT_DIR}"

if [[ ! -d venv ]]; then
  echo "venv not found. Run scripts/install_linux_release.sh first."
  exit 1
fi

source venv/bin/activate
exec python scripts/run_with_hermes_codex.py --skip-bootstrap -- --serve-only --host "${HOST}" --port "${PORT}"
