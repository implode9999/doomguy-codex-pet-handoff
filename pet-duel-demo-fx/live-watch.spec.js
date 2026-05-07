const { expect, test } = require("@playwright/test");

test.use({
  channel: "chrome",
  viewport: { width: 1440, height: 1000 }
});

test("live Codex user message starts duel and swaps text when update is ready", async ({ page }) => {
  const clientId = "live-watch";
  const readyUpdate = "Good news: the new Codex response is ready, so the Doomguy handoff can start now without transferring an old placeholder message.";
  const preview = `${readyUpdate.slice(0, 89)}...`;
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=live-watch&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.evaluate((id) => fetch(`/debug/trigger?message=Live%20Codex%20watcher%20test&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.body.dataset.liveEvents === "1");
  await page.waitForFunction(() => document.querySelectorAll(".pet.challenger.spawn-in").length === 1);

  await page.evaluate(async ({ id, readyUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(readyUpdate)}&clientId=${id}`);
  }, { id: clientId, readyUpdate });
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.waitForTimeout(5400);

  const petCount = await page.locator(".pet").count();
  const activeLabel = await page.locator("#active-pet-label").textContent();

  expect(petCount).toBe(1);
  expect(activeLabel).not.toContain("alpha");
  await expect(page.locator("#pet-message-text")).toHaveText(preview);
});

test("successive live messages hand off between survivor slots", async ({ page }) => {
  const clientId = "slot-handoff";
  const firstUpdate = "Good news: the first replacement Codex update is ready, so the pet can hand off to the new active Doomguy cleanly.";
  const secondUpdate = "Good news: the second replacement Codex update is ready, so the active Doomguy can hand off again cleanly.";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=slot-handoff&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.evaluate((id) => fetch(`/debug/trigger?message=First%20slot%20handoff&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.body.dataset.liveEvents === "1");
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });
  await page.waitForTimeout(5400);
  const firstLabel = await page.locator("#active-pet-label").textContent();

  await page.evaluate((id) => fetch(`/debug/trigger?message=Second%20slot%20handoff&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.body.dataset.liveEvents === "2");
  await page.evaluate(async ({ id, secondUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(secondUpdate)}&clientId=${id}`);
  }, { id: clientId, secondUpdate });
  await page.waitForTimeout(5400);
  const secondLabel = await page.locator("#active-pet-label").textContent();

  expect(await page.locator(".pet").count()).toBe(1);
  expect(firstLabel).toContain("(right)");
  expect(secondLabel).toContain("(left)");
});

test("switching Codex chats resets Doomguy to first run state", async ({ page }) => {
  const clientId = "session-reset";
  const firstUpdate = "Good news: this update promotes a new Doomguy before the simulated chat switch resets the pet.";
  const firstPreview = `${firstUpdate.slice(0, 89)}...`;
  const nextTitle = "Another Project Chat";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=session-reset&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate((id) => fetch(`/debug/trigger?message=Before%20session%20reset&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });

  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      document.querySelector("#active-pet-label")?.textContent.includes("(right)");
  }, null, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText(firstPreview);

  await page.evaluate(async ({ id, nextTitle }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(`debug-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent(nextTitle)}&clientId=${id}`);
  }, { id: clientId, nextTitle });

  await expect(page.locator(".pet")).toHaveCount(1);
  await expect(page.locator("#active-pet-label")).toHaveText("active: alpha");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "left");
  await expect(page.locator("#pet-message-title")).toHaveText(nextTitle);
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  expect(await page.evaluate(() => window.__petManagerForTest?.activeSlot)).toBe("left");
});

test("selecting an active Codex chat updates title and tracks latest message without reset", async ({ page }) => {
  const clientId = "active-chat-focus";
  const firstUpdate = "Good news: this update promotes Doomguy before selecting a thinking chat.";
  const activeTitle = "Active Thinking Chat";
  const activeStatus = "Working through the selected active chat now.";
  const nextStatus = "Still tracking the selected active chat after the focus switch.";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=active-chat-focus&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate((id) => fetch(`/debug/trigger?message=Before%20active%20focus&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });

  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      document.querySelector("#active-pet-label")?.textContent.includes("(right)");
  }, null, { timeout: 7000 });
  const promotedLabel = await page.locator("#active-pet-label").textContent();

  await page.evaluate(async ({ id, activeTitle, activeStatus }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(`active-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent(activeTitle)}&active=1&lastStatus=${encodeURIComponent(activeStatus)}&clientId=${id}`);
  }, { id: clientId, activeTitle, activeStatus });

  await expect(page.locator("#pet-message-title")).toHaveText(activeTitle);
  await expect(page.locator("#pet-message-text")).toHaveText(activeStatus);
  await expect(page.locator("#active-pet-label")).toHaveText(promotedLabel || "");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "right");

  await page.evaluate(async ({ id, nextStatus }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(nextStatus)}&clientId=${id}`);
  }, { id: clientId, nextStatus });
  await expect(page.locator("#pet-message-text")).toHaveText(nextStatus);
  await expect(page.locator("#pet-message-title")).toHaveText(activeTitle);

  await page.evaluate(async (id) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(`inactive-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent("Inactive Chat")}&clientId=${id}`);
  }, clientId);
  await expect(page.locator("#pet-message-title")).toHaveText("Inactive Chat");
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await expect(page.locator("#active-pet-label")).toHaveText("active: alpha");
});

