const STATES = {
  idle: { row: 0, frames: 6, fps: 7 },
  runningRight: { row: 1, frames: 8, fps: 12 },
  runningLeft: { row: 2, frames: 8, fps: 12 },
  waving: { row: 3, frames: 4, fps: 8 },
  jumping: { row: 4, frames: 5, fps: 10 },
  failed: { row: 5, frames: 8, fps: 8 },
  waiting: { row: 6, frames: 6, fps: 7 },
  running: { row: 7, frames: 6, fps: 12 },
  review: { row: 8, frames: 6, fps: 7 }
};

const CELL = { width: 192, height: 208 };
const OPENING_MESSAGE = "Eat This!";
const LAST_STATUS_STORAGE_KEY = "doomguy:last-status";
const LAST_SESSION_STORAGE_KEY = "doomguy:last-session";
const wait = (ms, signal) => new Promise((resolve) => {
  if (signal?.aborted) {
    resolve(false);
    return;
  }

  const timer = window.setTimeout(() => resolve(true), ms);
  signal?.addEventListener("abort", () => {
    window.clearTimeout(timer);
    resolve(false);
  }, { once: true });
});

class PetInstance {
  constructor({ id, stage, role, xPercent }) {
    this.id = id;
    this.role = role;
    this.stateName = "idle";
    this.frame = 0;
    this.frameTimer = 0;
    this.lastTick = performance.now();
    this.xPercent = xPercent;

    this.element = document.createElement("div");
    this.element.className = `pet ${role}`;
    this.element.style.left = `${xPercent}%`;
    this.element.dataset.petId = id;

    this.sprite = document.createElement("div");
    this.sprite.className = "pet-sprite";

    this.weapon = document.createElement("div");
    this.weapon.className = "weapon";
    this.weapon.innerHTML = '<span class="muzzle"></span><span class="beam"></span>';

    this.spawnFx = document.createElement("div");
    this.spawnFx.className = "spawn-fx";
    this.spawnFx.innerHTML = '<span class="spawn-core"></span><span class="spawn-ring"></span><span class="spawn-spark s1"></span><span class="spawn-spark s2"></span><span class="spawn-spark s3"></span>';

    this.decomposeFx = document.createElement("div");
    this.decomposeFx.className = "decompose-fx";
    this.decomposeFx.innerHTML = Array.from({ length: 10 }, (_, index) => `<span class="fragment f${index + 1}"></span>`).join("");

    this.element.append(this.spawnFx, this.sprite, this.weapon, this.decomposeFx);
    stage.append(this.element);
    this.setState("idle");
  }

  setState(stateName) {
    if (this.stateName === stateName) return;
    this.stateName = stateName;
    this.frame = 0;
    this.frameTimer = 0;
    this.updateSprite();
  }

  setRole(role) {
    this.role = role;
    this.element.classList.remove("active", "challenger", "defeated");
    this.element.classList.add(role);
  }

  setX(percent) {
    this.xPercent = percent;
    this.element.style.left = `${percent}%`;
  }

  faceTarget(target) {
    const facing = target && target.xPercent < this.xPercent ? "facing-left" : "facing-right";
    this.facing = facing;
    this.element.classList.remove("facing-left", "facing-right");
    this.element.classList.add(facing);
  }

  directionalRunState() {
    return this.facing === "facing-left" ? "runningLeft" : "runningRight";
  }

  setDirectionalPose(frame = 0) {
    this.setState(this.directionalRunState());
    const state = STATES[this.stateName] ?? STATES.idle;
    this.frame = Math.min(frame, state.frames - 1);
    this.frameTimer = -Number.MAX_SAFE_INTEGER;
    this.updateSprite();
  }

  setPlantedPose() {
    this.setState("review");
    this.frame = 0;
    this.frameTimer = -Number.MAX_SAFE_INTEGER;
    this.updateSprite();
  }

  resumeAnimation() {
    this.frameTimer = 0;
  }

  addPhase(phase) {
    this.clearPhases();
    this.element.classList.add(phase);
  }

  clearPhases() {
    this.element.classList.remove(
      "spawn-in",
      "turn-target",
      "draw-weapon",
      "aim",
      "fire",
      "hit-react",
      "knock-left",
      "decomposing",
      "decompose-preview",
      "kill-confirmed",
      "victory-idle",
      "transfer-run",
      "drag-running",
      "drop-settle",
      "idle-stance"
    );
  }

  tick(now) {
    const state = STATES[this.stateName] ?? STATES.idle;
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    this.frameTimer += elapsed;

    const frameMs = 1000 / state.fps;
    if (this.frameTimer >= frameMs) {
      this.frameTimer = 0;
      this.frame = (this.frame + 1) % state.frames;
      this.updateSprite();
    }
  }

