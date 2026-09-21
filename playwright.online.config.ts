import { defineConfig } from "@playwright/test";
import base from "./playwright.app.config";
export default defineConfig({
  ...base,
  testDir: "./tests/online",
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://tyov-test.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-public-placeholder",
    },
  },
});
