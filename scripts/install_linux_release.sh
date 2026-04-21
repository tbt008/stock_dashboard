#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required but not found."
  exit 1
fi

cd "${ROOT_DIR}"

mkdir -p data logs reports local

if [[ ! -d venv ]]; then
  echo "Creating virtualenv..."
  python3 -m venv venv
fi

source venv/bin/activate
python -m pip install --upgrade pip
python -X utf8 -m pip install -r requirements.txt

if [[ ! -f .env && -f .env.example ]]; then
  cp .env.example .env
  echo "Created .env from .env.example. Edit .env before starting the service."
else
  echo ".env already exists, leaving it unchanged."
fi

echo "Install complete."