  updateSprite() {
    const state = STATES[this.stateName] ?? STATES.idle;
    this.sprite.style.backgroundPosition = `calc(-${this.frame * CELL.width}px * var(--scale)) calc(-${state.row * CELL.height}px * var(--scale))`;
  }

  destroy() {
    this.element.remove();
  }
}

class PetManager {
  constructor(stage, bubble = null) {
    this.stage = stage;
    this.bubble = bubble;
    this.pets = new Map();
    this.slots = {
      left: 34,
      right: 66
    };
    this.activeSlot = "left";
    this.active = this.createPet("alpha", "active", this.slots[this.activeSlot]);
    this.updateBubbleAnchor();
    this.animationFrame = 0;
    this.dragRunTimeout = 0;
    this.dropSettleTimeout = 0;
    this.dragging = false;
    this.onDragStart = null;
    this.onDragEnd = null;
    this.active.addPhase("idle-stance");
    this.loop = this.loop.bind(this);
    this.loop();
  }

  createPet(id, role, xPercent) {
    const pet = new PetInstance({ id, stage: this.stage, role, xPercent });
    this.pets.set(id, pet);
    return pet;
  }

  createChallenger() {
    const id = `challenger-${Date.now()}`;
    const challengerSlot = this.activeSlot === "left" ? "right" : "left";
    const challenger = this.createPet(id, "challenger", this.slots[challengerSlot]);
    challenger.slot = challengerSlot;
    return challenger;
  }

  promote(pet) {
    if (this.active && this.active !== pet) {
      this.removePet(this.active);
    }
    pet.setRole("active");
    this.activeSlot = pet.slot || (pet.xPercent < 50 ? "left" : "right");
    pet.setX(this.slots[this.activeSlot]);
    pet.clearPhases();
    pet.setState("idle");
    pet.addPhase("idle-stance");
    this.active = pet;
    document.getElementById("active-pet-label").textContent = `active: ${pet.id} (${this.activeSlot})`;
    this.updateBubbleAnchor();
  }

  resetFirstRun() {
    window.clearTimeout(this.dragRunTimeout);
    window.clearTimeout(this.dropSettleTimeout);
    this.dragging = false;

    for (const pet of this.pets.values()) {
      pet.destroy();
    }

    this.pets.clear();
    this.activeSlot = "left";
    this.active = this.createPet("alpha", "active", this.slots[this.activeSlot]);
    this.active.clearPhases();
    this.active.setState("idle");
    this.active.addPhase("idle-stance");
    document.getElementById("active-pet-label").textContent = "active: alpha";
    this.updateBubbleAnchor();
  }

  updateBubbleAnchor() {
    if (!this.bubble) return;
    this.bubble.dataset.slot = this.activeSlot;
    if (!this.active?.element?.isConnected) return;

    const stageRect = this.stage.getBoundingClientRect();
    const petRect = this.active.element.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height || !petRect.width || !petRect.height) return;

    const centerX = petRect.left - stageRect.left + petRect.width / 2;
    const bubbleWidth = this.bubble.offsetWidth || 0;
    const bubbleHeight = this.bubble.offsetHeight || 0;
    const margin = 12;
    const halfBubble = bubbleWidth / 2;
    const preferredBottom = stageRect.bottom - petRect.top + 12;
    const maxBottom = bubbleHeight > 0 ? Math.max(margin, stageRect.height - bubbleHeight - margin) : preferredBottom;
    const bubbleBottom = Math.min(preferredBottom, maxBottom);
    const anchoredX = bubbleWidth > 0
      ? Math.min(Math.max(centerX, halfBubble + margin), stageRect.width - halfBubble - margin)
      : centerX;
    const bubbleLeft = anchoredX - halfBubble;
    const tailX = bubbleWidth > 0
      ? Math.min(Math.max(centerX - bubbleLeft, 12), bubbleWidth - 12)
      : bubbleWidth / 2;

