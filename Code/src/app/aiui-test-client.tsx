"use client";

import {
  type ChatMessage,
  type ChatToolCall,
  useAgentChat,
} from "@zaby-ai/aiui-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isRuntimePolicyCompatible } from "../lib/zaby/runtime-policy";
import type {
  AvailableAgent,
  AvailableExternalApp,
  AvailableRuntimePolicy,
  StarterSession,
} from "../lib/zaby/types";
import styles from "./page.module.css";
import {
  createAudioRecorder,
  getMicrophoneErrorMessage,
  type AudioRecorder,
} from "./audio-recorder";
import { DirectZabyRuntimeAgent } from "./direct-zaby-runtime-agent";
import { compactEventPayload, compactStateSnapshot } from "./diagnostics-state";
import { createStarterRuntimeTokenManager } from "./runtime-token-manager";
import { transcribeAudio } from "./speech-transcription";

type DiscoveryResponse = {
  agents?: AvailableAgent[];
  externalApps?: AvailableExternalApp[];
  runtimePolicies?: AvailableRuntimePolicy[];
  error?: { message?: string };
};

type EventLogItem = {
  id: string;
  at: string;
  type: string;
  payload: unknown;
};

/* Simple Markdown Renderer for beautiful training plans */
function parseInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} style={{ fontWeight: 700, color: '#ffffff' }}>{part.slice(2, -2)}</strong>;
    }
    const subparts = part.split(/(`.*?`)/g);
    return subparts.map((subpart, subindex) => {
      if (subpart.startsWith('`') && subpart.endsWith('`')) {
        return <code key={subindex} style={{ fontFamily: 'monospace', background: 'rgba(255, 255, 255, 0.1)', padding: '2px 4px', borderRadius: '4px', fontSize: '0.9em', color: '#818cf8' }}>{subpart.slice(1, -1)}</code>;
      }
      return subpart;
    });
  });
}

