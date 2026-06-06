/**
 * Minimal Vocallabs test backend — single file, no auth.
 * POST /voice-session  → { websocketUrl, callId, prospectId }
 * GET  /health         → { ok: true }
 */
require("dotenv").config();

const http = require("http");

const PORT = Number(process.env.PORT || 3847);
const API_BASE = process.env.VOCALLABS_API_BASE || "https://api.superflow.run/b2b";
const CLIENT_ID = process.env.VOCALLABS_CLIENT_ID || "";
const CLIENT_SECRET = process.env.VOCALLABS_CLIENT_SECRET || "";
const AGENT_ID = process.env.VOCALLABS_AGENT_ID || "";
const GROUP_ID = process.env.VOCALLABS_GROUP_ID || "";

let cachedToken = null;
let tokenExpiresAt = 0;

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(payload);
}

function cleanWebsocketUrl(url) {
  return url.replace(/_web_\d+$/u, "");
}

function extractToken(data) {
  if (!data || typeof data !== "object") return null;
  const o = data;
  const pick = (obj, key) =>
    typeof obj?.[key] === "string" ? obj[key] : null;
  return (
    pick(o, "token") ||
    pick(o, "access_token") ||
    pick(o, "authToken") ||
    pick(o.data, "token") ||
    pick(o.data, "access_token") ||
    pick(o.data, "authToken") ||
    null
  );
}

async function createAuthToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error("Set VOCALLABS_CLIENT_ID and VOCALLABS_CLIENT_SECRET in server/.env");
  }

  const response = await fetch(`${API_BASE}/createAuthToken/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message || `Auth failed (${response.status})`);
  }

  const token = extractToken(data);
  if (!token) {
    throw new Error("No token in Vocallabs auth response");
  }

  cachedToken = token;
  tokenExpiresAt = Date.now() + 50 * 60 * 1000;
  return token;
}

async function vocallabsRequest(path, init = {}) {
  let token = await createAuthToken();
  let response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });

  if (response.status === 401) {
    cachedToken = null;
    tokenExpiresAt = 0;
    token = await createAuthToken();
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message || `Vocallabs request failed (${response.status})`);
  }
  return data;
}

async function createProspect(name, phone) {
  if (!GROUP_ID) {
    throw new Error("Set VOCALLABS_GROUP_ID in server/.env");
  }

  const data = await vocallabsRequest("/vocallabs/createContactInGroup", {
    method: "POST",
    body: JSON.stringify({
      name,
      phone,
      prospect_group_id: GROUP_ID,
    }),
  });

  const prospectId = data?.data?.insert_vocallabs_prospects_one?.id;
  if (!prospectId) {
    throw new Error("Missing prospect id from createContactInGroup");
  }
  return prospectId;
}

async function getWebsocketUrl(prospectId) {
  if (!AGENT_ID) {
    throw new Error("Set VOCALLABS_AGENT_ID in server/.env");
  }

  const params = new URLSearchParams({
    agent_id: AGENT_ID,
    prospect_id: prospectId,
  });

  const data = await vocallabsRequest(`/vocallabs/getWebsocketUrl?${params}`, {
    method: "GET",
  });

  const inner = data?.data?.VocallabsGetWebsocketUrl;
  const rawUrl = inner?.websocket_url;
  if (!rawUrl) {
    throw new Error("Missing websocket_url from Vocallabs");
  }

  return {
    websocketUrl: cleanWebsocketUrl(rawUrl),
    callId: inner?.call_id ?? null,
  };
}

async function createVoiceSession(body = {}) {
  const suffix = String(Date.now()).slice(-7);
  const name = body.name || `iOS Test ${suffix}`;
  const phone = body.phone || `+9199${suffix}`;

  const prospectId = await createProspect(name, phone);
  const session = await getWebsocketUrl(prospectId);

  return {
    prospectId,
    callId: session.callId,
    websocketUrl: session.websocketUrl,
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, {
      ok: true,
      agentId: AGENT_ID || null,
      groupId: GROUP_ID || null,
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/voice-session") {
    try {
      const body = await readJsonBody(req);
      const session = await createVoiceSession(body);
      json(res, 200, session);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Voice session failed";
      console.error("[voice-session]", message);
      json(res, 500, { error: message });
    }
    return;
  }

  json(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Vocallabs test server listening on http://0.0.0.0:${PORT}`);
  console.log("  GET  /health");
  console.log("  POST /voice-session");
});