    this.bubble.style.left = `${anchoredX}px`;
    this.bubble.style.bottom = `${bubbleBottom}px`;
    this.bubble.style.setProperty("--tail-x", `${tailX}px`);
    this.bubble.dataset.clamped = Math.abs(anchoredX - centerX) > 0.5 ? "true" : "false";
  }

  removePet(pet) {
    if (!pet) return;
    this.pets.delete(pet.id);
    pet.destroy();
  }

  cleanupExceptActive() {
    for (const pet of this.pets.values()) {
      if (pet !== this.active) {
        this.removePet(pet);
      }
    }
  }

  collapseToSoloForDrag() {
    this.cleanupExceptActive();
    if (!this.active) return;
    this.active.clearPhases();
    this.active.setRole("active");
  }

  runWithDragDirection(deltaX) {
    if (!this.active || Math.abs(deltaX) < 1) return;

    window.clearTimeout(this.dropSettleTimeout);
    this.active.facing = deltaX < 0 ? "facing-left" : "facing-right";
    this.active.element.classList.remove("facing-left", "facing-right");
    this.active.element.classList.add(this.active.facing);
    this.active.setState(this.active.directionalRunState());
    this.active.addPhase("drag-running");

    window.clearTimeout(this.dragRunTimeout);
  }

  holdWhileDragged() {
    if (!this.active) return;

    window.clearTimeout(this.dropSettleTimeout);
    window.clearTimeout(this.dragRunTimeout);
    this.active.clearPhases();
    this.active.setState("idle");
  }

  stopDragRun() {
    window.clearTimeout(this.dragRunTimeout);
    window.clearTimeout(this.dropSettleTimeout);
    const wasDragging = this.dragging;
    this.dragging = false;
    this.active?.clearPhases();
    this.active?.setState("idle");
    this.active?.addPhase("drop-settle");
    this.dropSettleTimeout = window.setTimeout(() => {
      if (!this.dragging) {
        this.active?.setState("idle");
        this.active?.addPhase("idle-stance");
      }
    }, 360);
    if (wasDragging) {
      this.onDragEnd?.();
    }
  }

  loop() {
    const now = performance.now();
    for (const pet of this.pets.values()) {
      pet.tick(now);
    }
    this.updateBubbleAnchor();
    this.animationFrame = requestAnimationFrame(this.loop);
  }
}

class DuelController {
  constructor({ manager, lane, status, settings, log, bubble, bubbleText, onPromoted }) {
    this.manager = manager;
    this.lane = lane;
    this.status = status;
    this.settings = settings;
    this.log = log;
    this.bubble = bubble;
    this.bubbleText = bubbleText;
    this.bubbleTitle = document.getElementById("pet-message-title");
    this.onPromoted = onPromoted;
    this.abortController = null;
    this.sequence = 0;
    this.shotFired = false;
  }

  async start(reason = "message:created") {
    this.cancel("superseded");

    const sequenceId = ++this.sequence;
    const abortController = new AbortController();
    this.abortController = abortController;
    this.shotFired = false;
    const signal = abortController.signal;

    if (!this.settings.combat) {
      this.log("combat disabled: swapped pet");
      const challenger = this.manager.createChallenger();
      this.manager.promote(challenger);
      this.setStatus("simple swap");
      return;
    }

    if (this.settings.reducedMotion) {
      this.log("reduced motion: quick pet handoff");
      const challenger = this.manager.createChallenger();
      challenger.setState("waving");
      this.manager.promote(challenger);
      this.setStatus("reduced motion");
      return;
    }

    const oldPet = this.manager.active;
    const challenger = this.manager.createChallenger();
    oldPet.element.dataset.shotFired = "false";
    challenger.element.dataset.shotFired = "false";
    challenger.faceTarget(oldPet);
    this.log(`${reason}: challenger spawned`);

    await this.phase("spawning challenger", 560, signal, () => {
      challenger.setState("jumping");
      challenger.addPhase("spawn-in");
      oldPet.setState("waiting");
    });

    await this.phase("turning to target", 360, signal, () => {
      challenger.setState(challenger.directionalRunState());
      challenger.addPhase("turn-target");
      oldPet.setState("waiting");
    });

    await this.phase("drawing weapon", 360, signal, () => {
      challenger.setPlantedPose();
      challenger.addPhase("draw-weapon");
      oldPet.setState("waiting");
    });

    await this.phase("aiming", 260, signal, () => {
      challenger.setPlantedPose();
      challenger.addPhase("aim");
    });

    await this.phase("firing", 300, signal, () => {
      challenger.setPlantedPose();
      challenger.addPhase("fire");
      this.shotFired = true;
      oldPet.element.dataset.shotFired = "true";
    });

    await this.phase("target hit", 520, signal, () => {
      oldPet.setRole("defeated");
      oldPet.setState("failed");
      oldPet.addPhase("hit-react");
      if (challenger.facing === "facing-left") {
        oldPet.element.classList.add("knock-left");
      }
    });

    await this.phase("target defeated", 860, signal, () => {
      oldPet.addPhase("decomposing");
      if (challenger.facing === "facing-left") {
        oldPet.element.classList.add("knock-left");
      }
    });

    if (signal.aborted || sequenceId !== this.sequence) return;

    this.manager.removePet(oldPet);

    await this.phase("kill handoff handled", 520, signal, () => {
      challenger.resumeAnimation();
      challenger.setState("waving");
      challenger.addPhase("kill-confirmed");
    });

    if (signal.aborted || sequenceId !== this.sequence) return;

    this.manager.promote(challenger);
    this.log("challenger promoted to active pet");
    this.onPromoted?.();
    this.setStatus("complete");
    this.abortController = null;
  }

