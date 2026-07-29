import { defineConfig, devices } from "@playwright/test";

const PORT = 5183;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  webServer: {
    command: `vite --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env["CI"],
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: [
    {
      // devices["iPhone 13"] defaults to WebKit (Safari's actual engine),
      // but WebKit's Touch objects can only be created via the legacy
      // document.createTouch()/createTouchList() APIs — the `new Touch(...)`
      // constructor helpers/dispatchTouchTap and dispatchTouchDrag rely on
      // throw "Illegal constructor" there. Force Chromium (as the original
      // script's chromium.launch() did) and keep only the device's
      // viewport/UA/touch profile.
      name: "Mobile Chrome (iPhone 13 profile)",
      use: { ...devices["iPhone 13"], browserName: "chromium" },
    },
  ],
});
