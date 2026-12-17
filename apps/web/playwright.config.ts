
import {
  defineConfig,
  devices,
} from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",

  fullyParallel: true,

  forbidOnly: !!process.env.CI,

  retries: process.env.CI ? 2 : 0,

  workers: process.env.CI ? 1 : 2,

  timeout: 60000,

  expect: {
    timeout: 15000,
  },

  reporter: "list",

  use: {
    baseURL: "http://localhost:3100",

    trace: "retain-on-failure",

    screenshot: "only-on-failure",

    video: "retain-on-failure",

    navigationTimeout: 45000,

    actionTimeout: 15000,
  },

  projects: [
    {
      name: "chromium",

      use: {
        ...devices["Desktop Chrome"],
      },
    },
  ],

  webServer: {
    command: "npm run dev",

    url: "http://localhost:3100",

    reuseExistingServer: !process.env.CI,

    timeout: 120000,
  },
});