  async transferStart() {
    if (!this.manager.active) return;

    this.log("message:transfer-start");
    this.lane.classList.remove("active");
    void this.lane.offsetWidth;
    this.lane.classList.add("active");

    if (this.settings.reducedMotion) {
      this.setStatus("transfer");
      return;
    }

    this.manager.active.setState("running");
    this.manager.active.addPhase("transfer-run");
    this.setStatus("transfer run");
    await wait(720);
    this.manager.active.clearPhases();
    this.manager.active.setState("idle");
  }

  cancel(reason = "cancelled") {
    if (!this.abortController) return;
    this.abortController.abort();
    this.abortController = null;
    this.manager.cleanupExceptActive();
    this.manager.active?.clearPhases();
    this.setStatus(reason);
  }

  cancelForDrag() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.manager.collapseToSoloForDrag();
    this.setStatus("dragging");
  }

  async phase(label, duration, signal, setup) {
    if (signal.aborted) return;
    setup();
    this.setStatus(label);
    await wait(duration, signal);
  }

  setStatus(label) {
    this.status.textContent = label;
  }

  setExternalStatus(message) {
    const status = formatCodexStatusMessage(message);
    if (!status.preview) return;
    this.status.textContent = status.preview;
    if (this.bubbleText) {
      this.bubbleText.textContent = status.preview;
    }
    if (this.bubble) {
      this.bubble.dataset.fullMessage = status.full;
      this.bubble.dataset.previewMessage = status.preview;
      this.bubble.dataset.expanded = "false";
      this.bubble.dataset.expandable = status.truncated ? "true" : "false";
      this.bubble.setAttribute("aria-expanded", "false");
      this.bubble.tabIndex = status.truncated ? 0 : -1;
    }
  }

  setChatTitle(title) {
    if (!this.bubbleTitle) return;
    const text = String(title || "").replace(/\s+/g, " ").trim() || "Codex chat";
    this.bubbleTitle.textContent = text.length > 48 ? `${text.slice(0, 45)}...` : text;
  }

  collapseBubble() {
    if (!this.bubble || !this.bubbleText) return;
    this.bubble.dataset.expanded = "false";
    this.bubble.setAttribute("aria-expanded", "false");
    if (this.bubble.dataset.previewMessage) {
      this.bubbleText.textContent = this.bubble.dataset.previewMessage;
    }
  }

  resetForSession(title) {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    this.sequence += 1;
    this.shotFired = false;
    this.lane.classList.remove("active");
    this.manager.resetFirstRun();
    this.setChatTitle(title);
    this.status.textContent = "idle";

    if (this.bubble) {
      this.bubble.dataset.fullMessage = OPENING_MESSAGE;
      this.bubble.dataset.previewMessage = OPENING_MESSAGE;
      this.bubble.dataset.expanded = "false";
      this.bubble.dataset.expandable = "false";
      this.bubble.setAttribute("aria-expanded", "false");
      this.bubble.tabIndex = -1;
    }
    if (this.bubbleText) {
      this.bubbleText.textContent = OPENING_MESSAGE;
    }
  }
}

function formatBubbleMessage(label) {
  switch (label) {
    case "spawning challenger":
      return "Message received.";
    case "turning to target":
      return "Spawning handoff.";
    case "drawing weapon":
    case "aiming":
      return "Preparing handoff.";
    case "firing":
      return "Killing old handoff.";
    case "target hit":
      return "Old pet hit.";
    case "target defeated":
      return "Old pet down.";
    case "kill handoff handled":
      return "Kill handled.";
    case "promoting challenger":
      return "New pet taking over.";
    case "complete":
      return "Ready.";
    case "message received":
      return "Message received.";
    case "transfer run":
      return "Carrying reply.";
    case "superseded":
      return "Latest message wins.";
    default:
      return label || "Ready.";
  }
}

function formatCodexStatusMessage(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  if (!text) return { full: "", preview: "", truncated: false };
  const truncated = text.length > 92;
  return {
    full: text,
    preview: truncated ? `${text.slice(0, 89)}...` : text,
    truncated
  };
}

function setupExpandableBubble(bubble, bubbleText) {
  if (!bubble || !bubbleText) return;
  bubble.dataset.expanded = "false";
  bubble.dataset.expandable = "false";
  bubble.setAttribute("aria-expanded", "false");
  bubble.tabIndex = -1;

  const toggle = () => {
    if (bubble.dataset.expandable !== "true") return;

    const expanded = bubble.dataset.expanded === "true";
    bubble.dataset.expanded = expanded ? "false" : "true";
    bubble.setAttribute("aria-expanded", expanded ? "false" : "true");
    bubbleText.textContent = expanded
      ? bubble.dataset.previewMessage || bubbleText.textContent
      : bubble.dataset.fullMessage || bubbleText.textContent;
  };

  bubble.addEventListener("click", toggle);
  bubble.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    toggle();
  });
}

