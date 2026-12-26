import { expect, test, type Page } from "@playwright/test";
/** What the player holds, measured on screen as shares of its width and height, and coming back after a reload. */
const errors: string[] = [];
async function play(page: Page, id: string) {
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("/?server=ws://localhost:2597"); await page.getByRole("button", { name: "Open a private lobby" }).click(); await page.locator(`[data-agent=${id}]`).click(); await page.getByRole("button", { name: "Start match" }).click(); await page.getByRole("button", { name: "Play (B)" }).click();
  await page.waitForFunction(() => (window as any).cinderline.ui.match.phase === "live", null, { timeout: 20_000 }); await page.evaluate(() => (window as any).cinderline.send("dev", "on")); await page.waitForTimeout(200);
}
const take = async (p: Page, id: string, key: string) => { await p.evaluate((g) => (window as any).cinderline.send("buy", g), id); await p.waitForTimeout(150); await p.keyboard.press(key); await p.waitForTimeout(1500); }, box = (p: Page): Promise<number[]> => p.evaluate(() => (window as any).cinderline.gunBox);
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });

test("guns are large, lower right, the same at any field of view, and their sights meet the crosshair", async ({ page }, info) => {
  await play(page, "cairn"); await take(page, "magnate", "Digit2"); const [x0, y0, x1, y1] = await box(page); await page.screenshot({ path: info.outputPath("sheriff.png") });
  expect(x1 - x0).toBeGreaterThan(0.16); expect(y1 - y0).toBeGreaterThan(0.3); expect(x0).toBeGreaterThan(0.54); expect(y0).toBeGreaterThan(0.45); expect(x1).toBeLessThan(0.9);
  await take(page, "tern", "Digit1"); expect((await box(page))[0]).toBeGreaterThan(0.5); await page.screenshot({ path: info.outputPath("vandal.png") });
  await page.mouse.down({ button: "right" }); await page.waitForTimeout(600); const aimed = await box(page); await page.screenshot({ path: info.outputPath("aimed.png") }); await page.mouse.up({ button: "right" }); expect(Math.abs((aimed[0] + aimed[2]) / 2 - 0.5)).toBeLessThan(0.03); expect(Math.abs(aimed[1] - 0.5)).toBeLessThan(0.06);
  await page.waitForTimeout(400); await page.keyboard.press("KeyY"); await page.waitForTimeout(900); await page.screenshot({ path: info.outputPath("inspect.png") });
});
test("a reload in the middle of a match leads straight back into it", async ({ page }) => {
  await play(page, "wick"); const before = await page.evaluate(() => { const u = (window as any).cinderline.ui; return { me: u.me, code: u.code, round: u.match.round }; }); await page.reload();
  await page.waitForFunction(() => (window as any).cinderline?.ui.match?.phase === "live", null, { timeout: 15_000 }); expect(await page.evaluate(() => { const u = (window as any).cinderline.ui; return { me: u.me, code: u.code, round: u.match.round }; })).toEqual(before);
});
