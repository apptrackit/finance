// Run from launch-film after npm ci here and at the repo root, with Chrome installed.
// All browser requests are fulfilled from local fixtures or the disposable build.
// No browser profiles, .env files, API workers, or local D1 databases are used.
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { cp, mkdtemp, rm, symlink, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { asOf, responseFor } from "./fixtures.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dest = join(root, "launch-film/public/screens");
const deps = resolve(
  process.env.FINANCE_APP_DEPS || join(root, "node_modules"),
);
const tmp = await mkdtemp(join(tmpdir(), "finance-shoot-"));
const client = join(tmp, "client");
const origin = "http://localhost:5173";
const errors = [];
let browser;

async function build() {
  for (const component of [
    "package.json",
    "shared",
    "client/src",
    "client/public",
    "client/index.html",
    "client/vite.config.ts",
    "client/package.json",
    "client/postcss.config.js",
    "client/tsconfig.json",
    "client/tsconfig.app.json",
    "client/tsconfig.node.json",
  ]) {
    await cp(join(root, component), join(tmp, component), { recursive: true });
  }
  await symlink(deps, join(tmp, "node_modules"), "dir");
  const extra = resolve(deps, "../client/node_modules");
  if (existsSync(extra))
    await symlink(extra, join(client, "node_modules"), "dir");
  execFileSync(
    process.execPath,
    [join(deps, "vite/bin/vite.js"), "build", "--logLevel", "error"],
    {
      cwd: client,
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        VITE_API_AUTH_MODE: "public",
        VITE_API_DOMAIN: "localhost:8787",
      },
    },
  );
}
async function intercept(route) {
  const request = route.request();
  const url = new URL(request.url());
  try {
    assert.equal(request.method(), "GET");
    if (url.origin === origin) {
      const path = url.pathname;
      if (["/dashboard", "/investments", "/analytics"].includes(path))
        return await route.fulfill({ path: join(client, "dist/index.html") });
      assert.match(
        path,
        /^\/(assets\/|favicon|site.webmanifest|web-app-manifest-|apple-touch-icon)/,
      );
      return await route.fulfill({ path: join(client, "dist", path) });
    }
    assert.ok(
      ["http://localhost:8787", "https://open.er-api.com"].includes(url.origin),
    );
    const json = responseFor(url);
    assert.ok(json);
    return await route.fulfill({
      json,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
      },
    });
  } catch (error) {
    errors.push(error);
    console.warn(url.href, error.message);
    await route.abort();
  }
}
async function capture(mobile) {
  const size = mobile ? "mobile" : "desktop";
  const context = await browser.newContext({
    serviceWorkers: "block",
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "dark",
    reducedMotion: "reduce",
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 960 },
    deviceScaleFactor: mobile ? 3 : 2,
    isMobile: mobile,
    hasTouch: mobile,
  });
  await context.route("**/*", intercept);
  await context.addInitScript(() => {
    localStorage.setItem("finance_master_currency", "EUR");
    localStorage.setItem(
      "analytics-widget-visibility",
      JSON.stringify({
        "cash-balance-trend": false,
        "income-chart": false,
        "expenses-chart": false,
        "income-expenses-trend": false,
        "account-trends": false,
        "income-breakdown": false,
        "spending-breakdown": false,
        "ai-financial-forecast": false,
      }),
    );
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(asOf));
  page.on("pageerror", (error) => {
    errors.push(error);
    console.error(error.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  page.setDefaultTimeout(7500);
  const snap = async (label) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(label === "investments" ? 1500 : 600);
    const path = join(dest, label + "-" + size + ".png");
    const text = await page.locator("body").innerText();
    assert.doesNotMatch(
      text,
      /unavailable|couldn.t load|failed to|loading…|needs attention/i,
    );
    assert.equal(errors.length, 0);
    await page.screenshot({ path, animations: "disabled", caret: "hide" });
    console.log("Captured", path);
  };
  try {
    await page.goto(origin + "/dashboard");
    await page
      .getByText(/42\s*480/)
      .first()
      .waitFor();
    await snap("dashboard");
    await page
      .getByRole("button", { name: "Hide values", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Show values", exact: true })
      .waitFor();
    await snap("privacy");
    if (mobile) return;
    await page.goto(origin + "/investments");
    await page.getByRole("button", { name: "EUR", exact: true }).click();
    await page
      .getByText(/29\s*640/)
      .first()
      .waitFor();
    await page.getByRole("button", { name: "What changed" }).waitFor();
    await snap("investments");
    await page.goto(origin + "/analytics");
    const map = page.getByText("Money Map", { exact: true }).first();
    await map.waitFor();

    await snap("money-map");
  } catch (error) {
    console.error((await page.locator("body").innerText()).slice(0, 1400));
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await mkdir(dest, { recursive: true });
  await build();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  await capture(true);
  await capture(false);
} finally {
  await browser?.close();
  await rm(tmp, { recursive: true, force: true });
}