function setupOverlayDragMotion(manager) {
  if (!document.body.classList.contains("overlay-mode")) return;

  let dragging = false;
  let windowDragging = false;
  let lastX = 0;
  let lastY = 0;

  window.addEventListener("pointerdown", (event) => {
    if (event.target.closest?.("#pet-message-bubble")) return;
    dragging = true;
    manager.dragging = true;
    manager.onDragStart?.();
    lastX = event.screenX;
    lastY = event.screenY;
  });

  window.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const deltaX = event.screenX - lastX;
    const deltaY = event.screenY - lastY;
    lastX = event.screenX;
    lastY = event.screenY;
    if (Math.abs(deltaX) > Math.abs(deltaY) * 1.25 && Math.abs(deltaX) > 2) {
      manager.runWithDragDirection(deltaX);
    } else {
      manager.holdWhileDragged();
    }
  });

  const stop = () => {
    dragging = false;
    manager.stopDragRun();
  };
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
  window.addEventListener("blur", stop);

  window.addEventListener("doomguy-overlay-window-moved", (event) => {
    const deltaX = Number(event.detail?.deltaX) || 0;
    const deltaY = Number(event.detail?.deltaY) || 0;
    if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return;

    if (!windowDragging) {
      windowDragging = true;
      manager.dragging = true;
      manager.onDragStart?.();
    }

    if (Math.abs(deltaX) > Math.abs(deltaY) * 1.25 && Math.abs(deltaX) > 1) {
      manager.runWithDragDirection(deltaX);
    } else {
      manager.holdWhileDragged();
    }
  });

  window.addEventListener("doomguy-overlay-window-drag-ended", () => {
    if (!windowDragging) return;
    windowDragging = false;
    manager.stopDragRun();
  });
}

class MessageEventBridge {
  constructor({ duel, stream, log, settings }) {
    this.duel = duel;
    this.stream = stream;
    this.log = log;
    this.settings = settings;
    this.messageCount = 0;
    this.pendingUserMessage = false;
    this.pendingUpdateMessage = "";
    this.lastStatusMessage = "";
    this.usedInitialStatusFallback = false;
    this.hasReceivedStatusMessage = false;
    this.sessionPath = "";
    this.sessionTitle = "";
    this.deferredUserMessage = "";
    this.showOpeningMessage();
  }

  setSessionPath(sessionPath, title = "", options = {}) {
    const nextSessionPath = String(sessionPath || "");
    const nextTitle = String(title || "").replace(/\s+/g, " ").trim();
    const changedSession = Boolean(this.sessionPath && nextSessionPath && this.sessionPath !== nextSessionPath);
    const changedTitle = Boolean(this.sessionTitle && nextTitle && this.sessionTitle !== nextTitle);
    const shouldTrackActiveChat = options.active === true || options.reset === false;
    this.sessionPath = nextSessionPath;
    if (!this.sessionPath) return;

    if (nextTitle) {
      this.sessionTitle = nextTitle;
      this.setChatTitle(nextTitle);
    }

    if (changedSession || changedTitle) {
      if (shouldTrackActiveChat) {
        this.focusActiveSession(nextTitle, options.lastStatusMessage || "");
        return;
      }
      this.resetForNewSession(nextTitle);
      return;
    }

    if (shouldTrackActiveChat) {
      this.focusActiveSession(nextTitle, options.lastStatusMessage || "");
      return;
    }

    if (!this.hasReceivedStatusMessage && !this.pendingUserMessage) {
      this.showOpeningMessage();
    }
  }

  setChatTitle(title) {
    const nextTitle = String(title || "").replace(/\s+/g, " ").trim();
    if (nextTitle) {
      this.sessionTitle = nextTitle;
    }
    this.duel.setChatTitle(nextTitle);
  }

  showOpeningMessage() {
    this.hasReceivedStatusMessage = false;
    this.usedInitialStatusFallback = false;
    this.lastStatusMessage = "";
    this.pendingUpdateMessage = "";
    this.duel.setExternalStatus(OPENING_MESSAGE);
  }

  resetForNewSession(title = "") {
    this.messageCount = 0;
    this.pendingUserMessage = false;
    this.pendingUpdateMessage = "";
    this.lastStatusMessage = "";
    this.usedInitialStatusFallback = false;
    this.hasReceivedStatusMessage = false;
    this.deferredUserMessage = "";
    this.sessionTitle = String(title || this.sessionTitle || "").replace(/\s+/g, " ").trim();
    this.duel.resetForSession(title || this.duel.bubbleTitle?.textContent || "Codex chat");
  }

  focusActiveSession(title = "", lastStatusMessage = "") {
    this.pendingUserMessage = false;
    this.pendingUpdateMessage = "";
    this.deferredUserMessage = "";
    this.sessionTitle = String(title || this.sessionTitle || "").replace(/\s+/g, " ").trim();
    this.duel.collapseBubble();
    this.setChatTitle(this.sessionTitle);

    if (!lastStatusMessage) return;

    this.hasReceivedStatusMessage = true;
    this.usedInitialStatusFallback = false;
    this.lastStatusMessage = lastStatusMessage;
    this.duel.setExternalStatus(lastStatusMessage);
  }

