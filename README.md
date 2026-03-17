# ⚜ Archon — Multi-Agent AI Builder

> Describe what you want to build. Your AI agents will design, build, and test it.

Archon is a multi-agent AI pipeline that takes a plain-English prompt and autonomously produces a system specification, implementation, and QA report — powered by **Gemini, OpenAI, Claude, and Ollama** with automatic fallback between them.

---

## 🤖 How It Works

```
You → "Build a task manager REST API"
         ↓
  🏛️  Architect   →  Designs the full system spec
         ↓
  ⚡  Coder       →  Writes the implementation
         ↓
  🛡️  Tester      →  Verifies and tests the code
         ↓
  📋  Dashboard   ←  Live logs + deliverables
```

---

## ⚡ Quick Start

### 1. Prerequisites

| Requirement | Notes |
|---|---|
| Node.js ≥ 20 | `node --version` |
| pnpm | `npm i -g pnpm` |
| Ollama (optional, for local fallback) | Already installed? Run `ollama serve` |

### 2. Install dependencies

```bash
cd generic_builder_ts
pnpm install
cd dashboard && pnpm install && cd ..
```

### 3. Configure environment

Copy the example and fill in your API keys:

```bash
cp .env.example .env   # or edit .env directly
```

```bash
# .env
GEMINI_API_KEY=your_gemini_key        # https://aistudio.google.com/app/apikey
OPENAI_API_KEY=your_openai_key        # https://platform.openai.com/api-keys
ANTHROPIC_API_KEY=your_claude_key     # https://console.anthropic.com/

# Local LLM (no API key needed — runs offline)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2:3b-instruct-fp16  # or llama3:latest, deepseek-r1, etc.

# OpenClaw Gateway (for tool integrations)
OPENCLAW_GATEWAY_URL=http://localhost:18789
OPENCLAW_TOKEN=your_openclaw_token
```

> **Tip:** You only need at least one of the API keys. Archon will automatically fall back to whichever providers are available.

### 4. Start everything

```bash
./start.sh
```

That's it. The script will:
- ✅ Kill any stale processes on the required ports
- ✅ Start Ollama if it isn't already running
- ✅ Launch the backend API (port 3001) and dashboard UI (port 5173) together

Then open your browser at **[http://localhost:5173](http://localhost:5173)** 🚀

---

## 🛠 Manual Commands

If you'd prefer to start services individually:

```bash
# Start backend only
pnpm run server-dev

# Start dashboard only
pnpm run dashboard:dev

# Start both (without Ollama management)
pnpm run start:all
```

---

## 🔁 Provider Fallback Chain

Archon tries each provider in order until one succeeds — no manual switching needed:

| Priority | Provider | Model | Requires |
|---|---|---|---|
| 1 | 🔵 Gemini | `gemini-2.0-flash` | `GEMINI_API_KEY` |
| 2 | 🟠 OpenAI | `gpt-4o-mini` | `OPENAI_API_KEY` |
| 3 | 🟣 Claude | `claude-3-haiku` | `ANTHROPIC_API_KEY` |
| 4 | 🏠 Ollama | `llama3.2` (local) | Ollama running locally |
| 5 | 🔁 Retry | Gemini + backoff | — |

---

## 🏠 Setting Up Ollama (Local LLM)

Ollama lets Archon run completely offline with no API costs:

```bash
# Install
brew install ollama

# Start the server
ollama serve

# Pull a model (pick one)
ollama pull llama3.2:3b-instruct-fp16   # fast, lightweight (~6 GB)
ollama pull llama3:latest               # better quality (~5 GB)
ollama pull deepseek-r1:7b              # strong reasoning (~5 GB)
```

Then update `OLLAMA_MODEL` in your `.env` to match the model you pulled.

---

## 📦 Where Are Deliverables Saved?

Every completed build is automatically saved to the `outputs/` folder inside the project:

```
outputs/
└── 2026-02-22T18-05-00-build-a-task-manager-api/
    ├── README.md              ← Build index (topic, timestamp)
    ├── 1-spec.md              ← System specification  (Architect)
    ├── 2-implementation.md    ← Implementation report (Coder)
    └── 3-qa-report.md         ← QA report             (Tester)
```

Each run creates a new timestamped folder so builds never overwrite each other. The saved paths are also shown live in the dashboard as each agent finishes.

To list all past builds via the API:
```bash
curl http://localhost:3001/api/builds
```

---

## 🗂 Project Structure

```
generic_builder_ts/
├── src/
│   ├── agents/
│   │   ├── base.ts          # BaseAgent with 4-provider fallback logic
│   │   ├── architect.ts     # Designs system specifications
│   │   ├── coder.ts         # Generates implementation code
│   │   └── tester.ts        # Writes tests and QA reports
│   ├── core/
│   │   ├── llm.ts           # LLM client helpers
│   │   └── openclaw.ts      # OpenClaw tool invocation
│   ├── server.ts            # Express backend + SSE orchestrator
│   └── index.ts             # CLI entry point
├── dashboard/               # React + Vite frontend (Archon UI)
│   └── src/
│       ├── App.tsx
│       └── index.css
├── .env                     # API keys and config
├── start.sh                 # ← One-command startup script
└── package.json
```

---

## 🧩 OpenClaw Integration

Archon relies heavily on the [OpenClaw Gateway](https://openclaw.ai) which provides the runtime environments and tools for the AI agents (e.g., `file_system`, `shell` for testing, and `web_search`).

### 1. Start the Gateway
If you have OpenClaw installed locally:
```bash
cd /path/to/openclaw
docker compose up -d
```

### 2. Generate an API Token
1. Open the OpenClaw dashboard at [http://localhost:18789](http://localhost:18789).
2. Navigate to **API Keys** or **Settings** to generate a new token.
3. Paste this token into your `.env` file as `OPENCLAW_TOKEN`.

### 3. Agent Registration
Archon expects the `Architect`, `Coder`, and `Tester` agents to be registered with the gateway.
Ensure your `~/.openclaw/openclaw.json` config (or your OpenClaw database) contains definitions for these agents so they can access their tools. You can verify they are active under the **Agents** tab in the OpenClaw dashboard.

---

## 📄 License

MIT
