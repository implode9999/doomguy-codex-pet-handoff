const { expect, test } = require("@playwright/test");

test.use({
  channel: "chrome",
  viewport: { width: 620, height: 390 }
});

test("overlay mode hides demo UI and keeps only the pet stage", async ({ page }) => {
  await page.goto("http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=overlay-test&mode=overlay&events=debug&clientId=overlay-structure", {
    waitUntil: "domcontentloaded"
  });

  await expect(page.locator("body")).toHaveClass(/overlay-mode/);
  await expect(page.locator(".chat-panel")).toBeHidden();
  await expect(page.locator(".control-panel")).toBeHidden();
  await expect(page.locator(".stage-header")).toBeHidden();
  await expect(page.locator(".stage-panel")).toBeVisible();
  await expect(page.locator(".pet-stage")).toBeVisible();
  await expect(page.locator(".pet")).toHaveCount(1);
  await expect(page.locator("#pet-message-bubble")).toBeVisible();
  await expect(page.locator("#pet-message-title")).not.toHaveText("");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "left");
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  expect(await page.evaluate(() => document.querySelector(".pet").getBoundingClientRect().width)).toBeLessThan(120);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet-stage")).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await page.waitForFunction(() => {
    const bubble = document.querySelector("#pet-message-bubble").getBoundingClientRect();
    const pet = document.querySelector(".pet").getBoundingClientRect();
    const bubbleCenter = bubble.left + bubble.width / 2;
    const petCenter = pet.left + pet.width / 2;
    return Math.abs(bubbleCenter - petCenter) < 2 && bubble.bottom <= pet.top + 2;
  });
});

test("pet bubble shows current chat title from watcher events", async ({ page }) => {
  const clientId = "chat-title";
  const chatTitle = "Show Handoff";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=chat-title&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(({ id, chatTitle }) => {
    return fetch(`/debug/session?sessionPath=${encodeURIComponent(`overlay-title-${Date.now()}.jsonl`)}&chatTitle=${encodeURIComponent(chatTitle)}&clientId=${id}`);
  }, { id: clientId, chatTitle });
  await page.evaluate((id) => fetch(`/debug/status?message=Running%20command.&clientId=${id}`), clientId);

  await expect(page.locator("#pet-message-title")).toHaveText(chatTitle);
  await expect(page.locator("#pet-message-text")).toHaveText("Running command.");
});