  async send(text) {
    this.messageCount += 1;
    const messageText = text || `Message ${this.messageCount}`;
    this.appendMessage("user", messageText);
    this.pendingUserMessage = true;
    this.duel.collapseBubble();
    if (!this.hasReceivedStatusMessage && this.messageCount <= 1) {
      this.duel.setExternalStatus(OPENING_MESSAGE);
    }
    this.duel.setStatus("message received");

    if (this.duel.manager.dragging) {
      this.deferredUserMessage = messageText;
      this.log("handoff deferred while pet is being dragged");
      return;
    }

    const duelPromise = this.duel.start("message:created");
    if (this.settings.cinematic) {
      await duelPromise;
    }
  }

  async handoffReady(text) {
    if (!text) return;
    this.hasReceivedStatusMessage = true;
    this.lastStatusMessage = text;
    if (this.sessionPath) {
      window.localStorage.setItem(LAST_SESSION_STORAGE_KEY, this.sessionPath);
      window.localStorage.setItem(LAST_STATUS_STORAGE_KEY, text);
    }
    this.pendingUpdateMessage = text;
    if (this.pendingUserMessage && this.duel.abortController) {
      this.log("new Codex update ready for active handoff");
      return;
    }

    if (this.pendingUserMessage && this.duel.manager.dragging) {
      this.log("new Codex update ready; waiting for drag release");
      return;
    }

    this.duel.collapseBubble();
    this.duel.setExternalStatus(text);
    this.showReadyUpdate(text);
  }

  async handoffFromStatus(text) {
    if (!text) return;
    if (this.pendingUserMessage || this.duel.abortController || this.duel.manager.dragging) {
      await this.handoffReady(text);
      return;
    }
    if (text === this.lastStatusMessage && this.hasReceivedStatusMessage) {
      this.duel.setExternalStatus(text);
      return;
    }

    this.hasReceivedStatusMessage = true;
    this.lastStatusMessage = text;
    this.pendingUpdateMessage = text;
    this.pendingUserMessage = true;
    if (this.sessionPath) {
      window.localStorage.setItem(LAST_SESSION_STORAGE_KEY, this.sessionPath);
      window.localStorage.setItem(LAST_STATUS_STORAGE_KEY, text);
    }
    this.duel.collapseBubble();
    this.duel.setStatus("message received");
    const duelPromise = this.duel.start("status:active-chat");
    if (this.settings.cinematic) {
      await duelPromise;
    }
  }

  showReadyUpdate(text) {
    const assistant = this.appendMessage("assistant", text);
    this.log("new Codex update shown on active pet");
    this.pendingUserMessage = false;
    this.pendingUpdateMessage = "";
    assistant.classList.add("handoff-ready");
  }

  completeHandoff() {
    const canUseInitialFallback = !this.usedInitialStatusFallback && this.lastStatusMessage;
    const message = this.pendingUpdateMessage || (canUseInitialFallback ? this.lastStatusMessage : "");
    if (!message) return;
    if (!this.pendingUpdateMessage) {
      this.usedInitialStatusFallback = true;
    }
    this.duel.collapseBubble();
    this.duel.setExternalStatus(message);
    this.showReadyUpdate(message);
  }

  isWaitingForHandoff() {
    return this.pendingUserMessage;
  }

  deferCurrentHandoffForDrag() {
    if (!this.pendingUserMessage || !this.duel.abortController) {
      this.deferredUserMessage = "";
      return;
    }

    this.deferredUserMessage = this.deferredUserMessage || "Codex user message";
    this.duel.cancelForDrag();
  }

  resumeDeferredHandoff() {
    if (!this.deferredUserMessage || !this.pendingUserMessage) return;
    if (this.duel.manager.dragging) return;
    const message = this.deferredUserMessage;
    this.deferredUserMessage = "";
    this.log("resuming handoff after drag");
    this.duel.start(`message:drag-release:${message}`);
  }

  appendMessage(type, text) {
    const node = document.createElement("article");
    node.className = `message ${type}`;
    const role = type.startsWith("user") ? "User" : "Assistant";
    node.innerHTML = `<span class="message-role">${role}</span><p></p>`;
    node.querySelector("p").textContent = text;
    this.stream.append(node);
    this.stream.scrollTop = this.stream.scrollHeight;
    return node;
  }
}

function createLogger(node) {
  return (message) => {
    const item = document.createElement("li");
    item.textContent = `${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} ${message}`;
    node.prepend(item);
    while (node.children.length > 12) {
      node.lastElementChild.remove();
    }
  };
}

function readSettings() {
  return {
    get combat() {
      return document.getElementById("setting-combat").checked;
    },
    get reducedMotion() {
      return document.getElementById("setting-reduced-motion").checked;
    },
    get cinematic() {
      return document.getElementById("setting-cinematic").checked;
    }
  };
}

