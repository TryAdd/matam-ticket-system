import { decryptTicketDetails } from "./ticket-details.mjs";

const adminPath = "/admin";
const logoutPath = "/admin/logout";
const adminUsername = "Admin";
const cookieName = "__Secure-counter-admin";
const sessionAge = 4 * 60 * 60;
const loginWindow = 15 * 60 * 1000;
const loginAttempts = 10;
const pageSize = 50;
const encoder = new TextEncoder();
const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bahrain",
});

const updateLoginLimit = `
  INSERT INTO admin_login_limits (client_key, expires_at, attempts)
  VALUES (?1, ?2, 1)
  ON CONFLICT(client_key) DO UPDATE SET
    expires_at = CASE WHEN admin_login_limits.expires_at <= ?3
      THEN excluded.expires_at ELSE admin_login_limits.expires_at END,
    attempts = CASE WHEN admin_login_limits.expires_at <= ?3
      THEN 1 ELSE MIN(admin_login_limits.attempts + 1, ?4) END
  RETURNING attempts, expires_at
`;

const readTickets = `
  SELECT id, issued_at, details
  FROM tickets
  WHERE cleared_at IS NULL
  ORDER BY id DESC
  LIMIT ? OFFSET ?
`;

const pageStyles = `
  :root{color-scheme:dark;background:#101619;color:#dce1df;font-family:system-ui,sans-serif;--muted:#adb9b9;--teal:#9bd1d4;--border:#39464a}
  *{box-sizing:border-box}
  body{margin:0}
  a{color:inherit}
  button,input{font:inherit}
  button,.button{background:#24373a;border:1px solid #527375;border-radius:.55rem;color:var(--teal);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;min-height:2.6rem;padding:.45rem .95rem;text-decoration:none;font-weight:650}
  button:hover,.button:hover{background:#30484c}
  :focus-visible{outline:2px solid var(--teal);outline-offset:4px}
  .header{border-bottom:1px solid var(--border);min-height:4.2rem;padding:.75rem clamp(1rem,5vw,3rem);display:flex;align-items:center;justify-content:space-between;gap:1rem}
  .brand{font-weight:700;letter-spacing:-.02em}
  .main{width:min(68rem,100% - 2rem);margin:clamp(2rem,7vw,4.5rem) auto}
  .login{width:min(25rem,100% - 2rem)}
  h1{font-size:clamp(2rem,5vw,3rem);letter-spacing:-.05em;line-height:1.05;margin:0 0 1.35rem}
  .panel{padding:clamp(1rem,5vw,1.7rem);border:1px solid var(--border);border-radius:.8rem;background:#1b2326}
  .admin-section{margin-block:1.25rem 2rem}
  .admin-section h2{font-size:1.2rem;margin:0 0 .9rem}
  #scan-feedback:empty{display:none}
  .scan-actions{display:flex;gap:.55rem;flex-wrap:wrap}
  .scan-actions input{flex:1 1 12rem}
  .visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .clear-token summary{color:#ffc8af;cursor:pointer;white-space:nowrap}
  .clear-token form{display:grid;gap:.45rem;margin-top:.55rem;min-width:10rem}
  .clear-token button{color:#ffc8af}
  .credentials{display:grid;gap:1rem}
  label{display:grid;gap:.35rem;color:#dce1df;font-size:.9375rem;font-weight:550}
  input{width:100%;min-height:2.8rem;background:#11191c;color:#f1f6f4;border:1px solid #526063;border-radius:.5rem;padding:.4rem .75rem}
  .error{margin:0 0 1rem;color:#ffb8af;line-height:1.5}
  .hint{color:var(--muted);margin:0 0 1rem}
  .scroll{max-width:100%;overflow-x:auto;border:1px solid var(--border);border-radius:.8rem;background:#1b2326}
  table{border-collapse:collapse;min-width:37rem;width:100%;text-align:left}
  th,td{padding:.72rem 1rem;border-bottom:1px solid #303d40;line-height:1.35}
  thead th{background:#243034;color:#c4cecf;font-size:.875rem;font-weight:650}
  tbody tr:last-child>*{border-bottom:0}
  tbody th,time,.phone{font-variant-numeric:tabular-nums;white-space:nowrap}
  tbody th{color:var(--teal)}
  .name{max-width:19rem;overflow-wrap:anywhere}
  .unavailable,.pagination span{color:var(--muted)}
  .pagination{display:flex;justify-content:flex-end;align-items:center;gap:.8rem;flex-wrap:wrap;margin-top:1rem}
  @media(max-width:34rem){th,td{padding:.62rem .75rem}.pagination{justify-content:flex-start}}
`;

