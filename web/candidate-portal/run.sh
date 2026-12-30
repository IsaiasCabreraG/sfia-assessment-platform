#!/usr/bin/env bash
# Levanta el Portal del Postulante con Next.js (puerto 5174).
set -eo pipefail
cd "$(dirname "$0")"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
set +e; source "$NVM_DIR/nvm.sh"; set -e   # nvm no es compatible con `set -e`
if [ ! -e node_modules ]; then npm install; fi
exec npm run dev
