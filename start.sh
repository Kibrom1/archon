#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────────
# Archon — Start All Services
# Usage: ./start.sh
# ──────────────────────────────────────────────────────────────────────────────

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# ── Colors ────────────────────────────────────────────────────────────────────
BOLD='\033[1m'
GOLD='\033[33m'
GREEN='\033[32m'
CYAN='\033[36m'
RESET='\033[0m'

echo ""
echo -e "${GOLD}${BOLD}  ⚜  ARCHON — Multi-Agent Builder${RESET}"
echo -e "${GOLD}  ─────────────────────────────────${RESET}"
echo ""

# ── 1. Kill any existing services on the ports we need ────────────────────────
echo -e "${CYAN}▶ Cleaning up old processes...${RESET}"
lsof -ti:3001 | xargs kill -9 2>/dev/null && echo "  ✓ Killed process on port 3001" || true
lsof -ti:5173 | xargs kill -9 2>/dev/null && echo "  ✓ Killed process on port 5173" || true
lsof -ti:5174 | xargs kill -9 2>/dev/null && true
lsof -ti:5175 | xargs kill -9 2>/dev/null && true
sleep 1

# ── 2. Start Ollama if not already running ────────────────────────────────────
if curl -s http://localhost:11434/api/tags >/dev/null 2>&1; then
  echo -e "  ${GREEN}✓ Ollama already running${RESET}"
else
  echo -e "${CYAN}▶ Starting Ollama local LLM...${RESET}"
  ollama serve >/tmp/ollama-archon.log 2>&1 &
  sleep 2
  echo -e "  ${GREEN}✓ Ollama started${RESET}"
fi

# ── 3. Start backend + dashboard (with concurrently) ─────────────────────────
echo -e "${CYAN}▶ Starting Archon services...${RESET}"
echo ""

# ── 3. Start backend ──────────────────────────────────────────────────────────
echo -e "${CYAN}▶ Starting backend (port 3001)...${RESET}"
nohup node --import tsx/esm src/server.ts > /tmp/archon-server.log 2>&1 &
SERVER_PID=$!
sleep 2
echo -e "  ${GREEN}✓ Backend running (PID $SERVER_PID)${RESET}"

# ── 4. Start dashboard ────────────────────────────────────────────────────────
# ── 4. Build and start dashboard ─────────────────────────────────────────────
echo -e "${CYAN}▶ Building Archon dashboard...${RESET}"
pnpm --dir "$SCRIPT_DIR/dashboard" run build > /tmp/archon-build.log 2>&1
if [ $? -ne 0 ]; then
  echo -e "  ❌ Dashboard build failed. Check /tmp/archon-build.log"
  cat /tmp/archon-build.log
  exit 1
fi
echo -e "  ${GREEN}✓ Dashboard built successfully${RESET}"

echo -e "${CYAN}▶ Starting Archon dashboard (port 5173)...${RESET}"
nohup pnpm --dir "$SCRIPT_DIR/dashboard" exec vite preview --port 5173 > /tmp/archon-vite.log 2>&1 &
VITE_PID=$!
sleep 3
echo -e "  ${GREEN}✓ Dashboard serving (PID $VITE_PID)${RESET}"

echo ""
echo -e "${GOLD}${BOLD}  ⚜  Archon is ready!${RESET}"
echo -e "${GOLD}  Dashboard → http://localhost:5173${RESET}"
echo -e "${GOLD}  Backend   → http://localhost:3001${RESET}"
echo ""

# Open browser
open "http://localhost:5173" 2>/dev/null || true

