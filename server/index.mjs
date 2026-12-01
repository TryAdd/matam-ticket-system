import { handleQuestion } from "./questions.mjs";
import { activeTicket, browserToken, cookie, lifetime, ticketStatus } from "./prize.mjs";
import { parseDigits, parsePhoneNumberFromString } from "libphonenumber-js/max";
import { handleAdmin } from "./admin.mjs";
import { serveAsset } from "./generated-assets.mjs";
import { encryptTicketDetails } from "./ticket-details.mjs";

const ticketPath = "/api/tickets";
const sessionDuration = 12 * 60 * 60 * 1000;
const bodyLimit = 4096;
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const controlCharacters = /[\u0000-\u001f\u007f]/;
const encoder = new TextEncoder();

// Skip existing phones before SQLite reserves the next ticket number.
const insertTicket = `
  INSERT INTO tickets (phone_key, request_id, issued_at, details)
  SELECT ?1, ?2, ?3, ?4
  WHERE NOT EXISTS (SELECT 1 FROM tickets WHERE phone_key = ?1 OR (request_id = ?2 AND issued_at > ?5 AND (cleared_at IS NULL OR cleared_at > ?3)))
  ON CONFLICT(phone_key) DO NOTHING
  RETURNING id, issued_at
`;

const findTicket = `
  SELECT id, request_id, issued_at
  FROM tickets
  WHERE phone_key = ?
`;

function json(value, status, headers) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function error(code, status, headers) {
  return json({ error: code }, status, headers);
}

async function readJson(request) {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" || Number(request.headers.get("Content-Length")) > bodyLimit) {
    return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      bytes += value.byteLength;
      if (bytes > bodyLimit) {
        await reader.cancel();
        return null;
      }

      body += decoder.decode(value, { stream: true });
    }

    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function normalizePhone(value) {
  if (typeof value !== "string" || value.length > 64) return null;

  const international = value.trim().normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, (digit) => parseDigits(digit))
    .replace(/^00\s*/, "+");

  const phone = parsePhoneNumberFromString(international, {
    defaultCountry: "BH",
    extract: false,
  });

  return phone?.isValid() && !phone.ext ? phone.number : null;
}

async function phoneKey(phone, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(phone));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function publicTicket({ id, issued_at }, name) {
  return { number: id, name, issuedAt: issued_at };
}

async function issueTicket(request, env, url) {
  if (request.method !== "POST") {
    return error("method_not_allowed", 405, { Allow: "POST" });
  }

  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (
    (origin !== null && origin !== url.origin) ||
    fetchSite === "cross-site" || fetchSite === "same-site"
  ) {
    return error("forbidden", 403);
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return error("invalid_request", 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80 || controlCharacters.test(name)) {
    return error("invalid_name", 400);
  }

  const phone = normalizePhone(body.phone);
  if (!phone) return error("invalid_phone", 400);

  if (typeof body.requestId !== "string" || !uuidPattern.test(body.requestId)) {
    return error("invalid_request_id", 400);
  }
  const requestId = body.requestId.toLowerCase();

  if (!env.DB || typeof env.PHONE_KEY_SECRET !== "string" || !env.PHONE_KEY_SECRET) {
    return error("server_error", 500);
  }

  try {
    const [hashedPhone, details] = await Promise.all([
      phoneKey(phone, env.PHONE_KEY_SECRET),
      encryptTicketDetails({ name, phone }, env.TICKET_DETAILS_SECRET),
    ]);
    const now = Date.now();
    const token = browserToken(request);
    if (token && await env.DB.prepare(activeTicket).bind(token, now - lifetime, now).first()) {
      return ticketStatus(request, env);
    }
    const [, created] = await env.DB.batch([
      env.DB.prepare("UPDATE tickets SET phone_key = 'expired:' || id WHERE phone_key = ? AND (issued_at <= ? OR cleared_at <= ?)").bind(hashedPhone, now - lifetime, now),
      env.DB.prepare(insertTicket).bind(hashedPhone, requestId, now, details, now - lifetime),
    ]);
    const inserted = created.results[0];
    if (inserted) return json(publicTicket(inserted, name), 201, {"Set-Cookie":cookie(requestId,lifetime/1000)});

    const existing = await env.DB.prepare(findTicket).bind(hashedPhone).first();
    if (
      existing?.request_id === requestId &&
      existing.issued_at + sessionDuration > Date.now()
    ) {
      return json(publicTicket(existing, name), 200);
    }

    if (await env.DB.prepare(activeTicket).bind(requestId, now - lifetime, now).first()) {
      return ticketStatus(new Request(request.url,{headers:{"X-Ticket-Session": requestId}}), env);
    }
    return error("phone_already_registered", 409);
  } catch {
    return error("server_error", 500);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname === "/admin/logout") {
      return handleAdmin(request, env);
    }
    if (url.pathname === "/api/question") return handleQuestion(request, env, readJson);
    if (url.pathname === "/api/ticket-status" && request.method === "GET") return ticketStatus(request,env);
    if (url.pathname === "/admin/redeem" || url.pathname === "/admin/clear" || url.pathname === "/admin/undo-clear" || url.pathname === "/admin/questions") return handleAdmin(request,env);
    if (url.pathname === ticketPath) return issueTicket(request, env, url);
    if (url.pathname.startsWith("/api/")) return error("not_found", 404);
    return serveAsset(request);
  },
};
