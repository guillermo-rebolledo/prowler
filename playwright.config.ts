import { defineConfig } from "@playwright/test";

if (!process.env.TEST_DATABASE_URL) {
  throw new Error("Set TEST_DATABASE_URL to a fresh PostgreSQL database.");
}

const appUrl = "http://127.0.0.1:3146";
const greenhouseUrl = "http://127.0.0.1:3147";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: appUrl },
  webServer: [
    {
      command: "node tests/greenhouse-fixture.mjs",
      url: greenhouseUrl,
    },
    {
      command: "npm run db:migrate && npm run dev -- --hostname 127.0.0.1 --port 3146",
      url: appUrl,
      timeout: 90_000,
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        GREENHOUSE_BOARD_TOKEN: "fixture",
        GREENHOUSE_COMPANY_WEBSITE: "https://example.com",
        GREENHOUSE_API_ORIGIN: greenhouseUrl,
        WORKFLOW_LOCAL_BASE_URL: appUrl,
      },
    },
  ],
});
