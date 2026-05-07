import { createReadStream, existsSync, readdirSync, readFileSync, readSync, stat, statSync, openSync, closeSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.env.PORT || 4175);
const host = "127.0.0.1";
const sessionsRoot = resolve(process.env.CODEX_SESSIONS_ROOT || join(process.env.USERPROFILE || "", ".codex", "sessions"));
const codexHome = resolve(process.env.CODEX_HOME || join(process.env.USERPROFILE || "", ".codex"));
const globalStatePath = join(codexHome, ".codex-global-state.json");
const sessionIndexPath = join(codexHome, "session_index.jsonl");
const desktopLogRoot = resolveDesktopLogRoot();
const clients = new Map();
let activeSessionPath = "";
let activePosition = 0;
let activeSessionTitle = "";
let activeLocationKey = "";
let activeWorkspaceKey = "";
let activeThreadId = "";
let lastThreadSelectionAt = 0;
let lastWorkspaceSelectionAt = 0;
let workspaceBaselineSessionPath = "";
let workspaceBaselinePosition = 0;
let pendingPartial = "";
let eventCounter = 0;
const desktopLogPositions = new Map();
const recentTurnStarts = new Map();

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png"
};

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);

  if (url.pathname === "/events") {
    const debugOnly = url.searchParams.get("debugOnly") === "1";
    const clientId = url.searchParams.get("clientId") || "";
    const isolatedClient = Boolean(debugOnly || clientId);
    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "connection": "keep-alive",
      "x-accel-buffering": "no"
    });
    response.write(`event: watcher-ready\ndata: ${JSON.stringify(isolatedClient ? {
      sessionPath: activeSessionPath,
      chatTitle: activeSessionTitle
    } : currentWatcherPayload())}\n\n`);
    clients.set(response, {
      debugOnly,
      clientId,
      clientType: url.searchParams.get("clientType") || "page"
    });
    request.on("close", () => clients.delete(response));
    return;
  }

  if (url.pathname === "/status") {
    const clientSummary = Array.from(clients.values()).map((client) => ({
      debugOnly: client.debugOnly,
      clientId: client.clientId,
      clientType: client.clientType
    }));
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({
      ok: true,
      clients: clientSummary,
      activeThreadId,
      activeSessionPath,
      activeSessionTitle
    }));
    return;
  }

  if (url.pathname === "/debug/trigger") {
    broadcast("codex-user-message", {
      id: `debug-${Date.now()}`,
      message: url.searchParams.get("message") || "Debug new-message event",
      source: "debug-trigger",
      clientId: url.searchParams.get("clientId") || "",
      chatTitle: url.searchParams.get("chatTitle") || activeSessionTitle
    });
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/status") {
    broadcast("codex-status-message", {
      id: `debug-status-${Date.now()}`,
      message: url.searchParams.get("message") || "Codex status update",
      source: "debug-trigger",
      clientId: url.searchParams.get("clientId") || "",
      chatTitle: url.searchParams.get("chatTitle") || activeSessionTitle
    });
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/agent-status") {
    const message = extractCodexStatusMessage({
      type: "event_msg",
      payload: {
        type: "agent_message",
        message: url.searchParams.get("message") || ""
      }
    });

    if (message) {
      broadcast("codex-status-message", {
        id: `debug-agent-status-${Date.now()}`,
        message,
        source: url.searchParams.get("real") === "1" ? "codex-session-jsonl" : "debug-trigger",
        kind: "agent-status",
        clientId: url.searchParams.get("clientId") || "",
        sessionPath: activeSessionPath,
        chatTitle: url.searchParams.get("chatTitle") || activeSessionTitle
      });
    }

    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, broadcast: Boolean(message), message, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/session") {
    const sessionPath = url.searchParams.get("sessionPath") || `debug-session-${Date.now()}.jsonl`;
    const chatTitle = url.searchParams.get("chatTitle") || titleFromFileName(sessionPath);
    const active = url.searchParams.get("active") === "1";
    const lastStatusMessage = normalizeStatusMessage(url.searchParams.get("lastStatus") || "");
    activeSessionPath = sessionPath;
    activeSessionTitle = chatTitle;
    activeLocationKey = `session:${sessionPath}`;
    pendingPartial = "";
    broadcast("watcher-ready", {
      sessionPath,
      chatTitle,
      active,
      reset: !active,
      lastStatusMessage,
      source: "debug-trigger",
      clientId: url.searchParams.get("clientId") || ""
    });
    if (active && lastStatusMessage) {
      broadcastCodexStatus(lastStatusMessage, sessionPath, {
        source: "debug-trigger",
        kind: "agent-status",
        clientId: url.searchParams.get("clientId") || ""
      });
    }
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, sessionPath, chatTitle, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/thread-click") {
    const threadId = url.searchParams.get("threadId") || "";
    if (threadId) {
      setActiveThreadFromId(threadId, {
        source: "debug-trigger",
        clientId: url.searchParams.get("clientId") || "",
        forceInactive: url.searchParams.get("inactive") === "1"
      });
    }
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: Boolean(threadId), threadId, activeSessionPath, activeSessionTitle, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/turn-start") {
    const threadId = url.searchParams.get("threadId") || "";
    if (threadId) {
      setActiveThreadFromId(threadId, {
        active: true,
        source: "debug-turn-start",
        clientId: url.searchParams.get("clientId") || "",
        selectionTimeMs: Date.now()
      });
      broadcastTurnStart(threadId, Date.now(), { clientId: url.searchParams.get("clientId") || "" });
    }
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: Boolean(threadId), threadId, activeSessionPath, activeSessionTitle, clients: clients.size }));
    return;
  }

  if (url.pathname === "/debug/workspace-switch") {
    const root = url.searchParams.get("root") || `debug-workspace-${Date.now()}`;
    setActiveWorkspaceRoots([root], url.searchParams.get("title") || basename(root), {
      source: "debug-trigger",
      clientId: url.searchParams.get("clientId") || ""
    });
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, activeSessionPath, activeSessionTitle, clients: clients.size }));
    return;
  }

  const pathname = url.pathname === "/" ? "/pet-duel-demo-fx/index.html" : url.pathname;
  const target = normalize(join(root, decodeURIComponent(pathname)));

  if (!target.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  stat(target, (error, stats) => {
    if (error || !stats.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "content-type": types[extname(target)] || "application/octet-stream"
    });
    createReadStream(target).pipe(response);
  });
});

