import { expect, test, type Page } from "@playwright/test";
/** Alone in a private lobby with a full kit; every ability is used through the real keys. */
const errors: string[] = [];
async function play(page: Page, id: string) {
  page.on("pageerror", (e) => errors.push(`${id}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error") errors.push(`${id}: ${m.text()}`); });
  await page.goto("/?server=ws://localhost:2597"); await page.getByRole("button", { name: "Open a private lobby" }).click(); await page.locator(`[data-agent=${id}]`).click(); await page.getByRole("button", { name: "Start match" }).click(); await page.getByRole("button", { name: "Play (B)" }).click();
  await page.waitForFunction(() => (window as any).cinderline.ui.match.phase === "live", null, { timeout: 20_000 });
}
const key = async (p: Page, k: string, wait = 500) => { await p.keyboard.press(`Key${k}`, { delay: 40 }); await p.waitForTimeout(wait); }, fire = async (p: Page, wait = 300, button: "left" | "right" = "left") => { await p.mouse.down({ button }); await p.waitForTimeout(60); await p.mouse.up({ button }); await p.waitForTimeout(wait); };
const running = (p: Page) => p.evaluate(() => (window as any).cinderline.running), body = (p: Page) => p.evaluate(() => (window as any).cinderline.body), charges = (p: Page) => p.evaluate(() => (window as any).cinderline.ui.match.you.charges), turn = (p: Page, x: number, y: number) => p.evaluate(([x, y]) => (window as any).cinderline.turn(x, y), [x, y]);
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
const pic = (info: any, p: Page) => (n: string) => p.screenshot({ path: info.outputPath(`${n}.png`) });

test("cairn", async ({ page }, info) => {
  const shot = pic(info, page); await play(page, "cairn"); await key(page, "Q"); await shot("q-hand"); await fire(page, 150); await shot("q-flight"); await page.waitForTimeout(1700); await key(page, "E", 600); await fire(page, 200); await shot("e"); await page.waitForTimeout(1500);
  await key(page, "X", 900); await fire(page, 350); await shot("x-flight"); await key(page, "X", 400); await shot("x-field"); await page.waitForTimeout(3600); const at = await body(page); await key(page, "C", 250); await shot("c"); await page.waitForTimeout(900); const to = await body(page); expect(Math.hypot(to.x - at.x, to.z - at.z)).toBeGreaterThan(2);
});
test("dynamo", async ({ page }, info) => {
  const shot = pic(info, page); await play(page, "dynamo"); await key(page, "C", 1500); await shot("c"); await turn(page, 0, 0.25); await key(page, "Q", 550); await shot("q"); await turn(page, 0, -0.25); await key(page, "X", 750); await page.mouse.down(); await page.waitForTimeout(400); await shot("x"); await page.mouse.up();
  await key(page, "E", 100); await page.keyboard.down("KeyW"); await page.waitForTimeout(300); await shot("e"); const meter = (await running(page)).meter; expect(meter).toBeLessThan(100); await fire(page, 150, "right"); await shot("e-slide"); await page.keyboard.up("KeyW"); expect((await charges(page)).E).toBe(0);
});
test("kestrel", async ({ page }, info) => {
  const shot = pic(info, page); await play(page, "kestrel"); const y = (await body(page)).y; await key(page, "Q", 250); await shot("q"); expect((await body(page)).y).toBeGreaterThan(y + 2); await page.waitForTimeout(1500); await key(page, "E", 200); await shot("e-ready"); const at = await body(page); await key(page, "E", 500); const to = await body(page); expect(Math.hypot(to.x - at.x, to.z - at.z)).toBeGreaterThan(3);
  await key(page, "X", 700); await shot("x"); expect((await running(page)).active[0].count).toBe(5); await fire(page, 400); expect((await running(page)).active[0].count).toBe(4); await shot("x-thrown"); await key(page, "X", 100); await page.waitForTimeout(1200); await turn(page, 0.5, 0); await key(page, "C", 1400); await shot("c");
});
test("wick", async ({ page }, info) => {
  const shot = pic(info, page); await play(page, "wick"); await turn(page, 0, 0.6); await key(page, "X", 1200); await shot("x"); await turn(page, 0, -0.5); await key(page, "Q", 600); await shot("q"); await page.waitForTimeout(700); await shot("q-withered"); await key(page, "E"); await expect(page.locator(".place")).toBeVisible(); await shot("e-plan");
  const map = (await page.locator(".place svg").boundingBox())!, me = await body(page); await page.mouse.click(map.x + map.width * (me.x + 2) / 114, map.y + map.height * (106 + me.z - 8) / 111); await page.waitForTimeout(700); await shot("e-coming"); expect((await charges(page)).E).toBe(1);
});
test("hollow", async ({ page }, info) => {
  const shot = pic(info, page); await play(page, "hollow"); await key(page, "E", 300); await shot("e-aim"); await fire(page, 1500); await shot("e-jar"); expect((await charges(page)).E).toBe(1); await key(page, "Q", 750); await shot("q"); await turn(page, 0, 0.25); const at = await body(page); await key(page, "C", 300); await shot("c-aim"); await fire(page, 1700); await shot("c-after"); const to = await body(page); expect(Math.hypot(to.x - at.x, to.z - at.z)).toBeGreaterThan(1);
  await key(page, "X"); await shot("x-plan"); const map = (await page.locator(".place svg").boundingBox())!; await page.mouse.click(map.x + map.width * 64.5 / 114, map.y + map.height * (106 - 54) / 111); await page.waitForTimeout(1600); await shot("x-channel"); await page.waitForTimeout(3200); await shot("x-after"); expect(Math.abs((await body(page)).z + 54)).toBeLessThan(2);
});