test("desktop turn start arms handoff for the selected chat", async ({ page }) => {
  const clientId = "desktop-turn-start-arms-handoff";
  const threadId = "019dfb99-8af5-7ec0-b44f-c89b8ad24e20";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=desktop-turn-start-arms-handoff&mode=overlay&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, threadId }) => {
    await fetch(`/debug/turn-start?threadId=${encodeURIComponent(threadId)}&clientId=${id}`);
  }, { id: clientId, threadId });

  await page.waitForFunction(() => document.body.dataset.liveEvents === "1");
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await expect(page.locator("#pet-message-title")).toHaveText("Fix pet state on chat switch");
});

test("real selected-chat status starts handoff if the user event was missed", async ({ page }) => {
  const clientId = "real-status-starts-handoff";
  const title = "Selected Active Chat";
  const status = "Good news: this selected active chat status should spawn the handoff even if the user event was missed.";
  const preview = `${status.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=real-status-starts-handoff&mode=overlay&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, title }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(`active-status-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent(title)}&active=1&clientId=${id}`);
  }, { id: clientId, title });
  await expect(page.locator("#pet-message-title")).toHaveText(title);

  await page.evaluate(async ({ id, status }) => {
    await fetch(`/debug/agent-status?real=1&message=${encodeURIComponent(status)}&clientId=${id}`);
  }, { id: clientId, status });

  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1 && !document.querySelector("#active-pet-label")?.textContent.includes("alpha"), null, { timeout: 7000 });
  await expect(page.locator("#pet-message-title")).toHaveText(title);
  await expect(page.locator("#pet-message-text")).toHaveText(preview);
});

test("same session path with a new chat title resets Doomguy", async ({ page }) => {
  const clientId = "same-path-title-reset";
  const firstTitle = "First Pet Chat";
  const nextTitle = "Second Pet Chat";
  const sessionPath = "debug-same-session-path.jsonl";
  const firstUpdate = "Good news: this update moves Doomguy before the title-only chat switch resets him.";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=same-path-title-reset&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, sessionPath, firstTitle }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(sessionPath)}&chatTitle=${encodeURIComponent(firstTitle)}&clientId=${id}`);
  }, { id: clientId, sessionPath, firstTitle });
  await expect(page.locator("#pet-message-title")).toHaveText(firstTitle);

  await page.evaluate((id) => fetch(`/debug/trigger?message=Before%20title%20reset&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });
  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      document.querySelector("#active-pet-label")?.textContent.includes("(right)");
  }, null, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText(firstUpdate);

  await page.evaluate(async ({ id, sessionPath, nextTitle }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(sessionPath)}&chatTitle=${encodeURIComponent(nextTitle)}&clientId=${id}`);
  }, { id: clientId, sessionPath, nextTitle });

  await expect(page.locator("#active-pet-label")).toHaveText("active: alpha");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "left");
  await expect(page.locator("#pet-message-title")).toHaveText(nextTitle);
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
});