function connectLiveCodexEvents(bridge, log) {
  if (!("EventSource" in window)) {
    log("live Codex watcher unavailable");
    return;
  }

  let liveEventCount = 0;
  let lastLiveMessageAt = 0;
  const params = new URLSearchParams(window.location.search);
  const eventParams = new URLSearchParams();
  if (params.get("events") === "debug") {
    eventParams.set("debugOnly", "1");
  }
  if (params.get("clientId")) {
    eventParams.set("clientId", params.get("clientId"));
  }
  eventParams.set("clientType", document.body.classList.contains("overlay-mode") ? "overlay" : "page");
  const eventUrl = `/events${eventParams.toString() ? `?${eventParams}` : ""}`;
  const source = new EventSource(eventUrl);

  source.addEventListener("watcher-ready", (event) => {
    try {
      const data = JSON.parse(event.data || "{}");
      bridge.setSessionPath(data.sessionPath || "", data.chatTitle || "", data);
      log(data.sessionPath ? "live Codex watcher connected" : "live Codex watcher waiting for session");
    } catch {
      log("live Codex watcher connected");
    }
  });

  source.addEventListener("codex-user-message", (event) => {
    const now = Date.now();
    if (now - lastLiveMessageAt < 850) return;
    lastLiveMessageAt = now;

    let data = {};
    try {
      data = JSON.parse(event.data || "{}");
    } catch {
      data = {};
    }

    liveEventCount += 1;
    document.body.dataset.liveEvents = String(liveEventCount);
    bridge.setChatTitle(data.chatTitle || "");
    log("live Codex user message detected");
    bridge.send(data.message || "Codex user message");
  });

  source.addEventListener("codex-status-message", (event) => {
    let data = {};
    try {
      data = JSON.parse(event.data || "{}");
    } catch {
      data = {};
    }

    if (data.message) {
      log(`Codex status: ${data.message}`);
      const isRealCodexStatus = data.source !== "debug-trigger";
      const shouldHandoff = isRealCodexStatus || data.kind === "agent-status";
      if (shouldHandoff && bridge.isWaitingForHandoff()) {
        bridge.handoffReady(data.message);
      } else if (isRealCodexStatus && shouldHandoff) {
        bridge.handoffFromStatus(data.message);
      } else if (!isRealCodexStatus) {
        bridge.duel.setExternalStatus(data.message);
        if (shouldHandoff) {
          bridge.handoffReady(data.message);
        }
      } else {
        bridge.duel.setExternalStatus(data.message);
        log("Codex status shown on Doomguy");
      }
    }
  });

  source.addEventListener("error", () => {
    log("live Codex watcher reconnecting");
  });
}

function boot() {
  const params = new URLSearchParams(window.location.search);
  const overlayMode = params.get("mode") === "overlay";
  document.body.classList.toggle("overlay-mode", overlayMode);
  document.title = overlayMode ? "Doomguy Pet Overlay" : "Doom Pet Duel FX Prototype";
  document.body.dataset.overlayReady = overlayMode ? "true" : "false";

  const stage = document.getElementById("pet-stage");
  const bubble = document.getElementById("pet-message-bubble");
  const bubbleText = document.getElementById("pet-message-text");
  setupExpandableBubble(bubble, bubbleText);
  const manager = new PetManager(stage, bubble);
  window.__petManagerForTest = manager;
  setupOverlayDragMotion(manager);
  const log = createLogger(document.getElementById("event-log"));
  const settings = readSettings();
  const duel = new DuelController({
    manager,
    lane: document.getElementById("transfer-lane"),
    status: document.getElementById("duel-status"),
    settings,
    log,
    bubble,
    bubbleText,
    onPromoted: () => bridge.completeHandoff()
  });
  const bridge = new MessageEventBridge({
    duel,
    stream: document.getElementById("message-stream"),
    log,
    settings
  });
  manager.onDragStart = () => bridge.deferCurrentHandoffForDrag();
  manager.onDragEnd = () => bridge.resumeDeferredHandoff();

  const combatToggle = document.getElementById("setting-combat");
  const motionToggle = document.getElementById("setting-reduced-motion");
  motionToggle.addEventListener("change", () => {
    document.body.classList.toggle("reduced-motion", motionToggle.checked);
  });

  combatToggle.addEventListener("change", () => {
    log(`combat transition ${combatToggle.checked ? "enabled" : "disabled"}`);
  });

  document.getElementById("composer").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("message-input");
    bridge.send(input.value.trim());
    input.value = "";
  });

  document.getElementById("trigger-message").addEventListener("click", () => {
    bridge.send("Manual new-message event");
  });

  document.getElementById("trigger-transfer").addEventListener("click", () => {
    duel.transferStart();
  });

  document.getElementById("trigger-burst").addEventListener("click", async () => {
    log("rapid burst started");
    bridge.send("Burst message one");
    await wait(220);
    bridge.send("Burst message two");
    await wait(220);
    bridge.send("Burst message three");
  });

  log("pet runtime booted");

  if (params.get("preview") === "fire") {
    showFirePreview(manager, log);
    return;
  }
  if (params.get("preview") === "turn") {
    showTurnPreview(manager, log);
    return;
  }
  if (params.get("preview") === "decompose") {
    showDecomposePreview(manager, log);
    return;
  }
  if (params.get("preview") === "spawn") {
    showSpawnPreview(manager, log);
    return;
  }
  if (params.get("autotest") === "duel") {
    runDuelAutoTest(bridge);
  }
  if (params.get("autotest") === "burst") {
    runBurstAutoTest(bridge);
  }
  if (!params.has("autotest")) {
    connectLiveCodexEvents(bridge, log);
  }
}

