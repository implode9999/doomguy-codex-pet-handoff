const { test } = require("@playwright/test");

test.use({
  channel: "chrome",
  viewport: { width: 620, height: 390 },
  video: "on"
});

test("record doom pet overlay duel", async ({ page }) => {
  const clientId = "record-overlay";
  await page.goto(`http://127.0.0.1:4175/pet-duel-demo-fx/index.html?v=record&mode=overlay&events=debug&clientId=${clientId}`, {
    waitUntil: "domcontentloaded"
  });

  await page.evaluate((id) => fetch(`/debug/trigger?message=Record%20overlay%20duel%20one&clientId=${id}`), clientId);
  await page.waitForTimeout(5200);
  await page.evaluate((id) => fetch(`/debug/trigger?message=Record%20overlay%20duel%20two&clientId=${id}`), clientId);
  await page.waitForTimeout(7200);
});
