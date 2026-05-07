# Doomguy Codex Pet Handoff

![Firing handoff](media/firing-handoff.png)

A Doomguy-style desktop pet overlay for Codex that tracks the currently selected chat, resets on chat/project switches, and plays a two-pet firing handoff whenever a new selected-chat message starts.

> I do not know how to program, and I find Codex to be a world shaking game changer. This took a few tries, and some crappy recursive looping bugs kept creeping in, but in the end here is a decent version. What a time to be alive.

## Demo

- Screenshot: [media/firing-handoff.png](media/firing-handoff.png)
- MP4: [media/handoff-demo.mp4](media/handoff-demo.mp4)
- WebM: [media/handoff-demo.webm](media/handoff-demo.webm)

## What It Does

- Shows a Doomguy-style pet as a desktop overlay.
- Mirrors the currently selected Codex chat title in the pet message bubble.
- Resets to `Eat This!` when the user switches to a different inactive chat or project.
- If the selected chat is actively thinking, keeps the title and continues tracking that chat's latest message.
- On a new selected-chat message, spawns a second Doomguy, plays the handoff/firing animation, removes the old pet, and promotes the new one.
- Hides the native black Codex pet/tray by moving the native overlay bounds offscreen while keeping Codex's pet setting enabled.
- Supports wake/sleep behavior through Codex Settings > Appearance > Pet.
- Lets the visible overlay follow user dragging without triggering fake handoffs.

## Run Locally

Install dependencies:

```powershell
npm install
```

Start the event server:

```powershell
npm run start
```

Open the overlay page:

```text
http://127.0.0.1:4175/pet-duel-demo-fx/index.html?mode=overlay
```

To run it as the Codex desktop overlay on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\pet-duel-demo-fx\activate-doomguy-pet.ps1
powershell -ExecutionPolicy Bypass -File .\pet-duel-demo-fx\watch-codex-pet-substitution.ps1
```

## Test

```powershell
npm test
```

Current focused suite:

```text
27 passed
```

## Key Files

- [pet-duel-demo-fx/pet-duel.js](pet-duel-demo-fx/pet-duel.js): pet state machine, animation phases, message bridge, drag behavior.
- [pet-duel-demo-fx/server.mjs](pet-duel-demo-fx/server.mjs): Codex session watcher, desktop log watcher, selected-chat routing, server-sent events.
- [pet-duel-demo-fx/electron-overlay.cjs](pet-duel-demo-fx/electron-overlay.cjs): transparent Electron overlay window.
- [pet-duel-demo-fx/watch-codex-pet-substitution.ps1](pet-duel-demo-fx/watch-codex-pet-substitution.ps1): keeps the custom overlay awake when Codex's pet setting is awake.
- [pet-duel-demo-fx/live-watch.spec.js](pet-duel-demo-fx/live-watch.spec.js): selected-chat, handoff, status, and project-switch tests.
- [pet-duel-demo-fx/overlay.spec.js](pet-duel-demo-fx/overlay.spec.js): animation, drag, and overlay behavior tests.
- [SUMMARY.md](SUMMARY.md): full change summary.
- [PRD.md](PRD.md): reusable product requirements document for others building similar pet overlays.

## Notes

This is a sidecar overlay, not an official Codex feature. It watches local Codex session JSONL files and Codex desktop logs to infer the currently selected chat and message lifecycle. That means the integration is practical and fun, but still depends on local desktop behavior that may change.

