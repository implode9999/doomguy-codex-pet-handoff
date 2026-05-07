# PRD: Selected-Chat Pet Handoff Overlay

## 1. Overview

Build a desktop pet overlay that reacts to the currently selected chat in a coding assistant app. When a new message starts in the selected chat, a second pet appears, performs a short handoff animation, and becomes the new active pet. The overlay should feel alive without blocking the user's work.

This PRD is written so other builders can adapt the idea to different pets, sprites, assistants, or local desktop apps.

## 2. Problem

Assistant chat apps can feel abstract and invisible while work is happening in the background. A pet overlay can make activity feel more present, but it must stay synchronized with the user's selected chat. If the title, message, or animation drifts to another background chat, the experience becomes confusing.

## 3. Goals

- Show a desktop pet tied to the currently selected chat.
- Keep the pet bubble title synchronized with the selected chat title.
- Reset the pet when the user selects a different inactive chat or project.
- Continue tracking when the user selects an active/thinking chat.
- Trigger a handoff animation on every new selected-chat message.
- Display the latest selected-chat status message after handoff.
- Avoid reacting to background chats.
- Avoid duplicate or fake handoffs.
- Let the user move the overlay without breaking the animation state.
- Respect app-level wake/sleep settings.

## 4. Non-Goals

- Do not build a full chat client.
- Do not parse private message content for behavior beyond displaying a short status preview.
- Do not block user input while animation plays.
- Do not rely on gore, realistic violence, or copyrighted ripped game assets.
- Do not require cloud services for the local overlay.

## 5. Users

Primary user:

- A desktop coding assistant user who wants a fun visible indicator of chat activity.

Secondary users:

- Tinkerers building custom assistant pets.
- Designers prototyping ambient UI.
- Developers studying local overlay and event-watcher patterns.

## 6. Core User Stories

- As a user, when I click a chat, the pet title should immediately match that chat.
- As a user, when I click a project, the pet title should match the selected project or reset state.
- As a user, when I send a message in the selected chat, I want a visible handoff animation.
- As a user, when a background chat is active, I do not want it to steal the visible pet title.
- As a user, when I select an already thinking chat, I want the pet to pick up that chat's latest status.
- As a user, when I drag the pet, I do not want a handoff to fire by accident.
- As a user, when I wake or sleep the app pet setting, I expect the custom overlay to follow.

## 7. Functional Requirements

### 7.1 Selected Chat Tracking

- Detect selected chat changes from the host app.
- Resolve a stable chat ID when available.
- Resolve a human-readable chat title.
- Broadcast a `watcher-ready` or equivalent event to the overlay.
- If the selected chat is inactive, reset the pet to first-run state.
- If the selected chat is active, keep the current pet and update the title/status.

### 7.2 Project Tracking

- Detect active workspace/project root changes.
- Derive a project display title.
- Reset the pet to first-run state for a new project.
- Do not let background session updates overwrite project selection unless the selected project receives new activity.

### 7.3 Message Lifecycle Tracking

- Detect new selected-chat user messages.
- Detect live turn starts from the host app if available.
- Detect assistant/status updates.
- Treat live turn-start events as handoff triggers.
- If a status update arrives without a prior user-message event, still start the handoff for the selected active chat.
- Ignore background chat events unless the user selects that chat.

### 7.4 Handoff Animation

Minimum phases:

1. Existing pet waits.
2. Challenger pet spawns.
3. Challenger turns toward existing pet.
4. Challenger draws/aims.
5. Challenger fires.
6. Existing pet reacts.
7. Existing pet exits or decomposes in a cartoon-safe way.
8. Challenger becomes active pet.
9. Latest status message appears in the bubble.

Animation should be interruptible if a newer selected-chat message arrives.

### 7.5 Drag Behavior

- User can drag the overlay.
- Dragging shows movement state.
- No bounce or settle animation while mouse is held.
- Drop-settle only happens after release.
- Plain drag does not start a handoff.
- If a real handoff is active during drag, defer or resume safely after release.

### 7.6 Settings Integration

- Respect host app pet wake/sleep state where available.
- Start overlay when pet is awake and selected custom pet is enabled.
- Stop overlay when pet is asleep.
- If replacing a native pet, hide/suppress the native pet without breaking settings state.

## 8. Non-Functional Requirements

- Low CPU usage when idle.
- No visible flicker on chat selection.
- Stable overlay window position.
- No message overlap or unreadable bubble text.
- Tests for selected-chat routing and animation lifecycle.
- Local-only by default.
- Clear docs for setup and limitations.

## 9. Event Model

Recommended event types:

- `watcher-ready`: selected chat/project context is available.
- `codex-user-message` or `user-message`: selected chat received a new user message.
- `codex-status-message` or `status-message`: selected chat received a displayable assistant/status message.
- `watcher-ping`: optional keepalive.

Each event should include:

- `id`
- `sessionPath` or `threadId`
- `chatTitle`
- `message` where relevant
- `source`
- optional `clientId` for test/debug isolation

## 10. State Model

Recommended overlay state:

- `sessionPath`
- `sessionTitle`
- `pendingUserMessage`
- `pendingUpdateMessage`
- `lastStatusMessage`
- `hasReceivedStatusMessage`
- `activePet`
- `challengerPet`
- `dragging`
- `deferredUserMessage`

## 11. Testing Requirements

Automated tests should cover:

- User message starts handoff.
- Handoff promotes challenger and leaves one survivor.
- Successive messages alternate active slots.
- Active chat focus updates title/status without reset.
- Inactive chat focus resets to startup state.
- Same session path with new title resets.
- Project switch resets title and state.
- Background status does not steal selected title.
- Desktop turn-start event arms handoff.
- Real status starts handoff when user event was missed.
- Dragging does not create fake handoff.
- Dragging during handoff defers/resumes correctly.
- Wake/sleep watcher logic starts/stops overlay.

## 12. Acceptance Criteria

- New selected-chat messages always trigger the handoff animation.
- Pet title always matches the selected chat or selected project.
- Background chats never steal the visible pet.
- Active/thinking selected chats continue displaying the latest status.
- Wake/sleep setting works.
- No duplicate native pet/tray remains visible.
- Tests pass consistently.

## 13. Risks

- Host app internal logs may change.
- Session file structure may change.
- Desktop overlay permissions may vary by OS.
- Always-on-top windows may conflict with other apps.
- Debug/test traffic can leak into live overlays if not routed carefully.

## 14. Future Ideas

- Official plugin API for pet lifecycle events.
- User-selectable pet skins.
- Sound effects with mute toggle.
- Reduced-motion mode.
- Multi-monitor placement presets.
- Per-project pet moods.
- Better native integration without log scraping.

