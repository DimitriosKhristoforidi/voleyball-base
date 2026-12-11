#!/usr/bin/env node
/**
 * Деплой edge-функций через Supabase Management API (multipart/form-data).
 *
 * Нужно:
 *   SUPABASE_ACCESS_TOKEN — персональный токен (Account → Access Tokens).
 *   SUPABASE_PROJECT_REF  — ref проекта; если не задан, берётся из
 *                           VITE_SUPABASE_URL (окружение или .env).
 *
 * Запуск:
 *   node scripts/deploy-edge-functions.mjs                       # все функции
 *   node scripts/deploy-edge-functions.mjs send-game-reminder    # только одна
 *   node scripts/deploy-edge-functions.mjs --dry-run             # показать, что уйдёт
 *
 * Файлы функции собираются из её папки и из общей папки `_shared` (кроме
 * тестов) с путями от supabase/functions: `<имя>/index.ts`, `_shared/…`, —
 * поэтому импорты `../_shared/x.ts` работают так же, как у `supabase functions deploy`.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const FUNCTIONS_DIR = path.join(ROOT, "supabase/functions");

/**
 * verify_jwt для каждой функции. receipt-file — только для админов (JWT). telegram-bot вызывает Telegram, scheduled-tasks —
 * pg_cron; обе без JWT (scheduled-tasks безопасно вызывать кому угодно).
 */
export const FUNCTIONS = {
  "send-game-reminder": { verifyJwt: true },
  "telegram-bot": { verifyJwt: false },
  "scheduled-tasks": { verifyJwt: false },
  "receipt-file": { verifyJwt: true },
};

const SHARED = "_shared";

const SOURCE_EXT = /\.(ts|tsx|js|mjs|json)$/;
const SKIP = /(^|\/)(node_modules|\.[^/]+)(\/|$)|\.test\.[^/]+$/;

export function collectFiles(name, functionsDir = FUNCTIONS_DIR) {
  const base = path.join(functionsDir, name);
  if (!fs.existsSync(path.join(base, "index.ts"))) {
    throw new Error(`Нет ${path.relative(ROOT, base)}/index.ts`);
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(functionsDir, abs).split(path.sep).join("/");
      if (SKIP.test(rel)) continue;
      if (entry.isDirectory()) walk(abs);
      else if (SOURCE_EXT.test(entry.name)) {
        files.push({ name: rel, content: fs.readFileSync(abs) });
      }
    }
  };
  walk(base);
  const shared = path.join(functionsDir, SHARED);
  if (fs.existsSync(shared)) walk(shared);
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export function buildForm(name, verifyJwt, files) {
  const form = new FormData();
  form.append(
    "metadata",
    new Blob(
      [JSON.stringify({ entrypoint_path: `${name}/index.ts`, name, verify_jwt: verifyJwt })],
      { type: "application/json" },
    ),
  );
  for (const f of files) {
    form.append("file", new Blob([f.content], { type: "application/typescript" }), f.name);
  }
  return form;
}

function readProjectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF;
  let url = process.env.VITE_SUPABASE_URL;
  const envFile = path.join(ROOT, ".env");
  if (!url && fs.existsSync(envFile)) {
    url = fs.readFileSync(envFile, "utf8").match(/^VITE_SUPABASE_URL=(.+)$/m)?.[1]?.trim();
  }
  return url?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
}

async function deploy({ apiBase, projectRef, token, name, verifyJwt, files }) {
  const res = await fetch(
    `${apiBase}/v1/projects/${projectRef}/functions/deploy?slug=${encodeURIComponent(name)}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: buildForm(name, verifyJwt, files),
    },
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`Деплой ${name}: ${res.status} ${text}`);
  let info = {};
  try {
    info = JSON.parse(text);
  } catch {
    /* ответ не JSON — покажем как есть */
  }
  console.log(
    `✓ ${name}: версия ${info.version ?? "?"}, ${info.status ?? text.slice(0, 200)}, verify_jwt=${info.verify_jwt ?? verifyJwt}`,
  );
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const names = args.filter((a) => !a.startsWith("--"));
  for (const n of names) {
    if (!FUNCTIONS[n]) {
      console.error(`Неизвестная функция «${n}». Есть: ${Object.keys(FUNCTIONS).join(", ")}`);
      process.exit(1);
    }
  }
  const targets = names.length ? names : Object.keys(FUNCTIONS);

  const projectRef = readProjectRef();
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!dryRun && !token) {
    console.error("Задай SUPABASE_ACCESS_TOKEN (Supabase → Account → Access Tokens).");
    process.exit(1);
  }
  if (!projectRef) {
    console.error("Не найден ref проекта: задай SUPABASE_PROJECT_REF или VITE_SUPABASE_URL в .env.");
    process.exit(1);
  }

  const apiBase = process.env.SUPABASE_API_URL ?? "https://api.supabase.com";
  for (const name of targets) {
    const { verifyJwt } = FUNCTIONS[name];
    const files = collectFiles(name);
    if (dryRun) {
      console.log(`${name} → ${projectRef} (verify_jwt=${verifyJwt})`);
      for (const f of files) console.log(`  ${f.name}  ${f.content.length} байт`);
      continue;
    }
    await deploy({ apiBase, projectRef, token, name, verifyJwt, files });
  }
  if (!dryRun) console.log("Готово.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
