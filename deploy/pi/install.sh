#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/pisearch-mcp}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

echo "==> Checking Node.js >= 22..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 22 ]; then
  echo "Installing Node.js 22 LTS via NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "==> Installing application into ${APP_DIR}..."
sudo mkdir -p "${APP_DIR}"
sudo chown -R "$(whoami):$(whoami)" "${APP_DIR}"
rsync -a --exclude node_modules --exclude dist --exclude .git "${REPO_DIR}/" "${APP_DIR}/"

cd "${APP_DIR}"
npm install
npm run build

if [ ! -f "${APP_DIR}/.env" ]; then
  cat > "${APP_DIR}/.env" <<'EOF'
NODE_ENV=production
PORT=8000
SEARXNG_URL=http://127.0.0.1:8080
WIKIMEDIA_CONTACT_EMAIL=you@example.com
CACHE_TTL_MINUTES=10
MCP_AUTH_TOKEN=
EOF
  echo "==> Created ${APP_DIR}/.env — edit WIKIMEDIA_CONTACT_EMAIL and MCP_AUTH_TOKEN as needed."
fi

echo "==> Installing systemd unit..."
sudo sed "s|User=pi|User=$(whoami)|g" "${APP_DIR}/deploy/pi/systemd/search-router-mcp.service" \
  | sudo tee /etc/systemd/system/search-router-mcp.service >/dev/null

sudo systemctl daemon-reload
sudo systemctl enable --now search-router-mcp.service

echo "==> Done! Endpoints:"
echo "    Search API : http://$(hostname -I | awk '{print $1}'):8000/search?q=Alan+Turing"
echo "    MCP HTTP   : http://$(hostname -I | awk '{print $1}'):8000/mcp"
echo "    MCP SSE    : http://$(hostname -I | awk '{print $1}'):8000/sse"
echo "    Web UI     : http://$(hostname -I | awk '{print $1}'):8000/"
