import { expect, test } from "@playwright/test";
test("dev mode and the shop", async ({ page }, info) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); const m = () => page.evaluate(() => (window as any).cinderline.ui.match), shot = (n: string) => page.screenshot({ path: info.outputPath(`${n}.png`) });
  await page.goto("/?server=ws://localhost:2597"); await page.getByRole("button", { name: "Open a private lobby" }).click(); await page.locator("[data-agent=kestrel]").click(); await page.waitForTimeout(1500); await page.getByRole("button", { name: "Start match" }).click();
  await page.locator("[data-buy=sextant]").hover(); await page.waitForTimeout(300); await shot("shop-poor"); await page.locator("[data-buy=tern]").click({ force: true }); expect((await m()).you.primary).toBe(null);
  await page.getByRole("button", { name: "Play (B)" }).click(); await page.keyboard.press("KeyP"); await page.getByRole("button", { name: "Off" }).click(); await page.waitForTimeout(200); await shot("panel"); await page.getByRole("button", { name: "Skip buy phase" }).click(); await expect.poll(async () => (await m()).phase).toBe("live");
  await page.getByRole("button", { name: "Back to game (P)" }).click(); await page.keyboard.press("KeyB"); await page.locator("[data-buy=tern]").click(); await expect.poll(async () => (await m()).you.primary).toBe("tern"); await shot("shop-rich"); await page.keyboard.press("KeyB");
  await page.keyboard.press("KeyP"); const side = (await m()).attackers; await page.getByRole("button", { name: "Switch sides" }).click(); await expect.poll(async () => (await m()).attackers).toBe(1 - side); await expect(page.locator(".shop")).toBeVisible();
  await page.getByRole("button", { name: "Play (B)" }).click(); await page.keyboard.press("KeyP"); await page.getByRole("button", { name: "End round: win" }).click(); await expect.poll(async () => Math.max(...(await m()).score)).toBe(1); expect(errors).toEqual([]);
});
