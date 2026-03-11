import http from "node:http";
import { URL } from "node:url";

import { config } from "./config.js";
import { queryServer } from "./byond.js";
import { validateSteamTicket } from "./steam.js";
import { createTokenStore } from "./tokenStoreFactory.js";

const { store: tokenStore, storageType } = await createTokenStore(config);

const roundCache = {
  value: null,
  expiresAt: 0,
};

function setCors(res) {
  const allowedOrigin = config.cors?.allowed_origin || "*";
  res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
}

function sendJson(res, statusCode, payload) {
  setCors(res);
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");

    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body is too large"));
      }
    });

    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function getBaseUrl() {
  const raw = config.host?.base_url || "/api";
  if (!raw.startsWith("/")) {
    return `/${raw}`;
  }
  return raw.replace(/\/$/, "");
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  return req.socket.remoteAddress ?? null;
}

async function getRoundServers() {
  const now = Date.now();
  if (roundCache.value && now < roundCache.expiresAt) {
    return roundCache.value;
  }

  const servers = config.topic?.servers ?? [];
  const timeoutMs = config.topic?.timeout_ms ?? 5000;
  const assumeAvailable = Boolean(config.topic?.assume_available_on_error);

  const queried = await Promise.all(
    servers.map(async (server) => {
      try {
        const result = await queryServer(server, timeoutMs);
        return {
          name: server.name,
          url: server.host,
          status: result.status,
          data: result.data,
          recommended_byond_version: server.recommended_byond_version ?? null,
          tags: Array.isArray(server.tags) ? server.tags : [],
        };
      } catch {
        return {
          name: server.name,
          url: server.host,
          status: assumeAvailable ? "available" : "unavailable",
          data: null,
          recommended_byond_version: server.recommended_byond_version ?? null,
          tags: Array.isArray(server.tags) ? server.tags : [],
        };
      }
    }),
  );

  roundCache.value = { servers: queried };
  roundCache.expiresAt = now + (config.topic?.cache_seconds ?? 20) * 1000;

  return roundCache.value;
}

async function handleSteamAuthenticate(req, res) {
  let payload;

  try {
    const raw = await readBody(req);
    payload = JSON.parse(raw || "{}");
  } catch (err) {
    return sendJson(res, 400, {
      error: "invalid_json",
      message: err instanceof Error ? err.message : "Invalid JSON",
    });
  }

  const ticket = String(payload.ticket ?? "").trim();
  const steamId = String(payload.steam_id ?? "").trim();
  const displayName = String(payload.display_name ?? "").trim();
  const instance = String(payload.instance ?? "").trim();

  if (!ticket || !steamId || !displayName || !instance) {
    return sendJson(res, 400, {
      error: "invalid_request",
      message: "ticket, steam_id, display_name and instance are required",
    });
  }

  const appId = config.steam?.app_id?.[instance];
  if (!appId) {
    return sendJson(res, 401, {
      error: "ticket_validation_failed",
      message: "Incorrect App ID request.",
    });
  }

  try {
    await validateSteamTicket({
      webApiKey: config.steam.web_api_key,
      appId,
      ticket,
      expectedSteamId: steamId,
    });
  } catch (err) {
    return sendJson(res, 401, {
      error: "ticket_validation_failed",
      message: err instanceof Error ? err.message : "Steam ticket validation failed",
    });
  }

  let token;
  try {
    token = await tokenStore.createToken({
      steamId,
      displayName,
      ip: clientIp(req),
      cid: null,
    });
  } catch (err) {
    return sendJson(res, 500, {
      error: "token_generation_failed",
      message: err instanceof Error ? err.message : "Failed to create token",
    });
  }

  return sendJson(res, 200, {
    success: true,
    user_exists: true,
    access_token: token,
    requires_linking: false,
    linking_url: null,
    error: null,
  });
}

async function handleRequest(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  const host = req.headers.host || "127.0.0.1";
  const url = new URL(req.url || "/", `http://${host}`);
  const base = getBaseUrl();

  if (req.method === "GET" && url.pathname === `${base}/health`) {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === `${base}/Steam/Authenticate`) {
    return handleSteamAuthenticate(req, res);
  }

  if (req.method === "GET" && url.pathname === `${base}/Round`) {
    const payload = await getRoundServers();
    return sendJson(res, 200, payload);
  }

  return sendJson(res, 404, {
    error: "not_found",
    message: "Endpoint not found",
  });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    sendJson(res, 500, {
      error: "internal_error",
      message: err instanceof Error ? err.message : "Internal server error",
    });
  });
});

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  server.close(async () => {
    try {
      await tokenStore.close();
    } finally {
      process.exit(0);
    }
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT").catch(() => process.exit(1));
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM").catch(() => process.exit(1));
});

server.listen(config.host?.port ?? 8080, config.host?.listen_host ?? "0.0.0.0", () => {
  const base = getBaseUrl();
  console.log(
    `cm-api-node listening on http://${config.host?.listen_host ?? "0.0.0.0"}:${
      config.host?.port ?? 8080
    }${base} (token_storage=${storageType})`,
  );
});