server.listen(port, host, () => {
  console.log(`Pet duel FX demo: http://${host}:${port}/pet-duel-demo-fx/index.html`);
  console.log(`Watching Codex user messages under: ${sessionsRoot}`);
  initializeWatcher();
  setInterval(pollCodexSession, 750).unref();
  setInterval(pollCodexUiSelection, 700).unref();
  setInterval(pollDesktopLogSelection, 700).unref();
  setInterval(() => broadcast("watcher-ping", { time: Date.now(), sessionPath: activeSessionPath, chatTitle: activeSessionTitle }), 15000).unref();
});

function broadcast(event, data) {
  const packet = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const [client, options] of clients) {
    if (data?.clientId && options.clientId !== data.clientId) continue;
    if (options.debugOnly && data?.source !== "debug-trigger") continue;
    if (options.clientId && data?.clientId !== options.clientId) continue;
    client.write(packet);
  }
}

function currentWatcherPayload(extra = {}) {
  const focusState = readThreadFocusState(activeSessionPath || "");
  return {
    sessionPath: activeSessionPath,
    chatTitle: activeSessionTitle,
    active: Boolean(focusState.active),
    reset: !focusState.active,
    lastStatusMessage: focusState.lastStatusMessage || "",
    ...extra
  };
}

function initializeWatcher() {
  const selectedThread = findLatestSelectedThreadFromDesktopLogs();
  if (selectedThread) {
    setActiveThreadFromId(selectedThread.threadId, {
      active: selectedThread.active,
      source: "desktop-log-initial",
      selectionTimeMs: selectedThread.mtimeMs
    });
    return;
  }

  const latest = findLatestSessionFile(sessionsRoot);
  if (!latest) {
    console.warn("No Codex session JSONL file found yet.");
    return;
  }

  activeSessionPath = latest.path;
  activePosition = latest.size;
  activeLocationKey = `session:${activeSessionPath}`;
  activeThreadId = threadIdFromSessionPath(activeSessionPath);
  activeSessionTitle = titleForThread(activeThreadId, latest.path, latest.size);
  pendingPartial = "";
  console.log(`Active Codex session: ${activeSessionPath}`);
}

