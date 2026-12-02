#!/usr/bin/env node
/**
 * Screenshot app routes in mock mode (no Supabase needed).
 * Usage: node scripts/screenshots.mjs [route ...]
 * Output: screenshots/<route>-<width>-<theme>.png
 * Warns when a page scrolls horizontally.
 * Per-route actions: append "#click=<text>" to click an element by its exact text first.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import net from "node:net";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const PORT = 5199;
const BASE = `http://localhost:${PORT}`;
const routes = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["/", "/games", "/games/game-today", "/players", "/venues"];
const sizes = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const themes = ["light", "dark"];

function waitPort(port, timeout = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const s = net.connect(port, "127.0.0.1");
      s.on("connect", () => (s.end(), resolve()));
      s.on("error", () => {
        if (Date.now() - start > timeout) reject(new Error("vite did not start"));
        else setTimeout(tryOnce, 300);
      });
    };
    tryOnce();
  });
}

// Spawn vite directly in its own process group so we can kill the whole tree
// (killing an `npx` wrapper leaves a stale server holding the port).
const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--mode", "mock", "--port", String(PORT), "--strictPort"],
  { stdio: "ignore", detached: true },
);
const stopVite = () => {
  try {
    process.kill(-vite.pid);
  } catch {
    /* already gone */
  }
};
process.on("exit", stopVite);
let failed = false;
try {
  await waitPort(PORT);
  mkdirSync("screenshots", { recursive: true });
  const browser = await chromium.launch();
  for (const raw of routes) {
    const [route, action] = raw.split("#");
    const w = route.match(/@(\d+)$/);
    const path = route.replace(/@\d+$/, "");
    const list = w ? [{ width: Number(w[1]), height: 844 }] : sizes;
    for (const size of list) {
      for (const theme of themes) {
        const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
        await ctx.addInitScript((t) => localStorage.setItem("vb-theme", t), theme);
        const page = await ctx.newPage();
        page.on("pageerror", (e) => console.error(`[pageerror] ${path}: ${e.message}`));
        await page.goto(BASE + path);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(600);
        if (action?.startsWith("click=")) {
          await page.getByText(action.slice(6), { exact: true }).first().click();
          await page.waitForTimeout(500);
        }
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        if (sw > size.width) {
          console.warn(`WARN horizontal scroll: ${raw} @${size.width} (${sw}px)`);
          failed = true;
        }
        const name = `${(path.replace(/\W+/g, "_") || "root").replace(/^_|_$/g, "") || "root"}${action ? "-" + action.replace(/\W+/g, "_") : ""}-${size.width}-${theme}.png`;
        await page.screenshot({ path: `screenshots/${name}`, fullPage: true });
        console.log(`saved screenshots/${name}`);
        await ctx.close();
      }
    }
  }
  await browser.close();
} finally {
  stopVite();
}
process.exit(failed ? 1 : 0);
