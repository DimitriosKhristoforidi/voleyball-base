/**
 * Shows a payment receipt to an admin. Receipts are not copied to Storage:
 * the file stays in Telegram and is fetched by its file_id on demand.
 * POST { id } (or GET ?id=) with the admin's JWT → the file bytes.
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Bot } from "npm:grammy@^1.34.0";
import { createAdminClient } from "../_shared/game-data.ts";
import { corsHeaders, handleOptions, jsonResponse } from "../_shared/cors.ts";
import { downloadTelegramFile } from "../_shared/telegram-file.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const options = handleOptions(req);
  if (options) return options;
  if (req.method !== "POST" && req.method !== "GET") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return jsonResponse({ error: "Unauthorized" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN")?.trim() || Deno.env.get("BOT_TOKEN")?.trim();
  if (!supabaseUrl || !anonKey || !token) return jsonResponse({ error: "Server misconfigured" }, 500);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return jsonResponse({ error: "Unauthorized" }, 401);

  let id: string | null = new URL(req.url).searchParams.get("id");
  if (!id && req.method === "POST") {
    const body = await req.json().catch(() => null);
    id = typeof body?.id === "string" ? body.id : null;
  }
  if (!id || !UUID.test(id)) return jsonResponse({ error: "id is required" }, 400);

  const admin = createAdminClient();
  const { data: receipt, error } = await admin
    .from("payment_receipts").select("file_id, mime").eq("id", id).maybeSingle();
  if (error) return jsonResponse({ error: error.message }, 500);
  if (!receipt) return jsonResponse({ error: "Чек не найден" }, 404);

  try {
    const file = await downloadTelegramFile(token, new Bot(token).api, String(receipt.file_id));
    return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        ...corsHeaders,
        "Content-Type": (receipt.mime as string | null) ?? file.mime ?? "application/octet-stream",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.warn("receipt-file", id, err instanceof Error ? err.message : err);
    return jsonResponse({ error: "Чек больше недоступен в Telegram" }, 410);
  }
});