test("overlay mode shows challenger, firing, decompose, then one survivor", async ({ page }) => {
  const clientId = "overlay-duel";
  const readyUpdate = "Good news: the overlay duel update is ready, so Doomguy can start the handoff only after the new message exists.";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=overlay-duel&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.evaluate((id) => fetch(`/debug/trigger?message=Overlay%20duel&clientId=${id}`), clientId);

  await page.waitForFunction(() => document.querySelectorAll(".pet.challenger.spawn-in").length === 1);
  await page.evaluate(async ({ id, readyUpdate }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(readyUpdate)}&clientId=${id}`);
  }, { id: clientId, readyUpdate });
  expect(await page.evaluate(() => {
    const spark = document.querySelector(".pet.challenger.spawn-in .spawn-spark");
    if (!spark) return "";
    const style = getComputedStyle(spark);
    return `${style.display}:${style.visibility}:${style.opacity}`;
  })).toBe("none:hidden:0");
  await page.waitForFunction(() => document.querySelectorAll(".pet.challenger.fire").length === 1);
  await page.waitForFunction(() => {
    const defeated = document.querySelector(".pet.defeated.hit-react");
    return defeated != null && getComputedStyle(defeated).animationName === "hit-react-left";
  });
  await page.waitForFunction(() => {
    const spark = document.querySelector(".pet.defeated.hit-react .spawn-spark");
    const defeated = document.querySelector(".pet.defeated.hit-react");
    return defeated?.dataset.shotFired === "true" && spark != null && getComputedStyle(spark).animationName === "dizzy-star";
  });
  await expect(page.locator("#pet-message-text")).toHaveText("Eat This!");
  await page.waitForFunction(() => document.querySelectorAll(".pet.defeated.decomposing").length === 1);
  await page.waitForFunction(() => {
    const defeated = document.querySelector(".pet.defeated.decomposing");
    return defeated != null && getComputedStyle(defeated).animationName === "decompose-body-left";
  });
  await page.waitForFunction(() => document.querySelectorAll(".pet.challenger.kill-confirmed").length === 1);
  await expect(page.locator("#pet-message-text")).toHaveText(`${readyUpdate.slice(0, 89)}...`);
  await page.waitForFunction(() => {
    const activeLabel = document.querySelector("#active-pet-label")?.textContent || "";
    return document.querySelectorAll(".pet").length === 1 && activeLabel.includes("(right)");
  }, null, { timeout: 7000 });

  const activeLabel = await page.locator("#active-pet-label").textContent();
  expect(activeLabel).toContain("(right)");
  await expect(page.locator("#pet-message-bubble")).toHaveAttribute("data-slot", "right");
  await expect(page.locator("#pet-message-text")).toHaveText(`${readyUpdate.slice(0, 89)}...`);
  await page.waitForFunction(() => {
    const bubble = document.querySelector("#pet-message-bubble").getBoundingClientRect();
    const pet = document.querySelector(".pet.active").getBoundingClientRect();
    const bubbleCenter = bubble.left + bubble.width / 2;
    const petCenter = pet.left + pet.width / 2;
    return Math.abs(bubbleCenter - petCenter) < 2 && bubble.bottom <= pet.top + 2;
  });
});

test("dizzy stars wait for gunfire on both handoff directions", async ({ page }) => {
  const clientId = "stars-after-shot-both-sides";
  const updates = [
    "Good news: the first shot-gated handoff update is ready, so the first Doomguy duel can complete cleanly.",
    "Good news: the second shot-gated handoff update is ready, so the opposite-side Doomguy duel can complete cleanly."
  ];
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=stars-after-shot-both-sides&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  for (let index = 0; index < updates.length; index += 1) {
    await page.evaluate(({ id, index }) => fetch(`/debug/trigger?message=Shot%20gate%20${index}&clientId=${id}`), { id: clientId, index });
    await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
    expect(await page.evaluate(() => {
      const spark = document.querySelector(".pet.challenger.spawn-in .spawn-spark");
      const style = spark ? getComputedStyle(spark) : null;
      return style ? `${style.display}:${style.visibility}:${style.opacity}` : "";
    })).toBe("none:hidden:0");

    await page.evaluate(async ({ id, update }) => {
      await fetch(`/debug/agent-status?message=${encodeURIComponent(update)}&clientId=${id}`);
    }, { id: clientId, update: updates[index] });

    await page.waitForFunction(() => document.querySelector(".pet.challenger.draw-weapon") != null);
    expect(await page.evaluate(() => {
      const active = window.__petManagerForTest?.active;
      const defeated = document.querySelector(".pet.defeated, .pet.hit-react");
      return {
        activeState: active?.stateName,
        defeatedExists: Boolean(defeated),
        shotFired: active?.element?.dataset?.shotFired || ""
      };
    })).toEqual({
      activeState: "waiting",
      defeatedExists: false,
      shotFired: "false"
    });

    await page.waitForFunction(() => {
      const defeated = document.querySelector(".pet.defeated.hit-react");
      const spark = defeated?.querySelector(".spawn-spark");
      if (!defeated || !spark) return false;
      const style = getComputedStyle(spark);
      return defeated.dataset.shotFired === "true" && style.animationName === "dizzy-star" && style.visibility === "visible";
    });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.defeated.hit-react")).animationName)).toBe(
      index === 0 ? "hit-react-left" : "hit-react"
    );
    await page.waitForFunction(() => document.querySelector(".pet.defeated.decomposing") != null);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.defeated.decomposing")).animationName)).toBe(
      index === 0 ? "decompose-body-left" : "decompose-body"
    );
    await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1 && document.querySelector(".pet.active") != null, null, { timeout: 7000 });
  }
});

test("status bubble follows active pet while it is moving", async ({ page }) => {
  const clientId = "overlay-follow-transfer";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=overlay-follow-transfer&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.evaluate(() => document.querySelector("#trigger-transfer").click());
  await page.waitForFunction(() => document.querySelector(".pet.active.transfer-run") != null);
  await page.waitForFunction(() => {
    const bubble = document.querySelector("#pet-message-bubble").getBoundingClientRect();
    const pet = document.querySelector(".pet.active").getBoundingClientRect();
    const bubbleCenter = bubble.left + bubble.width / 2;
    const petCenter = pet.left + pet.width / 2;
    return Math.abs(bubbleCenter - petCenter) < 3 && bubble.bottom <= pet.top + 2;
  });
});

test("active pet runs in pointer drag direction", async ({ page }) => {
  const clientId = "drag-direction";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=drag-direction&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.mouse.move(260, 300);
  await page.mouse.down();
  await page.mouse.move(310, 300, { steps: 4 });
  await page.waitForFunction(() => document.querySelector(".pet.active")?.classList.contains("drag-running"));
  expect(await page.evaluate(() => {
    const pet = window.__petManagerForTest?.active;
    return pet?.stateName;
  })).toBe("runningRight");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("none");
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);
  await page.waitForFunction(() => window.__petManagerForTest?.active?.frame > 0);
  const rightFrame = await page.evaluate(() => window.__petManagerForTest?.active?.frame);
  expect(rightFrame).toBeGreaterThan(0);
  await page.waitForTimeout(360);
  await expect(page.locator(".pet.active")).toHaveClass(/drag-running/);
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);

  await page.mouse.move(220, 300, { steps: 4 });
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "runningLeft");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("none");
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);
  await page.waitForFunction((previousFrame) => {
    const pet = window.__petManagerForTest?.active;
    return pet?.stateName === "runningLeft" && pet.frame !== previousFrame;
  }, rightFrame);
  await page.mouse.up();
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "idle");
  await expect(page.locator(".pet.active")).toHaveClass(/drop-settle/);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("doomguy-drop-settle");
  await page.waitForTimeout(500);
  await expect(page.locator(".pet")).toHaveCount(1);
  await expect(page.locator(".pet.challenger")).toHaveCount(0);
  await expect(page.locator(".pet.active")).toHaveClass(/idle-stance/, { timeout: 1000 });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("doomguy-idle-stance");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active .pet-sprite")).animationName)).toBe("doomguy-idle-shadow");
});

test("active pet walks while the Electron overlay window is dragged", async ({ page }) => {
  const clientId = "electron-window-drag";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=electron-window-drag&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("doomguy-overlay-window-moved", {
      detail: { deltaX: 18, deltaY: 2 }
    }));
  });
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "runningRight");
  await page.waitForFunction(() => window.__petManagerForTest?.active?.frame > 0);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("none");
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);
  await page.waitForTimeout(360);
  await expect(page.locator(".pet.active")).toHaveClass(/drag-running/);
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("doomguy-overlay-window-moved", {
      detail: { deltaX: -22, deltaY: 0 }
    }));
  });
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "runningLeft");
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("none");
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("doomguy-overlay-window-drag-ended"));
  });
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "idle");
  await expect(page.locator(".pet.active")).toHaveClass(/drop-settle/);
  await page.waitForTimeout(500);
  await expect(page.locator(".pet")).toHaveCount(1);
  await expect(page.locator(".pet.challenger")).toHaveCount(0);
  await expect(page.locator(".pet.active")).toHaveClass(/idle-stance/, { timeout: 1000 });
});

test("active pet does not walk sideways on vertical Electron drag", async ({ page }) => {
  const clientId = "electron-vertical-drag";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=electron-vertical-drag&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("doomguy-overlay-window-moved", {
      detail: { deltaX: 2, deltaY: 24 }
    }));
  });
  await page.waitForTimeout(260);

  expect(await page.evaluate(() => window.__petManagerForTest?.active?.stateName)).toBe("idle");
  await expect(page.locator(".pet.active")).not.toHaveClass(/drag-running/);
  await expect(page.locator(".pet.active")).not.toHaveClass(/drop-settle/);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".pet.active")).animationName)).toBe("none");

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("doomguy-overlay-window-drag-ended"));
  });
  await page.waitForFunction(() => window.__petManagerForTest?.active?.stateName === "idle");
});

test("dragging during handoff collapses to solo movement until release", async ({ page }) => {
  const clientId = "drag-collapses-handoff";
  const update = "Good news: this handoff should wait until the dragged solo Doomguy has been released.";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=drag-collapses-handoff&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate((id) => fetch(`/debug/trigger?message=Drag%20during%20handoff&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelectorAll(".pet").length > 1);

  await page.mouse.move(260, 300);
  await page.mouse.down();
  await page.mouse.move(318, 300, { steps: 4 });
  await page.waitForFunction(() => {
    return document.querySelectorAll(".pet").length === 1 &&
      window.__petManagerForTest?.active?.stateName === "runningRight";
  });

  await page.evaluate(async ({ id, update }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(update)}&clientId=${id}`);
  }, { id: clientId, update });
  await page.waitForTimeout(500);
  await expect(page.locator(".pet")).toHaveCount(1);

  await page.mouse.up();
  await page.waitForFunction(() => document.querySelectorAll(".pet").length > 1, null, { timeout: 3000 });
});
