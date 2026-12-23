import { defineConfig, devices } from "@playwright/test";

const PORT = 8790;

/**
 * End-to-end tests run against the production build in DEMO mode, so they are
 * deterministic and need no API key. They use the locally installed Google
 * Chrome (set PW_CHANNEL="" to use Playwright's bundled Chromium instead).
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL ?? "chrome",
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL ?? "chrome" } },
  ],
  webServer: {
    command: `npm run build && SIM_MODE=demo PORT=${PORT} node server/dist/index.js`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
