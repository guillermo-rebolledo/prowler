import { defineConfig } from "@playwright/test";

if (!process.env.TEST_DATABASE_URL) {
  throw new Error("Set TEST_DATABASE_URL to a fresh PostgreSQL database.");
}

const appUrl = "http://127.0.0.1:3146";
const sourcesUrl = "http://127.0.0.1:3147";

export default defineConfig({
  testDir: "./tests",
  use: { baseURL: appUrl },
  webServer: [
    {
      command: "node tests/sources-fixture.mjs",
      url: sourcesUrl,
    },
    {
      command: "npm run db:migrate && npm run dev -- --hostname 127.0.0.1 --port 3146",
      url: appUrl,
      timeout: 90_000,
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        GREENHOUSE_BOARD_TOKEN: "fixture",
        GREENHOUSE_COMPANY_WEBSITE: "https://example.com",
        GREENHOUSE_API_ORIGIN: sourcesUrl,
        LEVER_BOARDS: '{"first":"Lever Startup","second":"Second Startup"}',
        LEVER_API_ORIGIN: sourcesUrl,
        ASHBY_BOARDS: '{"third":"Ashby Startup"}',
        ASHBY_API_ORIGIN: sourcesUrl,
        GITHUB_API_ORIGIN: sourcesUrl,
        HACKER_NEWS_API_ORIGIN: sourcesUrl,
        OPENAI_API_ORIGIN: sourcesUrl,
        OPENAI_API_KEY: "fixture-key",
        WORKFLOW_LOCAL_BASE_URL: appUrl,
        VERCEL_CLI_VERSION: "59.26.0",
        VERCEL_QUEUE_BASE_URL: `${sourcesUrl}/api/v3`,
        VERCEL_QUEUE_TOKEN: "fixture-queue-token",
      },
    },
  ],
});
