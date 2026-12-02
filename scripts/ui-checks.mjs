#!/usr/bin/env node
/**
 * Browser checks for UI behaviour that unit tests can't see (animations,
 * computed colours). Runs against mock mode. Exit code 1 on any FAIL.
 * Usage: node scripts/ui-checks.mjs
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";

const { chromium } = createRequire(import.meta.url)("playwright");
const PORT = 5193;
const BASE = `http://localhost:${PORT}`;

function waitPort(port, timeout = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const s = net.connect(port, "127.0.0.1");
      s.on("connect", () => (s.end(), resolve()));
      s.on("error", () =>
        Date.now() - start > timeout ? reject(new Error("vite did not start")) : setTimeout(tryOnce, 300),
      );
    };
    tryOnce();
  });
}

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--mode", "mock", "--port", String(PORT), "--strictPort"],
  { stdio: "ignore", detached: true },
);
const stopVite = () => {
  try {
    process.kill(-vite.pid);
  } catch {
    /* gone */
  }
};
process.on("exit", stopVite);

const results = [];
async function check(name, fn) {
  try {
    const ok = await fn();
    results.push([name, ok === true ? "PASS" : `FAIL ${ok === false ? "" : ok}`]);
  } catch (e) {
    results.push([name, `FAIL ${e.message.split("\n")[0]}`]);
  }
}

async function page(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts.ctx });
  if (opts.theme) await ctx.addInitScript((t) => localStorage.setItem("vb-theme", t), opts.theme);
  const p = await ctx.newPage();
  await p.goto(BASE + opts.path);
  await p.waitForLoadState("networkidle");
  return p;
}

try {
  await waitPort(PORT);
  const browser = await chromium.launch();

  await check("dialog-centered", async () => {
    const p = await page(browser, { path: "/games" });
    await p.getByRole("button", { name: "Новая игра" }).click();
    await p.waitForTimeout(40);
    const box = await p.getByRole("dialog").boundingBox();
    const cx = box.x + box.width / 2;
    return Math.abs(cx - 640) <= 40 || `center x=${Math.round(cx)}`;
  });

  await check("dialog-exit-no-block", async () => {
    const p = await page(browser, { path: "/games" });
    await p.getByRole("button", { name: "Новая игра" }).click();
    await p.waitForTimeout(400);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    const blocked = await p.evaluate(() => {
      const el = document.elementFromPoint(640, 400);
      return !!el?.closest("[data-state]") && getComputedStyle(el).position === "fixed";
    });
    const dialogs = await p.getByRole("dialog").count();
    return (!blocked && dialogs === 0) || `blocked=${blocked} dialogs=${dialogs}`;
  });

  await check("switch-visible", async () => {
    const p = await page(browser, {
      path: "/games/game-today",
      theme: "dark",
      ctx: { viewport: { width: 390, height: 844 } },
    });
    await p.getByRole("button", { name: "Алексей Ким: подробнее" }).click();
    await p.waitForTimeout(400);
    const [sw, bg] = await p.evaluate(() => [
      getComputedStyle(document.querySelector('[role=switch][data-state=checked]')).backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
    const white = ["rgb(255, 255, 255)", "rgb(250, 250, 250)"];
    return (sw !== bg && !white.includes(sw)) || `switch=${sw} body=${bg}`;
  });

  await check("reduced-motion", async () => {
    const p = await page(browser, { path: "/games", ctx: { reducedMotion: "reduce" } });
    await p.getByRole("button", { name: "Новая игра" }).click();
    await p.waitForTimeout(40);
    const name = await p.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName);
    return name === "none" || `animation-name=${name}`;
  });

  await browser.close();
} finally {
  stopVite();
}

for (const [n, r] of results) console.log(`${r.startsWith("PASS") ? "PASS" : r} ${n}`);
process.exit(results.some(([, r]) => r.startsWith("FAIL")) ? 1 : 0);