function pollCodexSession() {
  const latest = findLatestSessionFile(sessionsRoot);
  if (!latest) return;

  if (activeLocationKey.startsWith("workspace:")) {
    if (!workspaceBaselineSessionPath || latest.path !== workspaceBaselineSessionPath) {
      workspaceBaselineSessionPath = latest.path;
      workspaceBaselinePosition = latest.size;
      return;
    }
    if (latest.size <= workspaceBaselinePosition || latest.mtimeMs <= lastWorkspaceSelectionAt) return;

    activeSessionPath = latest.path;
    activePosition = workspaceBaselinePosition;
    activeLocationKey = `session:${activeSessionPath}`;
    activeThreadId = threadIdFromSessionPath(activeSessionPath);
    activeSessionTitle = titleForThread(activeThreadId, latest.path, latest.size);
    pendingPartial = "";
    console.log(`Workspace activity switched to Codex session: ${activeSessionPath}`);
    broadcast("watcher-ready", { sessionPath: activeSessionPath, chatTitle: activeSessionTitle });
  }

  if (activeThreadId && !latest.path.includes(activeThreadId)) {
    const selectedSession = activeSessionPath && existsSync(activeSessionPath)
      ? { path: activeSessionPath, size: statSync(activeSessionPath).size }
      : null;
    if (selectedSession && selectedSession.size > activePosition) {
      const chunk = readRange(selectedSession.path, activePosition, selectedSession.size - activePosition);
      activePosition = selectedSession.size;
      parseAppendedLines(chunk);
    }
    return;
  }

  if (latest.path !== activeSessionPath) {
    activeSessionPath = latest.path;
    activePosition = latest.size;
    activeLocationKey = `session:${activeSessionPath}`;
    activeThreadId = threadIdFromSessionPath(activeSessionPath);
    activeSessionTitle = titleForThread(activeThreadId, latest.path, latest.size);
    pendingPartial = "";
    console.log(`Switched Codex session: ${activeSessionPath}`);
    broadcast("watcher-ready", { sessionPath: activeSessionPath, chatTitle: activeSessionTitle });
    return;
  }

  if (latest.size < activePosition) {
    activePosition = latest.size;
    pendingPartial = "";
    return;
  }

  if (latest.size === activePosition) return;

  const chunk = readRange(activeSessionPath, activePosition, latest.size - activePosition);
  activePosition = latest.size;
  parseAppendedLines(chunk);
}

function pollCodexUiSelection() {
  const workspace = readActiveWorkspace();
  if (!workspace) return;
  setActiveWorkspaceRoots(workspace.roots, workspace.title);
}

function setActiveWorkspaceRoots(roots, title = "", options = {}) {
  const key = `workspace:${roots.join("|")}`;
  if (!activeWorkspaceKey) {
    activeWorkspaceKey = key;
    return;
  }
  if (key === activeWorkspaceKey) return;

  activeWorkspaceKey = key;
  activeLocationKey = key;
  activeThreadId = "";
  activeSessionPath = key;
  activeSessionTitle = String(title || "").replace(/\s+/g, " ").trim() || "Codex project";
  activePosition = 0;
  lastWorkspaceSelectionAt = Date.now();
  const latest = findLatestSessionFile(sessionsRoot);
  workspaceBaselineSessionPath = latest?.path || "";
  workspaceBaselinePosition = latest?.size || 0;
  pendingPartial = "";
  console.log(`Switched Codex workspace: ${activeSessionTitle}`);
  broadcast("watcher-ready", {
    sessionPath: activeSessionPath,
    chatTitle: activeSessionTitle,
    source: options.source,
    clientId: options.clientId || ""
  });
}

function pollDesktopLogSelection() {
  if (!desktopLogRoot) return;
  for (const filePath of findRecentDesktopLogs(desktopLogRoot)) {
    let stats;
    try {
      stats = statSync(filePath);
    } catch {
      continue;
    }

    const previous = desktopLogPositions.get(filePath);
    if (previous == null) {
      desktopLogPositions.set(filePath, stats.size);
      continue;
    }
    if (stats.size < previous) {
      desktopLogPositions.set(filePath, 0);
      continue;
    }
    if (stats.size === previous) continue;

    const chunk = readRange(filePath, previous, stats.size - previous);
    desktopLogPositions.set(filePath, stats.size);
    parseDesktopLogLines(chunk);
  }
}

