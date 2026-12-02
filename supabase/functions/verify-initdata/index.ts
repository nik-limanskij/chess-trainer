/**
 * Шаблон Edge Function: проверка Telegram WebApp initData.
 *
 * Деплой (владелец Supabase-проекта):
 *   supabase functions deploy verify-initdata --no-verify-jwt
 * Секрет:
 *   supabase secrets set TELEGRAM_BOT_TOKEN=...
 *
 * Клиент потом шлёт:
 *   POST /functions/v1/verify-initdata
 *   { "initData": "<tg.initData>", "score": 42 }
 * и только после ok вызывает submit_score / пишет в БД сам через service role.
 *
 * Сейчас в проде мини-апп ещё бьёт напрямую в RPC — это следующий шаг после мержа.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function parseInitData(initData: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of initData.split("&")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1));
  }
  return out;
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<boolean> {
  const params = parseInitData(initData);
  const hash = params.hash;
  if (!hash) return false;
  delete params.hash;

  const dataCheckString = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("\n");

  const enc = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    "raw",
    enc.encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, enc.encode(botToken));
  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(dataCheckString));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === hash;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!botToken) {
    return Response.json({ ok: false, error: "no bot token" }, { status: 500 });
  }

  let body: { initData?: string; score?: number; name?: string; photo?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400 });
  }

  const initData = body.initData || "";
  if (!(await verifyTelegramInitData(initData, botToken))) {
    return Response.json({ ok: false, error: "bad initData" }, { status: 401 });
  }

  const params = parseInitData(initData);
  let user: { id: number; first_name?: string } | null = null;
  try {
    user = JSON.parse(params.user || "null");
  } catch {
    user = null;
  }
  if (!user || !user.id) {
    return Response.json({ ok: false, error: "no user" }, { status: 400 });
  }

  let score = Number(body.score) || 0;
  if (score < 0) score = 0;
  if (score > 200) {
    return Response.json({ ok: false, error: "score too high" }, { status: 400 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const { error } = await supabase.rpc("submit_score", {
    p_id: user.id,
    p_name: body.name || user.first_name || null,
    p_photo: body.photo || null,
    p_score: score
  });

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true });
});
