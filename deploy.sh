#!/usr/bin/env bash
# Deploy Arrow Escape (Next.js) on a Linux server.
# Usage:  ./deploy.sh            (pull + install + test + build + restart)
#         SKIP_TESTS=1 ./deploy.sh
#         PORT=8080 APP_NAME=arrow-escape ./deploy.sh   (default port: 3217)
#
# Requirements on the server: Node.js >= 20.9, npm, pm2 (installed automatically if missing).
# Create .env first (see .env.example): MONGODB_URI, MONGODB_DB, ADMIN_PASSWORD.
#
# IMPORTANT: game sessions are kept in memory, so run exactly ONE instance (this script uses
# pm2 fork mode, 1 process). Do not use pm2 cluster mode or multiple replicas.

set -euo pipefail

APP_NAME="${APP_NAME:-arrow-escape}"
PORT="${PORT:-3217}"      # dedicated port for this project (change if it clashes with another app)
BRANCH="${BRANCH:-}"          # empty = keep the current branch
SKIP_TESTS="${SKIP_TESTS:-0}"

cd "$(dirname "$0")"

log()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[warn]\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

# 1. Checks ---------------------------------------------------------------
command -v node >/dev/null || die "Node.js is not installed (need >= 20.9)."
command -v npm  >/dev/null || die "npm is not installed."

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
NODE_MINOR="$(node -p 'process.versions.node.split(".")[1]')"
if [ "$NODE_MAJOR" -lt 20 ] || { [ "$NODE_MAJOR" -eq 20 ] && [ "$NODE_MINOR" -lt 9 ]; }; then
  die "Node $(node -v) is too old. Need >= 20.9."
fi

[ -f .env ] || [ -f .env.local ] || [ -f .env.production ] \
  || die "Missing .env. Copy .env.example to .env and set MONGODB_URI and ADMIN_PASSWORD."

if ! grep -qs '^MONGODB_URI=..*' .env .env.local .env.production 2>/dev/null; then
  warn "MONGODB_URI is not set: data will be kept in memory and LOST on restart."
fi
if ! grep -qs '^ADMIN_PASSWORD=.\{8,\}' .env .env.local .env.production 2>/dev/null; then
  warn "ADMIN_PASSWORD (>= 8 chars) is not set: /admin will be disabled."
fi

# 2. Get latest code ------------------------------------------------------
if [ -d .git ]; then
  log "Updating code (git pull)"
  if [ -n "$BRANCH" ]; then git fetch origin "$BRANCH" && git checkout "$BRANCH"; fi
  git pull --ff-only
else
  warn "Not a git checkout: skipping git pull (upload the new code yourself)."
fi

# 3. Install, test, build --------------------------------------------------
log "Installing dependencies"
if [ -f package-lock.json ]; then npm ci; else npm install; fi

if [ "$SKIP_TESTS" != "1" ]; then
  log "Running tests"
  npm test
fi

log "Building"
npm run build

# 4. (Re)start with pm2 ----------------------------------------------------
if ! command -v pm2 >/dev/null; then
  log "Installing pm2 (npm i -g pm2)"
  npm install -g pm2 || die "Could not install pm2 globally. Run: sudo npm i -g pm2"
fi

port_in_use() {
  if command -v ss >/dev/null; then ss -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"
  elif command -v lsof >/dev/null; then lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
  else (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
  fi
}
if ! pm2 describe "$APP_NAME" >/dev/null 2>&1 && port_in_use "$PORT"; then
  die "Port $PORT is already used by another process. Pick a free port: PORT=<free-port> ./deploy.sh"
fi

log "Starting $APP_NAME on port $PORT"
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  PORT="$PORT" NODE_ENV=production pm2 restart "$APP_NAME" --update-env
else
  PORT="$PORT" NODE_ENV=production pm2 start npm --name "$APP_NAME" -- start -- -p "$PORT"
fi
pm2 save >/dev/null

# 5. Health check ---------------------------------------------------------
log "Health check"
ok=0
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/"; then ok=1; break; fi
  sleep 1
done
if [ "$ok" -eq 1 ]; then
  log "Deployed OK -> http://127.0.0.1:${PORT}"
else
  pm2 logs "$APP_NAME" --lines 30 --nostream || true
  die "App did not respond on port ${PORT}. See logs above."
fi

cat <<EOF

Next steps (first deploy only):
  - Auto start on reboot:   pm2 startup   (run the command it prints), then: pm2 save
  - Put Nginx/Caddy in front for HTTPS and proxy to 127.0.0.1:${PORT}.
  - Logs:                   pm2 logs ${APP_NAME}
EOF
