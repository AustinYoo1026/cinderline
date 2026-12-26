import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "tests/e2e", timeout: 60_000, workers: 1, use: { channel: "chrome", baseURL: "http://localhost:5183", viewport: { width: 1440, height: 810 }, launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } },
  webServer: [{ command: "CINDERLINE_TEST_BUY_SECONDS=8 PORT=2597 npx tsx server/src/index.ts", port: 2597 }, { command: "npx vite client --port 5183 --strictPort", port: 5183 }] });