function parseDesktopLogLines(chunk) {
  for (const line of chunk.split(/\r?\n/)) {
    const timestamp = Date.parse(line.slice(0, 24));
    const selectionTimeMs = Number.isFinite(timestamp) ? timestamp : Date.now();
    const isTurnStart =
      line.includes("method=turn/start") ||
      line.includes("method=turn/steer");
    const isThreadNavigation =
      line.includes("method=thread/read") ||
      line.includes("method=thread/resume") ||
      isTurnStart;
    if (!isThreadNavigation) continue;
    const match = /\bconversationId=([0-9a-f-]{36})\b/i.exec(line);
    if (!match) continue;
    const threadId = match[1];
    setActiveThreadFromId(threadId, {
      active: isTurnStart,
      source: isTurnStart ? "desktop-turn-start" : "desktop-thread-selection",
      selectionTimeMs
    });
    if (isTurnStart) {
      console.log(`Detected Codex turn start: ${threadId}`);
      broadcastTurnStart(threadId, selectionTimeMs);
    }
  }
}

function findLatestSelectedThreadFromDesktopLogs() {
  if (!desktopLogRoot) return null;
  const files = findRecentDesktopLogs(desktopLogRoot);
  const selected = [];

  for (const filePath of files) {
    let stats;
    try {
      stats = statSync(filePath);
    } catch {
      continue;
    }

    const length = Math.min(stats.size, 512 * 1024);
    if (!length) continue;
    const text = readRange(filePath, stats.size - length, length);
    for (const line of text.split(/\r?\n/)) {
      const isThreadNavigation =
        line.includes("method=thread/read") ||
        line.includes("method=thread/resume") ||
        line.includes("method=turn/start") ||
        line.includes("method=turn/steer");
      if (!isThreadNavigation) continue;
      const match = /\bconversationId=([0-9a-f-]{36})\b/i.exec(line);
      if (!match) continue;
      const timestamp = Date.parse(line.slice(0, 24));
      selected.push({
        threadId: match[1],
        mtimeMs: Number.isFinite(timestamp) ? timestamp : stats.mtimeMs,
        active: line.includes("method=turn/start") || line.includes("method=turn/steer")
      });
    }
  }

  return selected.sort((a, b) => a.mtimeMs - b.mtimeMs).at(-1) || null;
}

function setActiveThreadFromId(threadId, options = {}) {
  const thread = lookupThread(threadId);
  const key = `thread:${threadId}`;
  if (key === activeLocationKey && thread.title === activeSessionTitle) return;

  const focusState = readThreadFocusState(thread.path || "");
  const isActiveThread = options.forceInactive ? false : options.active === true || focusState.active;
  const lastStatusMessage = options.forceInactive ? "" : options.lastStatusMessage || focusState.lastStatusMessage;
  activeLocationKey = key;
  activeThreadId = threadId;
  lastThreadSelectionAt = options.selectionTimeMs || Date.now();
  activeSessionPath = thread.path || key;
  activeSessionTitle = thread.title || "Codex chat";
  activePosition = focusState.position || (thread.path && existsSync(thread.path) ? statSync(thread.path).size : 0);
  pendingPartial = "";
  console.log(`Switched Codex thread: ${activeSessionTitle} (${threadId})`);
  broadcast("watcher-ready", {
    sessionPath: activeSessionPath,
    chatTitle: activeSessionTitle,
    active: isActiveThread,
    reset: !isActiveThread,
    lastStatusMessage,
    source: options.source,
    clientId: options.clientId || ""
  });
  if (isActiveThread && lastStatusMessage) {
    broadcastCodexStatus(lastStatusMessage, activeSessionPath, {
      source: options.source || "codex-session-jsonl",
      kind: "agent-status",
      clientId: options.clientId || ""
    });
  }
}

function broadcastTurnStart(threadId, selectionTimeMs, options = {}) {
  const previous = recentTurnStarts.get(threadId) || 0;
  if (selectionTimeMs - previous < 850) return;
  recentTurnStarts.set(threadId, selectionTimeMs);
  eventCounter += 1;
  broadcast("codex-user-message", {
    id: `desktop-turn-${selectionTimeMs}-${eventCounter}`,
    message: "Codex user message",
    source: "desktop-turn-start",
    clientId: options.clientId || "",
    sessionPath: activeSessionPath,
    chatTitle: activeSessionTitle
  });
}