test("desktop chat click resets Doomguy using clicked thread title", async ({ page }) => {
  const clientId = "desktop-thread-click-reset";
  const firstUpdate = "Good news: this update moves Doomguy away from first-run before the desktop thread click signal resets him.";
  const threadId = "019de82e-690e-7ba0-afd5-f94bb34661cc";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=desktop-thread-click-reset&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate((id) => fetch(`/debug/trigger?message=Before%20desktop%20click&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });
  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      document.querySelector("#active-pet-label")?.textContent.includes("(right)");
  }, null, { timeout: 7000 });

  await page.evaluate(async ({ threadId, id }) => {
    await fetch(`/debug/thread-click?threadId=${encodeURIComponent(threadId)}&clientId=${id}`);
  }, { threadId, id: clientId });

  await expect(page.locator(".pet")).toHaveCount(1);
  await expect(page.locator("#active-pet-label")).toHaveText("active: alpha");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "left");
  await expect(page.locator("#pet-message-title")).toHaveText("Wake pet");
  await page.waitForTimeout(1100);
  await expect(page.locator("#pet-message-title")).toHaveText("Wake pet");
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
});

test("desktop chat click uses the current indexed thread title", async ({ page }) => {
  const clientId = "current-indexed-title";
  const threadId = "019dfb99-8af5-7ec0-b44f-c89b8ad24e20";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=current-indexed-title&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, threadId }) => {
    await fetch(`/debug/thread-click?threadId=${encodeURIComponent(threadId)}&inactive=1&clientId=${id}`);
  }, { id: clientId, threadId });

  await expect(page.locator("#pet-message-title")).toHaveText("Fix pet state on chat switch");
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
});

test("background turn activity does not steal selected chat title", async ({ page }) => {
  const clientId = "background-activity-no-title-steal";
  const selectedThreadId = "019dfb99-8af5-7ec0-b44f-c89b8ad24e20";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=background-activity-no-title-steal&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, selectedThreadId }) => {
    await fetch(`/debug/thread-click?threadId=${encodeURIComponent(selectedThreadId)}&inactive=1&clientId=${id}`);
  }, { id: clientId, selectedThreadId });
  await expect(page.locator("#pet-message-title")).toHaveText("Fix pet state on chat switch");

  await page.evaluate(async (id) => {
    await fetch(`/debug/status?message=${encodeURIComponent("Background status should not rename the selected chat.")}&chatTitle=${encodeURIComponent("Wake pet")}&clientId=${id}`);
  }, clientId);

  await expect(page.locator("#pet-message-title")).toHaveText("Fix pet state on chat switch");
});

test("workspace switches reset Doomguy to the selected project title", async ({ page }) => {
  const clientId = "workspace-project-title";
  const chatTitle = "Fix pet startup message";
  const projectTitle = "Project Alpha";
  const selectedThreadId = "019dfb99-8af5-7ec0-b44f-c89b8ad24e20";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=workspace-project-title&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, chatTitle }) => {
    await fetch(`/debug/session?sessionPath=${encodeURIComponent(`debug-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent(chatTitle)}&clientId=${id}`);
  }, { id: clientId, chatTitle });
  await expect(page.locator("#pet-message-title")).toHaveText(chatTitle);

  await page.evaluate(async ({ id, projectTitle }) => {
    await fetch(`/debug/workspace-switch?root=${encodeURIComponent(`C:\\Users\\jasoc\\Documents\\New project ${Date.now()}`)}&title=${encodeURIComponent(projectTitle)}&clientId=${id}`);
  }, { id: clientId, projectTitle });

  await expect(page.locator("#pet-message-title")).toHaveText(projectTitle);
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await expect(page.locator("#active-pet-label")).toHaveText("active: alpha");

  await page.evaluate(async ({ id, selectedThreadId }) => {
    await fetch(`/debug/thread-click?threadId=${encodeURIComponent(selectedThreadId)}&inactive=1&clientId=${id}`);
  }, { id: clientId, selectedThreadId });
  await expect(page.locator("#pet-message-title")).toHaveText("Fix pet state on chat switch");
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
});

test("opening message only appears before first real status", async ({ page }) => {
  const clientId = "opening-message-once";
  const firstUpdate = "Good news: the first Codex status is ready, so the opener should be replaced after takeover and remain visible during the next handoff.";
  const secondUpdate = "Good news: the second Codex status is ready, so the old status should remain during handoff instead of Eat This before the final takeover.";
  const firstPreview = `${firstUpdate.slice(0, 89)}...`;
  const secondPreview = `${secondUpdate.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=opening-message-once&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.evaluate((id) => fetch(`/debug/trigger?message=First%20message&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });
  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1 && !document.querySelector("#active-pet-label")?.textContent.includes("alpha"), null, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText(firstPreview);

  await page.evaluate((id) => fetch(`/debug/trigger?message=Second%20message&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await expect(page.locator("#pet-message-text")).toHaveText(firstPreview);
  await page.evaluate(async ({ id, secondUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(secondUpdate)}&clientId=${id}`);
  }, { id: clientId, secondUpdate });
  await page.waitForFunction((previousPreview) => {
    return document.querySelectorAll(".pet").length === 1 && document.querySelector("#pet-message-text")?.textContent !== previousPreview;
  }, firstPreview, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText(secondPreview);
});

test("late first status replaces opening message after handoff", async ({ page }) => {
  const clientId = "late-first-status";
  const firstUpdate = "Good news: this first Codex status arrived after the duel animation, but it should still replace Eat This in the pet bubble.";
  const firstPreview = `${firstUpdate.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=late-first-status&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.evaluate((id) => fetch(`/debug/trigger?message=Late%20first%20status&clientId=${id}`), clientId);
  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      !document.querySelector("#active-pet-label")?.textContent.includes("alpha");
  }, null, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");

  await page.evaluate(async ({ id, firstUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(firstUpdate)}&clientId=${id}`);
  }, { id: clientId, firstUpdate });

  await expect(page.locator("#pet-message-text")).toHaveText(firstPreview);
  await expect(page.locator(".message.assistant").last()).toContainText(firstUpdate);
});

