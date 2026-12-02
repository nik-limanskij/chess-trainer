/**
 * Edge Function: HMAC initData + start/finish session.
 * action=start | finish (по умолчанию finish/install)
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
  const authDate = Number(params.auth_date || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return false;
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

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type"
};

function db() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!botToken) {
    return Response.json({ ok: false, error: "no bot token" }, { status: 500, headers: cors });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "bad json" }, { status: 400, headers: cors });
  }

  const initData = String(body.initData || "");
  if (!(await verifyTelegramInitData(initData, botToken))) {
    return Response.json({ ok: false, error: "bad initData" }, { status: 401, headers: cors });
  }

  const params = parseInitData(initData);
  let user: { id: number; first_name?: string } | null = null;
  try {
    user = JSON.parse(params.user || "null");
  } catch {
    user = null;
  }
  if (!user?.id) {
    return Response.json({ ok: false, error: "no user" }, { status: 400, headers: cors });
  }

  const supabase = db();
  const action = String(body.action || "finish");

  if (action === "start") {
    const { data, error } = await supabase.rpc("start_session", { p_id: user.id });
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500, headers: cors });
    }
    return Response.json({ ok: true, token: data }, { headers: cors });
  }

  const score = Math.max(0, Number(body.score) || 0);
  if (score > 150) {
    return Response.json({ ok: false, error: "score too high" }, { status: 400, headers: cors });
  }

  const sessionToken = body.sessionToken ? String(body.sessionToken) : "";

  if (score > 0) {
    if (!sessionToken) {
      return Response.json({ ok: false, error: "session_required" }, { status: 400, headers: cors });
    }
    // токен должен принадлежать этому Telegram user
    const { data: sess, error: sErr } = await supabase
      .from("game_sessions")
      .select("player_id, finished_at")
      .eq("token", sessionToken)
      .maybeSingle();
    if (sErr || !sess) {
      return Response.json({ ok: false, error: "bad_token" }, { status: 400, headers: cors });
    }
    if (Number(sess.player_id) !== Number(user.id)) {
      return Response.json({ ok: false, error: "token_hijack" }, { status: 403, headers: cors });
    }

    const { data, error } = await supabase.rpc("finish_session", {
      p_token: sessionToken,
      p_score: score,
      p_name: body.name || user.first_name || null,
      p_photo: body.photo || null,
      p_captures: Number(body.captures) || 0,
      p_moves_count: Number(body.movesCount) || 0
    });
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500, headers: cors });
    }
    return Response.json({ ok: true, result: data }, { headers: cors });
  }

  const { error } = await supabase.rpc("submit_score", {
    p_id: user.id,
    p_name: body.name || user.first_name || null,
    p_photo: body.photo || null,
    p_score: 0
  });
  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500, headers: cors });
  }
  return Response.json({ ok: true }, { headers: cors });
});
