import { expect, test } from "@playwright/test";
import { inHand, KITS, ON_PLAN } from "../../shared/src/agents.js";
/** Every agent of crew.ts uses all four abilities with the real keys. What they do to people is tested without a browser; here nothing may fail to draw. */
for (const k of KITS.slice(5)) test(k.id, async ({ page }, info) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("/?server=ws://localhost:2597"); await page.getByRole("button", { name: "Open a private lobby" }).click(); await page.locator(`[data-agent=${k.id}]`).click(); await page.getByRole("button", { name: "Start match" }).click(); await page.getByRole("button", { name: "Play (B)" }).click();
  // Dev mode only to skip the buy phase; charges are then spent as in any match.
  await page.evaluate(() => { for (const d of ["on", "skipBuy", "off"]) (window as any).cinderline.send("dev", d); });
  await page.waitForFunction(() => (window as any).cinderline.ui.match.phase === "live", null, { timeout: 20_000 });
  const you = () => page.evaluate(() => { const { ui } = (window as any).cinderline; return { ...ui.match.you.charges, X: ui.match.players[0].ult }; }), turn = (p: number) => page.evaluate((y) => (window as any).cinderline.turn(0, y), p);
  for (const slot of ["C", "Q", "E", "X"] as const) {
    const a = k.abilities[slot], low = ["trap", "turret", "barrier", "ward"].includes(a.kind) ? 0.45 : 0; if (a.kind === "ember" || a.tune.needMark || a.kind === "revive" || k.id === "ditto" && slot === "E") continue; // needs a kill, a fallen mate, or is free while the double walks
    if (low) await turn(low); const had = (await you())[slot]; await page.keyboard.press(`Key${slot}`, { delay: 40 });
    if (ON_PLAN.has(a.kind)) { await expect(page.locator(".place")).toBeVisible(); const map = (await page.locator(".place svg").boundingBox())!, me = await page.evaluate(() => (window as any).cinderline.body); await page.mouse.click(map.x + map.width * (me.x - 12) / 114, map.y + map.height * (106 + me.z) / 111); }
    if (inHand(a)) { await expect.poll(() => page.evaluate(() => (window as any).cinderline.running?.ready?.slot)).toBe(slot); await page.screenshot({ path: info.outputPath(`${slot}-0.png`) }); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); }
    await page.waitForTimeout(a.cast * 1000 + 450); if (a.kind === "sidearm" || a.tune.count > 1 && a.kind === "lance") { await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(80); }
    await page.screenshot({ path: info.outputPath(`${slot}-1.png`) }); expect((await you())[slot], a.name).toBeLessThan(had);
    await page.waitForTimeout(500); if (a.kind === "sidearm" || a.kind === "guide" || a.kind === "lance" && a.tune.count > 1) { await page.keyboard.press(`Key${slot}`); await page.waitForTimeout(300); }
    if (inHand(a) && await page.evaluate(() => (window as any).cinderline.running?.ready)) throw new Error(`${a.name} is still in hand`); if (a.kind === "veil" || a.kind === "lance") await page.waitForTimeout(a.duration * 1000); if (low) await turn(-low);
  }
  expect(errors).toEqual([]);
});