function parseAppendedLines(chunk) {
  const text = pendingPartial + chunk;
  const lines = text.split(/\r?\n/);
  pendingPartial = lines.pop() || "";

  for (const line of lines) {
    if (!line.trim()) continue;

    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }

    if (event.type === "event_msg" && event.payload?.type === "user_message") {
      eventCounter += 1;
      broadcast("codex-user-message", {
        id: `${Date.now()}-${eventCounter}`,
        message: event.payload.message || "Codex user message",
        source: "codex-session-jsonl",
        sessionPath: activeSessionPath,
        chatTitle: activeSessionTitle
      });
      continue;
    }

    const statusMessage = extractCodexStatusMessage(event);
    if (statusMessage) {
      broadcastCodexStatus(statusMessage, activeSessionPath);
    }
  }
}

function broadcastCodexStatus(message, sessionPath, options = {}) {
  eventCounter += 1;
  broadcast("codex-status-message", {
    id: `${Date.now()}-${eventCounter}`,
    message,
    source: options.source || "codex-session-jsonl",
    kind: options.kind || "",
    clientId: options.clientId || "",
    sessionPath,
    chatTitle: activeSessionTitle
  });
}

function readThreadFocusState(sessionPath) {
  if (!sessionPath || !existsSync(sessionPath)) {
    return { active: false, lastStatusMessage: "", position: 0 };
  }

  let stats;
  try {
    stats = statSync(sessionPath);
  } catch {
    return { active: false, lastStatusMessage: "", position: 0 };
  }

  const maxBytes = Math.min(stats.size, 512 * 1024);
  if (!maxBytes) return { active: false, lastStatusMessage: "", position: stats.size };

  const text = readRange(sessionPath, Math.max(0, stats.size - maxBytes), maxBytes);
  let lastStatusMessage = "";
  let lastActivityIndex = -1;
  let lastCompletionIndex = -1;
  let lineIndex = 0;

  for (const line of text.split(/\r?\n/)) {
    lineIndex += 1;
    if (!line.trim()) continue;

    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }

    const statusMessage = extractCodexStatusMessage(event);
    if (statusMessage) {
      lastStatusMessage = statusMessage;
      lastActivityIndex = lineIndex;
      continue;
    }

    if (event.type === "event_msg" && event.payload?.type === "user_message") {
      lastActivityIndex = lineIndex;
      continue;
    }

    if (isTurnCompletionEvent(event)) {
      lastCompletionIndex = lineIndex;
    }
  }

  const recentEnoughToBeThinking = Date.now() - stats.mtimeMs < 2 * 60 * 1000;
  return {
    active: recentEnoughToBeThinking && lastActivityIndex > lastCompletionIndex,
    lastStatusMessage,
    position: stats.size
  };
}

function isTurnCompletionEvent(event) {
  const payload = event?.payload || {};
  const type = String(event?.type || "");
  const payloadType = String(payload.type || "");
  const status = String(payload.status || "");
  return type === "turn_context" ||
    type === "turn_complete" ||
    payloadType === "turn_complete" ||
    payloadType === "exec_command_end" ||
    payloadType === "patch_apply_end" ||
    status === "completed";
}

function readActiveWorkspace() {
  let state;
  try {
    state = JSON.parse(readFileSync(globalStatePath, "utf8"));
  } catch {
    return null;
  }

  const roots = Array.isArray(state["active-workspace-roots"]) ? state["active-workspace-roots"].filter(Boolean) : [];
  if (roots.length === 0) return null;
  const labels = state["electron-workspace-root-labels"] || {};
  const title = roots
    .map((root) => labels[root] || basename(root))
    .filter(Boolean)
    .join(", ");
  return { roots, title: title || "Codex project" };
}

function lookupThread(threadId) {
  const indexed = lookupThreadInSessionIndex(threadId);
  if (indexed) return indexed;

  const session = findSessionFileByThreadId(threadId);
  if (session) {
    return {
      path: session.path,
      title: deriveSessionTitle(session.path, session.size)
    };
  }

  return {
    path: "",
    title: "Codex chat"
  };
}

function titleForThread(threadId, sessionPath, size = 0) {
  const indexed = threadId ? lookupThreadInSessionIndex(threadId) : null;
  if (indexed?.title) return indexed.title;
  return sessionPath ? deriveSessionTitle(sessionPath, size) : "Codex chat";
}

