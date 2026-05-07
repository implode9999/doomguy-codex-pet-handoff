# Full Change Summary

## Project Result

This project turns a static custom Codex pet idea into a working Windows desktop overlay with a two-Doomguy message handoff animation. The final version is a sidecar Electron/browser overlay backed by a local Node event server. It follows Codex chat selection, watches selected-chat message activity, and animates a second pet spawning, firing, defeating the old pet, and becoming the active pet.

## User-Facing Behavior

- The pet bubble title follows the selected Codex chat.
- Switching chats or projects resets the pet to the startup state and message `Eat This!`.
- Switching to a chat that is currently thinking keeps that chat title, picks up the latest status message, and continues tracking that selected chat on the fly.
- New selected-chat messages trigger the handoff animation.
- Status messages display in the bubble without stealing the title from the selected chat.
- The overlay can be dragged around.
- Dragging does not trigger a fake handoff.
- The pet does not bounce while the mouse button is held during drag.
- The drop-settle animation only plays after mouse release.
- Codex Settings > Appearance > Pet wake/sleep is respected by the watcher.
- The native black Codex pet/tray is moved offscreen so the custom overlay is the visible pet.

## Main Implementation Pieces

### Event Server

`pet-duel-demo-fx/server.mjs` serves the demo and exposes server-sent events for the overlay.

It watches:

- `~/.codex/sessions/**/*.jsonl` for Codex user and agent messages.
- Codex desktop logs under the Windows app package folder for chat selection and live turn events.
- `~/.codex/.codex-global-state.json` for active workspace/project changes.

Important fixes:

- Selected chat now wins over latest session timestamp.
- Project/workspace selection can reset the pet title.
- Active/thinking chats can be selected without resetting the pet.
- Desktop `thread/read` and `thread/resume` events update selected-chat title.
- Desktop `turn/start` and `turn/steer` events arm the handoff animation for live new messages.
- Codex desktop logs are discovered recursively, including UTC-date log folders.
- Log watching starts from EOF so old desktop events do not replay and corrupt the selected title.
- Debug/test events are routed only to matching test clients so they cannot leak into the real overlay.

### Pet State Machine

`pet-duel-demo-fx/pet-duel.js` owns the pet animation runtime.

It handles:

- Active and challenger pet instances.
- Sprite-sheet animation states.
- Spawn, aim, fire, hit, decompose, and promote phases.
- Bubble title and message text.
- Handoff completion using the latest status message.
- Active-chat focus without reset.
- Late status updates after a handoff.
- Drag pause/resume behavior.
- No fake handoff on plain drag.

Important fixes:

- Real selected-chat status can start a handoff if the user-message event was missed.
- Handoff uses the latest status message at takeover.
- Expanded bubbles collapse before handoff.
- Dragging during a real handoff defers the animation until release.
- Plain dragging does not spawn a challenger.

### Overlay

`pet-duel-demo-fx/electron-overlay.cjs` opens a transparent always-on-top Electron window.

Important fixes:

- Keeps a global overlay window reference so Electron does not garbage-collect/disappear.
- Sends drag-ended events from actual Electron move events.
- Preserves overlay position.

### Windows Codex Watcher

`pet-duel-demo-fx/watch-codex-pet-substitution.ps1` keeps the overlay in sync with Codex pet settings.

Important fixes:

- Launches the overlay when `custom:doomguy` is selected and pet is awake.
- Stops the overlay when the pet is asleep or Doomguy is not selected.
- Suppresses the native Codex avatar overlay bounds, including tray and mascot.
- Restores native overlay bounds when needed.
- Uses the top-level Codex pet open flag so Settings > Appearance > Pet keeps working.

## Media

- `media/firing-handoff.png`: current firing handoff screenshot.
- `media/handoff-demo.mp4`: short demo video.
- `media/handoff-demo.webm`: Playwright-recorded demo video.

## Verification

Focused Playwright suite:

```text
npx playwright test pet-duel-demo-fx/live-watch.spec.js pet-duel-demo-fx/overlay.spec.js --reporter=list
27 passed
```

Additional live-path check:

- Injected a fresh real-style Codex desktop `turn/start` log line.
- The live watcher detected it.
- The overlay kept the selected title `Fix pet state on chat switch`.
- A challenger pet spawned.

## Known Constraints

- This is a local sidecar overlay, not an official Codex extension API.
- It depends on current Codex desktop logs and local session JSONL structure.
- If Codex changes those internal log/event formats, the watcher may need updates.
- The Doomguy-like sprite is custom/stylized and should avoid shipping copyrighted ripped assets.

