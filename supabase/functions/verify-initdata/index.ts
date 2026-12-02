/**
 * Edge Function: проверка Telegram initData + submit_score (+ опционально журнал сессии).
 *
 * supabase functions deploy verify-initdata --no-verify-jwt
 * supabase secrets set TELEGRAM_BOT_TOKEN=...
 *
 * Клиент: EDGE_SCORE_URL в js/config.js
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

  const dataCheckString = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("\n");
  const enc = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    "raw", enc.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, enc.encode(botToken));
  const key = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(dataCheckString));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === hash;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type"
      }
    });
  }
  if (req.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!botToken) {
    return Response.json({ ok: false, error: "no bot token" }, { status: 500 });
  }

  let body: {
    initData?: string;
    score?: number;
    name?: string;
    photo?: string;
    session?: { playedSec?: number; moves?: unknown[]; gained?: number; lost?: number };
  };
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
  if (score > 150) {
    return Response.json({ ok: false, error: "score too high" }, { status: 400 });
  }

  // грубая сверка с журналом сессии (если прислали)
  const session = body.session;
  if (session && score > 0) {
    if ((session.playedSec || 0) < 8) {
      return Response.json({ ok: false, error: "too short" }, { status: 400 });
    }
    if (Array.isArray(session.moves) && session.moves.length === 0 && score > 0) {
      return Response.json({ ok: false, error: "no moves" }, { status: 400 });
    }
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
  return Response.json({ ok: true }, {
    headers: { "Access-Control-Allow-Origin": "*" }
  });
});
