import { useState, useEffect, useRef } from 'react';
import './index.css';

interface LogEntry {
  agent: string;
  message: string;
  timestamp: string;
}

interface Results {
  Architect?: string;
  Coder?: string;
  Tester?: string;
}

const STAGES = [
  { id: 'Design', label: 'Architect', icon: '🏛️', desc: 'Designs system spec' },
  { id: 'Implementation', label: 'Coder', icon: '⚡', desc: 'Writes the code' },
  { id: 'Verification', label: 'Tester', icon: '🛡️', desc: 'Verifies & tests' },
];

const AGENT_COLORS: Record<string, string> = {
  Architect: 'agent-architect',
  Coder: 'agent-coder',
  Tester: 'agent-tester',
  System: 'agent-system',
};

function getTime() {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

function App() {
  const [topic, setTopic] = useState('');
  const [building, setBuilding] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [currentStage, setCurrentStage] = useState('');
  const [completedStages, setCompletedStages] = useState<string[]>([]);
  const [results, setResults] = useState<Results>({});
  const [activeTab, setActiveTab] = useState<'logs' | 'results'>('logs');
  const [statusMsg, setStatusMsg] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [provider, setProvider] = useState('gemini');
  const [activeProvider, setActiveProvider] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isWaiting, setIsWaiting] = useState(false);
  const [waitingMsg, setWaitingMsg] = useState('');
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const startBuild = async () => {
    if (!topic.trim() || building) return;

    setBuilding(true);
    setLogs([]);
    setResults({});
    setCurrentStage('Design');
    setCompletedStages([]);
    setStatusMsg('Issuing command...');
    setActiveTab('logs');
    setActiveProvider(null);
    setIsWaiting(false);
    setWaitingMsg('');

    try {
      const response = await fetch('http://localhost:3001/api/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          modelConfig: provider !== 'gemini' || model || apiKey ? { provider, model, apiKey } : undefined
        }),
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;

      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === 'log') {
              setLogs(prev => [...prev, { agent: data.agent, message: data.message, timestamp: getTime() }]);
            } else if (data.type === 'status') {
              setStatusMsg(data.message);
              setLogs(prev => [...prev, { agent: 'System', message: data.message, timestamp: getTime() }]);
              if (data.message.includes('complete')) {
                setBuilding(false);
                setActiveProvider(null);
              }
            } else if (data.type === 'provider_active') {
              setActiveProvider(data.provider);
            } else if (data.type === 'stage') {
              setCurrentStage(data.stage);
              setCompletedStages(prev => prev.filter(s => s !== data.stage));
            } else if (data.type === 'result') {
              setResults(prev => ({ ...prev, [data.agent]: data.content }));
              setCompletedStages(prev => [...prev, currentStage]);
              setActiveTab('results');
            } else if (data.type === 'waiting') {
              setIsWaiting(true);
              setWaitingMsg(data.content);
              setActiveTab('results');
            } else if (data.type === 'done') {
              setBuilding(false);
              setCurrentStage('');
              setStatusMsg('Mission accomplished');
              setLogs(prev => [...prev, { agent: 'System', message: data.message, timestamp: getTime() }]);
            } else if (data.type === 'error') {
              setBuilding(false);
              setStatusMsg('Command failed');
              setLogs(prev => [...prev, { agent: 'System', message: `❌ ${data.message}`, timestamp: getTime() }]);
            }
          } catch { /* skip malformed lines */ }
        }
      }
    } catch (err: any) {
      setBuilding(false);
      setStatusMsg('Connection error');
      setLogs(prev => [...prev, { agent: 'System', message: `❌ ${err.message}`, timestamp: getTime() }]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') startBuild();
  };

  const resultCount = Object.keys(results).length;

  return (
    <div className="archon-app">

      {/* ── Navbar ─────────────────────────────── */}
      <nav className="archon-nav">
        <div className="archon-logo">
          <div className="archon-logo-emblem">⚜</div>
          <div className="archon-logo-text-wrap">
            <span className="archon-logo-name">ARCHON</span>
            <span className="archon-logo-subtitle">Multi-Agent Builder</span>
          </div>
        </div>

        <div className="nav-right">
          {activeProvider && building && (
            <div className={`nav-status status--${activeProvider}`}>
              <span className="status-pulse" />
              <span>{activeProvider.charAt(0).toUpperCase() + activeProvider.slice(1)} active</span>
            </div>
          )}
          <button
            className={`gear-btn ${isSettingsOpen ? 'gear-btn--active' : ''}`}
            onClick={() => setIsSettingsOpen(true)}
            title="Model Settings"
          >
            ⚙️
          </button>
        </div>
      </nav>

      {/* ── Command Center ─────────────────────── */}
      <header className="archon-command">
        <h1 className="archon-headline">Issue your command.</h1>
        <p className="archon-sub">Describe what you want to build. Your AI agents will design, build, and test it.</p>

        <div className="command-bar">
          <input
            id="topic-input"
            className={`command-input ${isWaiting ? 'input--waiting' : ''}`}
            type="text"
            placeholder={isWaiting ? "Provide your clarification here..." : "e.g. a REST API for a task manager in TypeScript..."}
            value={topic}
            onChange={e => setTopic(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={building}
            autoComplete="off"
          />
          <button
            id="deploy-btn"
            className={`deploy-btn ${building ? 'deploy-btn--active' : ''}`}
            onClick={startBuild}
            disabled={building || !topic.trim()}
          >
            {building
              ? <><span className="btn-spinner" />Deploying...</>
              : <>Deploy Agents ➤</>
            }
          </button>
        </div>

        {statusMsg && (
          <div className={`command-status ${building ? 'status--active' : ''} ${isWaiting ? 'status--waiting' : ''}`}>
            {building && <span className="status-pulse" />}
            {isWaiting && <span className="status-pulse" style={{ background: 'var(--gold)' }} />}
            {isWaiting ? 'Waiting for your input' : statusMsg}
          </div>
        )}

        {isWaiting && (
          <div className="intervention-banner">
            <div className="intervention-icon">💡</div>
            <div className="intervention-content">
              <span className="intervention-title">CLARIFICATION REQUIRED</span>
              <p className="intervention-msg">The Architect needs more details to proceed. Check the Deliverables tab for the specific questions.</p>
            </div>
          </div>
        )}
      </header>

      {/* ── Agent Pipeline ─────────────────────── */}
      <div className="archon-pipeline">
        {STAGES.map((stage, idx) => {
          const isActive = currentStage === stage.id;
          const isDone = completedStages.includes(stage.id);
          return (
            <div key={stage.id} className="pipeline-wrap">
              <div className={`agent-card ${isActive ? 'agent-card--active' : ''} ${isDone ? 'agent-card--done' : ''}`}>
                <div className="agent-icon">{stage.icon}</div>
                <div className="agent-meta">
                  <span className="agent-name">{stage.label}</span>
                  <span className="agent-role">{stage.desc}</span>
                </div>
                <div className="agent-status-badge">
                  {isDone ? <span className="badge-check">✓</span>
                    : isActive ? <span className="badge-pulse" />
                      : <span className="badge-idle">{idx + 1}</span>}
                </div>
              </div>
              {idx < STAGES.length - 1 && (
                <div className={`pipeline-connector ${isDone ? 'connector--lit' : ''}`}>
                  <div className="connector-line" />
                  <div className="connector-arrow">▶</div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Main Workspace ─────────────────────── */}
      <main className="archon-workspace">
        <div className="workspace-tabs">
          <button
            className={`ws-tab ${activeTab === 'logs' ? 'ws-tab--active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <span>📟</span> Live Intel
            {logs.length > 0 && <span className="tab-pill">{logs.length}</span>}
          </button>
          <button
            className={`ws-tab ${activeTab === 'results' ? 'ws-tab--active' : ''}`}
            onClick={() => setActiveTab('results')}
          >
            <span>📋</span> Deliverables
            {resultCount > 0 && <span className="tab-pill tab-pill--gold">{resultCount}</span>}
          </button>
        </div>

        {/* Log feed */}
        {activeTab === 'logs' && (
          <div className="archon-feed">
            {logs.length === 0 ? (
              <div className="feed-empty">
                <div className="feed-empty-icon">⚜</div>
                <p>Intel will stream here once you deploy your agents.</p>
              </div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className={`feed-row ${AGENT_COLORS[log.agent] || ''}`}>
                  <span className="feed-ts">{log.timestamp}</span>
                  <span className="feed-tag">{log.agent}</span>
                  <span className="feed-msg">{log.message}</span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        )}

        {/* Deliverables */}
        {activeTab === 'results' && (
          <div className="archon-deliverables">
            {isWaiting ? (
              <div className="deliverable deliverable--architect">
                <div className="deliverable-header">
                  <span>💡 Clarification Required</span>
                  <span className="deliverable-tag">Architect</span>
                </div>
                <pre className="deliverable-body">{waitingMsg}</pre>
              </div>
            ) : resultCount === 0 ? (
              <div className="feed-empty">
                <div className="feed-empty-icon">📋</div>
                <p>Deliverables appear here as agents complete their objectives.</p>
              </div>
            ) : (
              <>
                {results.Architect && (
                  <div className="deliverable deliverable--architect">
                    <div className="deliverable-header">
                      <span>🏛️ System Specification</span>
                      <span className="deliverable-tag">Architect</span>
                    </div>
                    <pre className="deliverable-body">{results.Architect}</pre>
                  </div>
                )}
                {results.Coder && (
                  <div className="deliverable deliverable--coder">
                    <div className="deliverable-header">
                      <span>⚡ Implementation Report</span>
                      <span className="deliverable-tag">Coder</span>
                    </div>
                    <pre className="deliverable-body">{results.Coder}</pre>
                  </div>
                )}
                {results.Tester && (
                  <div className="deliverable deliverable--tester">
                    <div className="deliverable-header">
                      <span>🛡️ QA Report</span>
                      <span className="deliverable-tag">Tester</span>
                    </div>
                    <pre className="deliverable-body">{results.Tester}</pre>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <footer className="archon-footer">
        ARCHON · Backed by Gemini · OpenAI · Claude · {new Date().getFullYear()}
      </footer>

      {/* ── Settings Drawer ────────────────────────── */}
      <div
        className={`settings-overlay ${isSettingsOpen ? 'settings-overlay--open' : ''}`}
        onClick={() => setIsSettingsOpen(false)}
      />
      <div className={`settings-drawer ${isSettingsOpen ? 'settings-drawer--open' : ''}`}>
        <div className="drawer-header">
          <span className="drawer-title">SETTINGS</span>
          <button className="close-drawer" onClick={() => setIsSettingsOpen(false)}>×</button>
        </div>

        <div className="drawer-content">
          <section className="drawer-section">
            <h3 className="drawer-section-title">AI Provider</h3>
            <div className="archon-providers reconciled">
              {['gemini', 'openai', 'claude', 'ollama'].map((p) => (
                <button
                  key={p}
                  className={`provider-badge provider--${p} ${provider === p ? 'provider--selected' : ''} ${activeProvider === p ? 'provider--active' : ''}`}
                  onClick={() => setProvider(p)}
                  disabled={building}
                >
                  <span className="provider-dot">●</span> {p.charAt(0).toUpperCase() + p.slice(1)}
                  {activeProvider === p && <span className="provider-ping" />}
                </button>
              ))}
            </div>
          </section>

          <section className="drawer-section">
            <h3 className="drawer-section-title">Overrides</h3>
            <div className="settings-group">
              <label className="settings-label">Custom Model Name</label>
              <input
                className="settings-input"
                type="text"
                placeholder={
                  provider === 'gemini' ? 'gemini-2.0-flash' :
                    provider === 'openai' ? 'gpt-4o-mini' :
                      provider === 'claude' ? 'claude-3-haiku-...' :
                        'qwen2.5-coder:7b'
                }
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>

            <div className="settings-group">
              <label className="settings-label">Manual API Key</label>
              <input
                className="settings-input"
                type="password"
                placeholder={provider === 'ollama' ? 'N/A' : `Paste ${provider} key`}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                disabled={provider === 'ollama'}
              />
            </div>
          </section>
        </div>

        <div className="drawer-footer">
          <p>Settings are applied per build. Overrides will bypass environment variables on the server.</p>
        </div>
      </div>
    </div>
  );
}

export default App;