function showFirePreview(manager, log) {
  const oldPet = manager.active;
  oldPet.setX(34);
  oldPet.setState("failed");

  const challenger = manager.createChallenger();
  challenger.faceTarget(oldPet);
  challenger.setPlantedPose();
  challenger.addPhase("fire");

  const result = document.getElementById("qa-result");
  const passed = challenger.element.classList.contains("facing-left");
  result.value = passed ? "PASS" : "FAIL";
  document.body.dataset.autotest = result.value;
  document.getElementById("duel-status").textContent = "firing preview";
  log("fire preview: challenger should shoot left");
}

function showTurnPreview(manager, log) {
  const oldPet = manager.active;
  oldPet.setX(34);
  oldPet.setState("waiting");

  const challenger = manager.createChallenger();
  challenger.faceTarget(oldPet);
  challenger.setState(challenger.directionalRunState());
  challenger.addPhase("turn-target");

  const result = document.getElementById("qa-result");
  const passed = challenger.element.classList.contains("facing-left") && challenger.stateName === "runningLeft";
  result.value = passed ? "PASS" : "FAIL";
  document.body.dataset.autotest = result.value;
  document.getElementById("duel-status").textContent = "turn preview";
  log("turn preview: challenger should look left before firing");
}

function showDecomposePreview(manager, log) {
  const oldPet = manager.active;
  oldPet.setX(42);
  oldPet.setRole("defeated");
  oldPet.setState("failed");
  oldPet.addPhase("decomposing");
  oldPet.element.classList.add("decompose-preview");

  const result = document.getElementById("qa-result");
  result.value = oldPet.element.classList.contains("decomposing") ? "PASS" : "FAIL";
  document.body.dataset.autotest = result.value;
  document.getElementById("duel-status").textContent = "decompose preview";
  log("decompose preview: old pet should break into armor fragments");
}

function showSpawnPreview(manager, log) {
  manager.removePet(manager.active);
  const challenger = manager.createChallenger();
  manager.active = challenger;
  challenger.setX(58);
  challenger.setState("jumping");
  challenger.addPhase("spawn-in");

  const result = document.getElementById("qa-result");
  result.value = challenger.element.classList.contains("spawn-in") ? "PASS" : "FAIL";
  document.body.dataset.autotest = result.value;
  document.getElementById("duel-status").textContent = "spawn preview";
  document.getElementById("active-pet-label").textContent = `active: ${challenger.id}`;
  log("spawn preview: challenger should flash in with ring");
}

async function runDuelAutoTest(bridge) {
  const result = document.getElementById("qa-result");
  try {
    await bridge.send("Autotest message");
    await wait(4400);
    const petCount = document.querySelectorAll(".pet").length;
    const activeLabel = document.getElementById("active-pet-label").textContent;
    const status = document.getElementById("duel-status").textContent;
    const passed = petCount === 1 && !activeLabel.includes("alpha") && status !== "superseded";
    result.value = passed ? "PASS" : `FAIL petCount=${petCount} active=${activeLabel} status=${status}`;
    document.body.dataset.autotest = result.value;
  } catch (error) {
    result.value = `FAIL ${error.message}`;
    document.body.dataset.autotest = result.value;
  }
}

async function runBurstAutoTest(bridge) {
  const result = document.getElementById("qa-result");
  try {
    bridge.send("Autotest burst one");
    await wait(220);
    bridge.send("Autotest burst two");
    await wait(220);
    bridge.send("Autotest burst three");
    await wait(5400);
    const petCount = document.querySelectorAll(".pet").length;
    const activeLabel = document.getElementById("active-pet-label").textContent;
    const passed = petCount === 1 && !activeLabel.includes("alpha");
    result.value = passed ? "PASS" : `FAIL petCount=${petCount} active=${activeLabel}`;
    document.body.dataset.autotest = result.value;
  } catch (error) {
    result.value = `FAIL ${error.message}`;
    document.body.dataset.autotest = result.value;
  }
}

boot();