test("handoff uses latest status message when new pet takes over", async ({ page }) => {
  const clientId = "latest-status-wins";
  const olderUpdate = "Good news: this older Codex update should be replaced before the new Doomguy takes over.";
  const latestUpdate = "Good news: this latest Codex update should appear in the new Doomguy message window after takeover.";
  const latestPreview = `${latestUpdate.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=latest-status-wins&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.evaluate((id) => fetch(`/debug/trigger?message=Latest%20wins&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);

  await page.evaluate(async ({ id, olderUpdate, latestUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(olderUpdate)}&clientId=${id}`);
    await fetch(`/debug/agent-status?message=${encodeURIComponent(latestUpdate)}&clientId=${id}`);
  }, { id: clientId, olderUpdate, latestUpdate });

  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1 && !document.querySelector("#active-pet-label")?.textContent.includes("alpha"), null, { timeout: 7000 });
  await expect(page.locator("#pet-message-text")).toHaveText(latestPreview);
  await expect(page.locator(".message.assistant").last()).toContainText(latestUpdate);
});

test("live Codex status messages update the pet bubble", async ({ page }) => {
  const clientId = "status-bubble";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=status-bubble&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await expect(page.locator("#pet-message-bubble")).toBeVisible();
  await page.evaluate((id) => fetch(`/debug/status?message=Running%20command.&clientId=${id}`), clientId);
  await expect(page.locator("#pet-message-text")).toHaveText("Running command.");

  await page.evaluate((id) => fetch(`/debug/status?message=Patch%20applied.&clientId=${id}`), clientId);
  await expect(page.locator("#pet-message-text")).toHaveText("Patch applied.");
});

test("agent status bubble mirrors every Codex pet message", async ({ page }) => {
  const clientId = "mirror-all-status";
  const mainUpdate = "Good news: five of six passed, including the new kill and moving-follow checks. The remaining failure is just the initial assertion reading before the first animation-frame anchor update.";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=mirror-all-status&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");

  const smallResult = await page.evaluate(async (id) => {
    const response = await fetch(`/debug/agent-status?message=${encodeURIComponent("Rerunning the tests now.")}&clientId=${id}`);
    return response.json();
  }, clientId);
  expect(smallResult.broadcast).toBe(true);
  await expect(page.locator("#pet-message-text")).toHaveText("Rerunning the tests now.");

  const mainResult = await page.evaluate(async ({ id, mainUpdate }) => {
    const response = await fetch(`/debug/agent-status?message=${encodeURIComponent(mainUpdate)}&clientId=${id}`);
    return response.json();
  }, { id: clientId, mainUpdate });
  expect(mainResult.broadcast).toBe(true);
  await expect(page.locator("#pet-message-text")).toHaveText(`${mainUpdate.slice(0, 89)}...`);
});

test("truncated status bubble toggles full message on click", async ({ page }) => {
  const clientId = "expand-status";
  const fullMessage = "Good news: the focused suite is green after the restart, and the live Doomguy overlay is now using the updated status-message filter with the bubble still attached to the active pet.";
  const preview = `${fullMessage.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=expand-status&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, fullMessage }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(fullMessage)}&clientId=${id}`);
  }, { id: clientId, fullMessage });

  const bubble = page.locator("#pet-message-bubble");
  await expect(bubble).toHaveAttribute("data-expandable", "true");
  await expect(bubble).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#pet-message-text")).toHaveText(preview);

  await bubble.click();
  await expect(bubble).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#pet-message-text")).toHaveText(fullMessage);
  expect(await bubble.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight && rect.width <= 322 && rect.height >= 62;
  })).toBe(true);

  await bubble.click();
  await expect(bubble).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#pet-message-text")).toHaveText(preview);
});

test("handoff collapses expanded bubble to preview", async ({ page }) => {
  const clientId = "handoff-collapse";
  const fullMessage = "Good news: this expanded Codex update is intentionally long enough to show the big bubble before the next Doomguy handoff collapses it back to the smaller preview.";
  const preview = `${fullMessage.slice(0, 89)}...`;

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=handoff-collapse&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(async ({ id, fullMessage }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(fullMessage)}&clientId=${id}`);
  }, { id: clientId, fullMessage });

  const bubble = page.locator("#pet-message-bubble");
  await expect(page.locator("#pet-message-text")).toHaveText(preview);
  await bubble.click();
  await expect(bubble).toHaveAttribute("aria-expanded", "true");

  await page.evaluate((id) => fetch(`/debug/trigger?message=Collapse%20handoff&clientId=${id}`), clientId);
  await expect(bubble).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#pet-message-text")).toHaveText(preview);
});