const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => escapes[character]);
}

function encodeBase64(bytes) {
  const binary = Array.from(new Uint8Array(bytes), (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64(value) {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function layout(title, body, { signedIn = false, status = 200, headers } = {}) {
  const nonce = encodeBase64(crypto.getRandomValues(new Uint8Array(16)));
  const signOut = signedIn
    ? `<form method="post" action="${logoutPath}"><button type="submit">Sign out</button></form>`
    : "";

  return new Response(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · The Counter</title>
    <style nonce="${nonce}">${pageStyles}</style>
  </head>
  <body>
    <header class="header"><span class="brand">The Counter</span>${signOut}</header>
    ${body}
    ${signedIn ? '<script defer src="/admin-scanner.js"></script>' : ""}
  </body>
</html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'self'; media-src 'self' blob:; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      "Cache-Control": "private, no-store, max-age=0",
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      ...headers,
    },
  });
}

function loginPage({ message, status, headers } = {}) {
  return layout("Admin sign in", `<main class="main login">
    <h1>Admin sign in</h1>
    <div class="panel">
      ${message ? `<p class="error" role="alert">${message}</p>` : ""}
      <form class="credentials" method="post" action="${adminPath}">
        <label>Username<input name="username" autocomplete="username" maxlength="80" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" maxlength="256" required></label>
        <button type="submit">Sign in</button>
      </form>
    </div>
  </main>`, { status, headers });
}

function unavailable() {
  return layout("Admin unavailable", `<main class="main login"><h1>Admin unavailable</h1>
    <p class="hint">Try again in a few minutes.</p></main>`, { status: 503 });
}

function sessionCookie(value, maxAge) {
  return `${cookieName}=${value}; Path=${adminPath}; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Strict`;
}

function redirect(cookie) {
  return new Response(null, {
    status: 303,
    headers: {
      Location: adminPath,
      "Cache-Control": "private, no-store, max-age=0",
      "Set-Cookie": cookie,
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function sessionMessage(payload) {
  return encoder.encode(`admin-session:${payload}`);
}

async function createSession(key) {
  const expiry = Math.floor(Date.now() / 1000) + sessionAge;
  const nonce = encodeBase64(crypto.getRandomValues(new Uint8Array(16)));
  const payload = `v1.${expiry}.${nonce}`;
  const digest = await crypto.subtle.sign("HMAC", key, sessionMessage(payload));
  return `${payload}.${encodeBase64(digest)}`;
}

async function validSession(request, key) {
  const token = request.headers.get("Cookie")?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  const match = /^v1\.(\d{1,13})\.([\w-]{22})\.([\w-]{43})$/.exec(token ?? "");
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return false;

  const signature = decodeBase64(match[3]);
  if (encodeBase64(signature) !== match[3]) return false;
  const signedPayload = `v1.${match[1]}.${match[2]}`;
  return crypto.subtle.verify("HMAC", key, signature, sessionMessage(signedPayload));
}

async function checkCredentials(username, password, expectedPassword) {
  const [givenUser, givenPassword, expectedUser, storedPassword] = await Promise.all(
    [username, password, adminUsername, expectedPassword].map(async (value) =>
      new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
    ),
  );
  let difference = 0;
  for (let index = 0; index < givenUser.length; index += 1) {
    difference |= (givenUser[index] ^ expectedUser[index]) | (givenPassword[index] ^ storedPassword[index]);
  }
  return difference === 0;
}

function isSameOrigin(request, url) {
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");

  if (origin !== null && origin !== url.origin) return false;
  if (fetchSite !== null && fetchSite !== "same-origin") return false;
  return origin === url.origin || fetchSite === "same-origin";
}

async function readCredentials(request) {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  const limit = 4096;
  if (contentType !== "application/x-www-form-urlencoded" || Number(request.headers.get("Content-Length")) > limit) {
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
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }

    const form = new URLSearchParams(body + decoder.decode());
    const username = form.get("username");
    const password = form.get("password");
    return username && username.length <= 80 && password && password.length <= 256
      ? { username, password }
      : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function signIn(request, env, key) {
  const credentials = await readCredentials(request);
  if (!credentials) {
    return loginPage({ message: "Enter your username and password.", status: 400 });
  }

  // Cloudflare supplies this header. Share a throttle bucket when it is absent.
  const ip = request.headers.get("CF-Connecting-IP")?.slice(0, 64) || "unknown";
  const clientKey = encodeBase64(await crypto.subtle.sign("HMAC", key, encoder.encode(`admin-limit:${ip}`)));
  const now = Date.now();
  const limit = await env.DB.prepare(updateLoginLimit)
    .bind(clientKey, now + loginWindow, now, loginAttempts + 1).first();

  if (!limit) return unavailable();
  if (limit.attempts > loginAttempts) {
    const retryAfter = Math.max(1, Math.ceil((limit.expires_at - now) / 1000));
    return loginPage({
      message: "Too many sign-in attempts. Try again in a few minutes.",
      status: 429,
      headers: { "Retry-After": String(retryAfter) },
    });
  }

  if (!await checkCredentials(credentials.username, credentials.password, env.ADMIN_PASSWORD)) {
    return loginPage({ message: "Incorrect username or password.", status: 401 });
  }

  await env.DB.prepare("DELETE FROM admin_login_limits WHERE client_key = ? OR expires_at <= ?")
    .bind(clientKey, now).run();

  return redirect(sessionCookie(await createSession(key), sessionAge));
}

async function ticketRow(ticket, secret) {
  const details = ticket.details && await decryptTicketDetails(ticket.details, secret).catch(() => null);
  const name = details ? escapeHtml(details.name) : '<span class="unavailable">Unavailable</span>';
  const phone = details ? `<bdi>${escapeHtml(details.phone)}</bdi>` : '<span class="unavailable">Unavailable</span>';
  const date = new Date(ticket.issued_at);
  const time = Number.isFinite(date.getTime())
    ? `<time datetime="${date.toISOString()}">${escapeHtml(dateFormat.format(date))}</time>`
    : "Unavailable";

  return `<tr><th scope="row">#${escapeHtml(String(ticket.id).padStart(3, "0"))}</th>
    <td class="name"><bdi>${name}</bdi></td><td class="phone">${phone}</td><td>${time}</td>
    <td><details class="clear-token">
      <summary>Clear token<span class="visually-hidden"> for ticket #${ticket.id}</span></summary>
      <form method="post" action="/admin/clear">
        <input type="hidden" name="ticket" value="${ticket.id}">
        <small>The holder can get a new ticket.</small>
        <button type="submit">Confirm clear</button>
      </form>
    </details></td></tr>`;
}

async function dashboard(env, url, message = "") {
  const rawPage = url.searchParams.get("page") ?? "";
  const page = /^[1-9]\d{0,8}$/.test(rawPage) ? Number(rawPage) : 1;
  const { results } = await env.DB.prepare(readTickets)
    .bind(pageSize + 1, (page - 1) * pageSize).all();
  const hasNext = results.length > pageSize;
  const rows = await Promise.all(results.slice(0, pageSize).map((row) => ticketRow(row, env.TICKET_DETAILS_SECRET)));

  const table = rows.length ? `<div class="scroll" tabindex="0" role="region" aria-labelledby="ticket-heading">
    <table>
      <thead><tr><th scope="col">Ticket</th><th scope="col">Name</th><th scope="col">Phone</th><th scope="col">Date (Bahrain time)</th><th scope="col">Actions</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>
  </div>` : '<p class="hint">No tickets on this page.</p>';
  const previous = page > 1 ? `<a class="button" href="${adminPath}?page=${page - 1}">Previous</a>` : "";
  const next = hasNext ? `<a class="button" href="${adminPath}?page=${page + 1}">Next</a>` : "";
  const pagination = previous || next ? `<nav class="pagination" aria-label="Ticket pages">
    ${previous}<span>Page ${page}</span>${next}
  </nav>` : "";

  const feedback = message || (url.searchParams.get("cleared") === "1" ? "Token cleared. The holder can check in again." : "");
  return layout("Ticket administration", `<main class="main">
    <h1>Ticket administration</h1>
    <section class="panel admin-section" aria-labelledby="redeem-heading">
      <h2 id="redeem-heading">Redeem a prize</h2>
      <form method="post" action="/admin/redeem" class="credentials">
        <video id="scan-preview" width="240" autoplay muted playsinline hidden></video>
        <span role="status" id="scan-feedback"></span>
        <label for="barcode">Prize barcode</label>
        <div class="scan-actions">
          <input id="barcode" name="barcode" inputmode="numeric" pattern="[0-9]{13}" maxlength="13" required>
          <button type="submit">Redeem prize</button>
          <button type="button" id="scan-camera">Scan with camera</button>
        </div>
      </form>
    </section>
    <section class="admin-section" aria-labelledby="ticket-heading">
      <h2 id="ticket-heading">Tickets</h2>
      ${feedback ? `<p role="status">${feedback}</p>` : ""}
      ${table}${pagination}
    </section>
  </main>`, { signedIn: true });
}

export async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const logout = url.pathname === logoutPath;
  const method = request.method;

  if (method !== "POST" && (method !== "GET" || logout)) {
    return layout("Method not allowed", '<main class="main login"><h1>Method not allowed</h1></main>', {
      status: 405,
      headers: { Allow: logout ? "POST" : "GET, POST" },
    });
  }

  if (method === "POST" && !isSameOrigin(request, url)) {
    return layout("Request blocked", '<main class="main login"><h1>Request blocked</h1></main>', { status: 403 });
  }

  if (logout) return redirect(sessionCookie("", 0));
  if (!env.DB || !env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) return unavailable();

  try {
    const key = await hmacKey(env.ADMIN_SESSION_SECRET);
    if (url.pathname === "/admin/clear") {
      if (method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      if (!await validSession(request, key)) return loginPage();
      const ticket = (await request.formData()).get("ticket");
      if (typeof ticket !== "string" || !/^[1-9]\d*$/.test(ticket) || !Number.isSafeInteger(Number(ticket))) {
        return dashboard(env, url, "Choose a ticket to clear.");
      }
      const cleared = await env.DB.prepare(`
        UPDATE tickets SET cleared_at = ?, phone_key = 'cleared:' || id
        WHERE id = ? AND cleared_at IS NULL
        RETURNING id
      `).bind(Date.now(), Number(ticket)).first();
      return new Response(null, {
        status: 303,
        headers: { Location: cleared ? "/admin?cleared=1" : "/admin", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/admin/redeem") {
      if (!await validSession(request, key)) return loginPage();
      if (method !== "POST") return dashboard(env,url);
      const code = (await request.formData()).get("barcode");
      if (typeof code !== "string" || !/^\d{13}$/.test(code)) return dashboard(env,url,"Scan a 13-digit ticket barcode.");
      const now = Date.now();
      const result = await env.DB.prepare("UPDATE prizes SET redeemed_at=? WHERE barcode=? AND redeemed_at IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE issued_at > ? AND cleared_at IS NULL) RETURNING ticket_id").bind(now,code,now-43200000).first();
      return dashboard(env,url,result ? "Prize awarded to ticket #" + result.ticket_id : "Already redeemed, expired, or unknown barcode.");
    }
    if (method === "POST") return await signIn(request, env, key);
    if (!await validSession(request, key)) return loginPage();
    return await dashboard(env, url);
  } catch {
    return unavailable();
  }
}