function lookupThreadInSessionIndex(threadId) {
  let text;
  try {
    text = readFileSync(sessionIndexPath, "utf8");
  } catch {
    return null;
  }

  for (const line of text.split(/\r?\n/).reverse()) {
    if (!line.trim()) continue;
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      continue;
    }
    if (item.id !== threadId) continue;

    const session = findSessionFileByThreadId(threadId);
    return {
      path: session?.path || "",
      title: item.thread_name || (session ? deriveSessionTitle(session.path, session.size) : "Codex chat")
    };
  }

  return null;
}

function findSessionFileByThreadId(threadId) {
  let match = null;

  function visit(current) {
    if (match) return;
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (match) return;
      const child = join(current, entry.name);
      if (entry.isDirectory()) {
        visit(child);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".jsonl") || !entry.name.includes(threadId)) continue;
      try {
        const stats = statSync(child);
        match = { path: child, size: stats.size };
      } catch {
        match = { path: child, size: 0 };
      }
    }
  }

  visit(sessionsRoot);
  return match;
}

function deriveSessionTitle(filePath, size = 0) {
  const maxBytes = Math.min(size || 0, 512 * 1024);
  if (!maxBytes) return titleFromFileName(filePath);

  const text = readRange(filePath, 0, maxBytes);
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line);
      const message = event?.type === "event_msg" && event.payload?.type === "user_message"
        ? event.payload.message
        : "";
      const title = titleFromUserMessage(message);
      if (title) return title;
    } catch {
      continue;
    }
  }

  return titleFromFileName(filePath);
}

function titleFromUserMessage(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  if (!text) return "";

  const lower = text.toLowerCase();
  if (lower.includes("pet") && (lower.includes("eat this") || lower.includes("wake") || lower.includes("startup"))) {
    return "Fix pet startup message";
  }
  if (lower.includes("walking") && lower.includes("drag")) {
    return "Fix pet drag walking";
  }

  const words = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);

  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ");
}

function titleFromFileName(filePath) {
  const match = /rollout-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-([^-]+(?:-[^-]+)*?)-[0-9a-f-]+\.jsonl$/i.exec(filePath);
  if (!match) return "Codex chat";
  return match[1]
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function threadIdFromSessionPath(filePath) {
  const match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(String(filePath || ""));
  return match ? match[1] : "";
}

function extractCodexStatusMessage(event) {
  if (event.type === "event_msg") {
    const payload = event.payload || {};
    if (payload.type !== "agent_message") return "";

    const message = normalizeStatusMessage(payload.message);
    return message;
  }

  return "";
}

function normalizeStatusMessage(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  return text;
}

function resolveDesktopLogRoot() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const packageRoot = join(localAppData, "Packages");
  let packageDir = "";
  try {
    packageDir = readdirSync(packageRoot, { withFileTypes: true })
      .find((entry) => entry.isDirectory() && entry.name.startsWith("OpenAI.Codex_"))?.name || "";
  } catch {
    return "";
  }

  if (!packageDir) return "";
  return join(packageRoot, packageDir, "LocalCache", "Local", "Codex", "Logs");
}

function findRecentDesktopLogs(root) {
  const files = [];

  function visit(directory, depth = 0) {
    if (depth > 4) return;
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const filePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(filePath, depth + 1);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".log")) continue;
      try {
        const stats = statSync(filePath);
        files.push({ filePath, mtimeMs: stats.mtimeMs });
      } catch {
        continue;
      }
    }
  }

  visit(root);
  return files
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, 16)
    .map((entry) => entry.filePath);
}

function readRange(filePath, start, length) {
  const buffer = Buffer.alloc(length);
  const fd = openSync(filePath, "r");
  try {
    const bytesRead = readSync(fd, buffer, 0, length, start);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

function findLatestSessionFile(directory) {
  let latest = null;

  function visit(current) {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const child = join(current, entry.name);
      if (entry.isDirectory()) {
        visit(child);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;

      let stats;
      try {
        stats = statSync(child);
      } catch {
        continue;
      }

      if (!latest || stats.mtimeMs > latest.mtimeMs) {
        latest = { path: child, mtimeMs: stats.mtimeMs, size: stats.size };
      }
    }
  }

  visit(directory);
  return latest;
}