function renderMarkdown(content: string) {
  if (!content) return "…";
  const lines = content.split('\n');
  return lines.map((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('###')) {
      return <h3 key={index} style={{ fontSize: '1.15rem', fontWeight: 700, margin: '14px 0 6px', color: '#ffffff', fontFamily: 'Outfit, sans-serif' }}>{trimmed.replace(/^###\s*/, '')}</h3>;
    }
    if (trimmed.startsWith('##')) {
      return <h2 key={index} style={{ fontSize: '1.3rem', fontWeight: 700, margin: '18px 0 8px', color: '#ffffff', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '4px', fontFamily: 'Outfit, sans-serif' }}>{trimmed.replace(/^##\s*/, '')}</h2>;
    }
    if (trimmed.startsWith('#')) {
      return <h1 key={index} style={{ fontSize: '1.5rem', fontWeight: 800, margin: '22px 0 10px', color: '#ffffff', fontFamily: 'Outfit, sans-serif' }}>{trimmed.replace(/^#\s*/, '')}</h1>;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      const itemText = trimmed.replace(/^[-•]\s*/, '');
      return <li key={index} style={{ marginLeft: '16px', listStyleType: 'disc', margin: '4px 0', paddingLeft: '4px' }}>{parseInlineMarkdown(itemText)}</li>;
    }
    if (trimmed.startsWith('* ')) {
      const itemText = trimmed.replace(/^\*\s*/, '');
      return <li key={index} style={{ marginLeft: '16px', listStyleType: 'circle', margin: '4px 0', paddingLeft: '4px' }}>{parseInlineMarkdown(itemText)}</li>;
    }
    return <p key={index} style={{ margin: '6px 0', minHeight: '1.2em' }}>{parseInlineMarkdown(line)}</p>;
  });
}

export function AiuiTestClient() {
  const [agents, setAgents] = useState<AvailableAgent[]>([]);
  const [externalApps, setExternalApps] = useState<AvailableExternalApp[]>([]);
  const [runtimePolicies, setRuntimePolicies] = useState<AvailableRuntimePolicy[]>([]);
  const [isLoadingAgents, setIsLoadingAgents] = useState(true);
  const [isLoadingExternalApps, setIsLoadingExternalApps] = useState(true);
  const [isLoadingRuntimePolicies, setIsLoadingRuntimePolicies] = useState(true);
  const [discoveryError, setDiscoveryError] = useState("");
  const [externalAppDiscoveryError, setExternalAppDiscoveryError] = useState("");
  const [runtimePolicyDiscoveryError, setRuntimePolicyDiscoveryError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [deploymentId, setDeploymentId] = useState("");
  const [externalAppId, setExternalAppId] = useState("");
  const [runtimePolicyId, setRuntimePolicyId] = useState("");
  const [formError, setFormError] = useState("");
  const [session, setSession] = useState<StarterSession | null>(null);

  const loadAgents = useCallback(async () => {
    setIsLoadingAgents(true);
    setDiscoveryError("");
    try {
      const response = await fetch("/api/zaby/agents", { cache: "no-store" });
      const payload = (await response.json()) as DiscoveryResponse;
      if (!response.ok) {
        throw new Error(payload.error?.message || "Unable to load available Zaby agents.");
      }
      setAgents(Array.isArray(payload.agents) ? payload.agents : []);
    } catch (error) {
      setDiscoveryError(error instanceof Error ? error.message : "Unable to load available Zaby agents.");
    } finally {
      setIsLoadingAgents(false);
    }
  }, []);

  const loadExternalApps = useCallback(async () => {
    setIsLoadingExternalApps(true);
    setExternalAppDiscoveryError("");
    try {
      const response = await fetch("/api/zaby/external-apps", { cache: "no-store" });
      const payload = (await response.json()) as DiscoveryResponse;
      if (!response.ok) {
        throw new Error(payload.error?.message || "Unable to load active Zaby external apps.");
      }
      setExternalApps(Array.isArray(payload.externalApps) ? payload.externalApps : []);
    } catch (error) {
      setExternalAppDiscoveryError(error instanceof Error ? error.message : "Unable to load active Zaby external apps.");
    } finally {
      setIsLoadingExternalApps(false);
    }
  }, []);

  const loadRuntimePolicies = useCallback(async () => {
    setIsLoadingRuntimePolicies(true);
    setRuntimePolicyDiscoveryError("");
    try {
      const response = await fetch("/api/zaby/runtime-policies", { cache: "no-store" });
      const payload = (await response.json()) as DiscoveryResponse;
      if (!response.ok) {
        throw new Error(payload.error?.message || "Unable to load active Zaby runtime policies.");
      }
      setRuntimePolicies(Array.isArray(payload.runtimePolicies) ? payload.runtimePolicies : []);
    } catch (error) {
      setRuntimePolicyDiscoveryError(error instanceof Error ? error.message : "Unable to load active Zaby runtime policies.");
    } finally {
      setIsLoadingRuntimePolicies(false);
    }
  }, []);

  useEffect(() => {
    void loadAgents();
    void loadExternalApps();
    void loadRuntimePolicies();
  }, [loadAgents, loadExternalApps, loadRuntimePolicies]);

  const compatibleRuntimePolicies = useMemo(
    () =>
      externalAppId && deploymentId
        ? runtimePolicies.filter((policy) =>
            isRuntimePolicyCompatible(policy, externalAppId, deploymentId),
          )
        : [],
    [deploymentId, externalAppId, runtimePolicies],
  );

  useEffect(() => {
    if (
      runtimePolicyId &&
      !compatibleRuntimePolicies.some((policy) => policy.id === runtimePolicyId)
    ) {
      setRuntimePolicyId("");
    }
  }, [compatibleRuntimePolicies, runtimePolicyId]);

  if (session) {
    return (
      <AgentChat
        key={session.threadId}
        session={session}
        onChangeAgent={() => setSession(null)}
        onReconnect={() =>
          setSession((current) =>
            current
              ? {
                  ...current,
                  externalSessionId: crypto.randomUUID(),
                  threadId: crypto.randomUUID(),
                }
              : current,
          )
        }
      />
    );
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = displayName.trim();
    const agent = agents.find((candidate) => candidate.deploymentId === deploymentId);
    const externalApp = externalApps.find((candidate) => candidate.id === externalAppId);
    const runtimePolicy = compatibleRuntimePolicies.find((candidate) => candidate.id === runtimePolicyId);
    if (!name || !externalApp || !agent || !runtimePolicy) {
      setFormError("Enter your name, choose an external app, an agent and a runtime policy.");
      return;
    }
    setFormError("");
    setSession({
      displayName: name,
      externalUserId: crypto.randomUUID(),
      externalSessionId: crypto.randomUUID(),
      threadId: crypto.randomUUID(),
      externalApp,
      agent,
      runtimePolicy,
    });
  };

  return (
    <main className={styles.onboardingShell}>
      <section className={styles.onboardingCard}>
        <div className={styles.eyebrow}>Agentic UI OS Platform</div>
        <h1>Zaby Workspace</h1>
        <p className={styles.intro}>
          Configure your secure browser-to-agent session. The browser keeps your identity local, and the server keeps the Zaby API key private while you establish a short-lived runtime session.
        </p>

        {(isLoadingAgents || isLoadingExternalApps || isLoadingRuntimePolicies) && (
          <div className={styles.status}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--cyan-accent)', marginRight: '8px', animation: 'pulse 1.2s infinite' }}></span>
            Loading available agents…
          </div>
        )}

        {discoveryError && (
          <div className={styles.errorBox} role="alert">
            <span>{discoveryError}</span>
            <button type="button" onClick={() => void loadAgents()}>Retry</button>
          </div>
        )}
        {externalAppDiscoveryError && (
          <div className={styles.errorBox} role="alert">
            <span>{externalAppDiscoveryError}</span>
            <button type="button" onClick={() => void loadExternalApps()}>Retry apps</button>
          </div>
        )}
        {runtimePolicyDiscoveryError && (
          <div className={styles.errorBox} role="alert">
            <span>{runtimePolicyDiscoveryError}</span>
            <button type="button" onClick={() => void loadRuntimePolicies()}>Retry policies</button>
          </div>
        )}

        {!isLoadingAgents && !discoveryError && agents.length === 0 && (
          <p className={styles.status}>No active deployed agents are available for this API key.</p>
        )}
        {!isLoadingExternalApps && !externalAppDiscoveryError && externalApps.length === 0 && (
          <p className={styles.status}>No active external apps are available for this API key.</p>
        )}

        {!isLoadingAgents &&
        !isLoadingExternalApps &&
        !isLoadingRuntimePolicies &&
        !discoveryError &&
        !externalAppDiscoveryError &&
        !runtimePolicyDiscoveryError &&
        agents.length > 0 &&
        externalApps.length > 0 && (
          <form className={styles.onboardingForm} onSubmit={submit}>
            <label className={styles.nameField}>
              <span>Your name</span>
              <input
                value={displayName}
                maxLength={180}
                autoComplete="name"
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="E.g. Jane Doe"
              />
            </label>

            <fieldset className={styles.agentFieldset}>
              <legend>Choose an external app</legend>
              <div className={styles.agentList}>
                {externalApps.map((externalApp) => (
                  <label className={styles.agentCard} key={externalApp.id}>
                    <input
                      type="radio"
                      name="external-app"
                      value={externalApp.id}
                      checked={externalAppId === externalApp.id}
                      onChange={() => setExternalAppId(externalApp.id)}
                      aria-label={externalApp.name}
                    />
                    <span>
                      <strong>{externalApp.name}</strong>
                      <small>{externalApp.slug}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className={styles.agentFieldset}>
              <legend>Choose an agent</legend>
              <div className={styles.agentList}>
                {agents.map((agent) => (
                  <label className={styles.agentCard} key={agent.deploymentId}>
                    <input
                      type="radio"
                      name="agent"
                      value={agent.deploymentId}
                      checked={deploymentId === agent.deploymentId}
                      onChange={() => setDeploymentId(agent.deploymentId)}
                      aria-label={agent.name}
                    />
                    <span>
                      <strong>{agent.name}</strong>
                      <small>{agent.description || "Active production deployment"}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {externalAppId && deploymentId && (
              <fieldset className={styles.agentFieldset}>
                <legend>Choose a runtime policy</legend>
                {compatibleRuntimePolicies.length ? (
                  <div className={styles.agentList}>
                    {compatibleRuntimePolicies.map((policy) => (
                      <label className={styles.agentCard} key={policy.id}>
                        <input
                          type="radio"
                          name="runtime-policy"
                          value={policy.id}
                          checked={runtimePolicyId === policy.id}
                          onChange={() => setRuntimePolicyId(policy.id)}
                          aria-label={policy.name}
                        />
                        <span>
                          <strong>{policy.name}</strong>
                          <small>
                            {policy.maxConcurrentRuns} concurrent · {policy.maxUsesPerToken} uses · {policy.tokenTtlSeconds}s TTL
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className={styles.status}>No active runtime policy is compatible with this external app and agent.</p>
                )}
              </fieldset>
            )}

            {formError && <p className={styles.formError}>{formError}</p>}
            <button
              className={styles.primaryButton}
              type="submit"
              disabled={
                Boolean(externalAppId && deploymentId) &&
                compatibleRuntimePolicies.length === 0
              }
            >
              Start chatting
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

function AgentChat({
  session,
  onChangeAgent,
  onReconnect,
}: {
  session: StarterSession;
  onChangeAgent: () => void;
  onReconnect: () => void;
}) {
  const [input, setInput] = useState("");
  const [events, setEvents] = useState<EventLogItem[]>([]);
  const [stateSnapshot, setStateSnapshot] = useState<Record<string, unknown>>({});
  const [observedTools, setObservedTools] = useState<ChatToolCall[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [showDiagnostics, setShowDiagnostics] = useState(true);
  const recorderRef = useRef<AudioRecorder | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const tokenManager = useMemo(
    () => createStarterRuntimeTokenManager(session),
    [session],
  );
  
  const agent = useMemo(
    () =>
      new DirectZabyRuntimeAgent({
        baseUrl: session.agent.runtimeUrl,
        runtimeToken: tokenManager.provider,
        threadId: session.threadId,
      }),
    [session, tokenManager],
  );

  const stateChangeRafRef = useRef<number | null>(null);
  const pendingStateRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    // Ensure we don't leave a pending rAF update around after unmount/agent change.
    return () => {
      if (stateChangeRafRef.current !== null) {
        window.cancelAnimationFrame(stateChangeRafRef.current);
        stateChangeRafRef.current = null;
      }
      pendingStateRef.current = null;
    };
  }, []);

  const runStatsRef = useRef({
    receivedEvents: 0,
    receivedToolCalls: 0,
    lastStateSnapshotAt: 0,
  });

  const chat = useAgentChat<Record<string, unknown>>({
    agent,
    initialState: {},
    onEvent: (event) => {
      runStatsRef.current.receivedEvents += 1;
      setEvents((previous) =>
        [
          {
            id: crypto.randomUUID(),
            at: new Date().toLocaleTimeString(),
            type: event.type,
            payload: compactEventPayload(event),
          },
          ...previous,
        ].slice(0, 24),
      );
    },
    onStateChange: (state) => {
      // Throttle state snapshot compaction to avoid CPU/memory spikes
      // if the runtime emits lots of state updates during long streams.
      pendingStateRef.current = compactStateSnapshot(state);

      if (stateChangeRafRef.current !== null) return;
      stateChangeRafRef.current = window.requestAnimationFrame(() => {
        stateChangeRafRef.current = null;
        const snapshot = pendingStateRef.current;
        pendingStateRef.current = null;
        if (!snapshot) return;
        runStatsRef.current.lastStateSnapshotAt = Date.now();
        setStateSnapshot(snapshot);
      });
    },
    onToolCall: (toolCall) => {
      runStatsRef.current.receivedToolCalls += 1;
      setObservedTools((previous) => [toolCall, ...previous].slice(0, 8));
    },
  });

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chat.messages, chat.isLoading]);

  useEffect(() => {
    const recorder = createAudioRecorder();
    recorderRef.current = recorder;
    return () => {
      recorder.dispose();
      recorderRef.current = null;
    };
  }, []);

  const toggleRecording = async () => {
    if (isTranscribing || chat.isLoading) return;
    setVoiceError("");
    try {
      if (!isRecording) {
        await recorderRef.current?.start();
        setIsRecording(true);
        return;
      }
      setIsRecording(false);
      setIsTranscribing(true);
      const audio = await recorderRef.current?.stop();
      if (!audio) throw new Error("No audio was recorded.");
      const transcript = await transcribeAudio(audio);
      setInput((current) => `${current}${current.trim() ? " " : ""}${transcript}`);
    } catch (error) {
      setIsRecording(false);
      setVoiceError(getMicrophoneErrorMessage(error));
    } finally {
      setIsTranscribing(false);
    }
  };

  const submitMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || chat.isLoading) return;
    setInput("");
    await chat.sendMessage(message);
  };

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ position: 'relative' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '12px', background: 'linear-gradient(135deg, #6366f1, #a855f7)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', fontWeight: 'bold', fontSize: '18px' }}>
              {session.agent.name.charAt(0)}
            </div>
            <span style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '12px', height: '12px', borderRadius: '50%', background: chat.isLoading ? 'var(--cyan-accent)' : 'var(--success)', border: '2px solid var(--background)', animation: chat.isLoading ? 'pulse 1.2s infinite' : 'none' }}></span>
          </div>
          <div>
            <p className={styles.eyebrow} style={{ margin: 0 }}>Agent Terminal</p>
            <h1>{session.agent.name}</h1>
            <p style={{ margin: 0 }}>
              <span>Active User:</span> <strong>{session.displayName}</strong>
            </p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={() => setShowDiagnostics(!showDiagnostics)}
            title="Toggle Diagnostics panel"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg>
            {showDiagnostics ? "Hide Sidebar" : "Show Sidebar"}
          </button>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={onChangeAgent}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
            Change agent
          </button>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={chat.stop}
            disabled={!chat.isLoading}
            style={{ color: chat.isLoading ? 'var(--danger)' : 'var(--soft)', borderColor: chat.isLoading ? 'rgba(239, 68, 68, 0.3)' : 'var(--border)' }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"></rect></svg>
            Stop
          </button>
        </div>
      </header>

      <section className={showDiagnostics ? styles.grid : `${styles.grid} ${styles.collapsedGrid}`}>
        <div className={styles.chatPanel}>
          <div className={styles.chatHeader} style={{ padding: '0 0 12px', borderBottom: '1px solid rgba(255,255,255,0.08)', marginBottom: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Chat with {session.agent.name}</h2>
          </div>
          <div className={styles.messages}>
            {chat.messages.length === 0 ? (
              <div className={styles.emptyState}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent)', marginBottom: '16px' }}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                <h2>Start the conversation</h2>
                <p>
                  Send a message to start interacting with the agent. The client will mint a runtime token to keep your credentials private.
                </p>
              </div>
            ) : (
              chat.messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
          
          {chat.error && (
            <div className={styles.errorBox}>
              <span>{chat.error.message}</span>
              {isErrorStatus(chat.error, 403) ? (
                <button type="button" onClick={onChangeAgent}>Change selection</button>
              ) : isErrorStatus(chat.error, 401) ? (
                <button type="button" onClick={onReconnect}>Reconnect</button>
              ) : null}
            </div>
          )}

          <form className={styles.composer} onSubmit={submitMessage}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={`Message ${session.agent.name}…`}
              rows={2}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitMessage(e as any);
                }
              }}
            />
            <div className={styles.composerActions}>
              <button
                className={`${styles.voiceButton} ${isRecording ? styles.recording : ""}`}
                type="button"
                aria-label={isRecording ? "Stop voice recording" : "Start voice recording"}
                title={isRecording ? "Stop voice recording" : "Start voice recording"}
                disabled={isTranscribing || chat.isLoading}
                onClick={toggleRecording}
              >
                {isRecording ? (
                  <span style={{ display: 'block', width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }}></span>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v1a7 7 0 0 1-14 0v-1"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>
                )}
              </button>
              
              <div>
                <button 
                  className={styles.submitButton} 
                  type="submit" 
                  disabled={chat.isLoading || !input.trim()}
                >
                  {chat.isLoading ? (
                    <>
                      <span>Responding…</span>
                      <span style={{ display: 'inline-flex', gap: '3px' }}>
                        <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'currentColor', animation: 'pulse 0.8s infinite alternate' }}></span>
                        <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'currentColor', animation: 'pulse 0.8s infinite alternate 0.2s' }}></span>
                        <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'currentColor', animation: 'pulse 0.8s infinite alternate 0.4s' }}></span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Send</span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                    </>
                  )}
                </button>
              </div>
            </div>
            {(isRecording || isTranscribing || voiceError) && (
              <p className={voiceError ? styles.voiceError : styles.voiceStatus} role="status">
                {voiceError || (isTranscribing ? (
                  <>
                    <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--cyan-accent)', marginRight: '6px', animation: 'pulse 0.8s infinite alternate' }}></span>
                    Transcribing speech to text…
                  </>
                ) : (
                  <>
                    <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: '#ef4444', marginRight: '6px', animation: 'pulse 0.8s infinite alternate' }}></span>
                    Recording
                  </>
                ))}
              </p>
            )}
          </form>
        </div>

        {showDiagnostics && (
          <aside className={styles.diagnostics}>
            <DiagnosticSection title="Runtime Session">
              <dl className={styles.kv}>
                <div>
                  <dt>Gateway</dt>
                  <dd>{session.agent.runtimeUrl}</dd>
                </div>
                <div>
                  <dt>Token Scope</dt>
                  <dd>Single agent execution</dd>
                </div>
                <div>
                  <dt>Quota Policy</dt>
                  <dd>{session.runtimePolicy.name}</dd>
                </div>
              </dl>
            </DiagnosticSection>
            <DiagnosticSection title="AIUI Agent State">
              <pre>{JSON.stringify(stateSnapshot, null, 2)}</pre>
            </DiagnosticSection>
            <DiagnosticSection title="Observed Tools">
              <p className={styles.muted}>
                {observedTools.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                    {observedTools.map((tool, idx) => (
                      <span key={idx} style={{ background: 'rgba(99, 102, 241, 0.15)', border: '1px solid rgba(99, 102, 241, 0.25)', color: '#a5b4fc', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontFamily: 'monospace' }}>
                        {tool.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  "No active tool invocations observed."
                )}
              </p>
            </DiagnosticSection>
            <DiagnosticSection title="Trace Stream">
              <ol className={styles.eventList}>
                {events.map((event) => (
                  <EventLogRow key={event.id} event={event} />
                ))}
              </ol>
            </DiagnosticSection>
          </aside>
        )}
      </section>
    </main>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const roleName = isUser ? "You" : message.role === "assistant" ? "Assistant" : "System";
  
  return (
    <article className={`${styles.message} ${styles[message.role] ?? ""}`}>
      <div className={styles.messageMeta}>
        <span style={{ color: isUser ? '#c7d2fe' : 'var(--cyan-accent)' }}>{roleName}</span>
        {message.isStreaming && <span>streaming</span>}
      </div>
      <div>
        {isUser ? <p>{message.content || "…"}</p> : renderMarkdown(message.content)}
      </div>
    </article>
  );
}

function DiagnosticSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(true);
  
  return (
    <section className={styles.diagnosticSection}>
      <h2 style={{ cursor: 'pointer' }} onClick={() => setIsOpen(!isOpen)}>
        <span>{title}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}><polyline points="6 9 12 15 18 9"></polyline></svg>
      </h2>
      {isOpen && children}
    </section>
  );
}

export function EventLogRow({ event }: { event: EventLogItem }) {
  return (
    <li>
      <span>{event.at}</span>
      <code>{event.type}</code>
    </li>
  );
}

function isErrorStatus(error: Error, status: number) {
  return "status" in error && error.status === status;
}
