const { test } = require("@playwright/test");

test.use({
  channel: "chrome",
  viewport: { width: 620, height: 390 },
  video: "on"
});

test("record Doomguy drag states and message handoff", async ({ page }) => {
  const clientId = "record-states";
  const statusMessage = "Patch applied. Doomguy has the new message handoff now.";

  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=record-states&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => document.querySelectorAll(".pet").length === 1);
  await page.waitForTimeout(900);

  await page.mouse.move(260, 300);
  await page.mouse.down();
  await page.mouse.move(330, 300, { steps: 10 });
  await page.waitForTimeout(900);
  await page.mouse.move(210, 300, { steps: 12 });
  await page.waitForTimeout(900);
  await page.mouse.move(212, 230, { steps: 10 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(1100);

  await page.evaluate((id) => fetch(`/debug/trigger?message=Record%20full%20handoff&clientId=${id}`), clientId);
  await page.waitForFunction(() => document.querySelector(".pet.challenger.spawn-in") != null);
  await page.waitForTimeout(900);

  await page.evaluate(async ({ id, statusMessage }) => {
    await fetch(`/debug/agent-status?message=${encodeURIComponent(statusMessage)}&clientId=${id}&chatTitle=${encodeURIComponent("Fix pet startup message")}`);
  }, { id: clientId, statusMessage });

  await page.waitForFunction((text) => {
    return document.querySelectorAll(".pet").length === 1 &&
      document.querySelector("#pet-message-text")?.textContent === text;
  }, statusMessage, { timeout: 7000 });
  await page.waitForTimeout(1200);
});
