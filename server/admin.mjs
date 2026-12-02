import { maxQuestions, maxWinners, publishQuiz, questionTypes } from "./questions.mjs";
import { decryptTicketDetails } from "./ticket-details.mjs";

const undoWindow = 5000;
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
  SELECT tickets.id, tickets.issued_at, tickets.details, prizes.redeemed_at
  FROM tickets
  LEFT JOIN prizes ON prizes.ticket_id = tickets.id
  WHERE cleared_at IS NULL
  ORDER BY tickets.id DESC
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
  .questions-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1rem;margin-top:1rem}
  .questions-grid h2{font-size:1.15rem;margin:0 0 1rem}
  .questions-grid select,.questions-grid textarea{font:inherit;width:100%;padding:.65rem .75rem;border:1px solid #526063;border-radius:.5rem;background:#11191c;color:#f1f6f4}
  .questions-grid textarea{min-height:5rem;resize:vertical}
  .quiz-settings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem}
  .quiz-question[hidden]{display:none}
  .question-results .race-winners{margin:.5rem 0 0;padding-left:1.5rem}
  .question-results .race-winners li{padding:.2rem 0;border:0}
  .quiz-question{margin:0;padding:.8rem;border:1px solid var(--border);border-radius:.55rem}
  .quiz-question legend{font-weight:700;color:var(--teal)}
  .quiz-question [hidden]{display:none}
  .quiz-question [data-yes-no]:not([hidden]){display:flex;gap:.5rem;border:0;padding:0;margin:0}
  .quiz-question [data-yes-no] label{display:block;cursor:pointer}
  .quiz-question [data-yes-no] input{position:absolute;opacity:0;width:1px;min-height:0}
  .quiz-question [data-yes-no] span{display:block;padding:.55rem 1rem;border:1px solid var(--border);border-radius:.5rem}
  .quiz-question [data-yes-no] input:checked + span{background:#23554d;border-color:var(--teal);color:#fff}
  .quiz-question [data-yes-no] input:focus-visible + span{outline:2px solid var(--teal);outline-offset:2px}
  .choice-fields{margin:0;padding:.75rem;border:1px solid var(--border);border-radius:.55rem}
  .choice-fields:not([hidden]){display:grid;gap:.65rem}
  .question-results{padding:0;margin:0;list-style:none;display:grid;gap:.8rem}
  .question-results li{padding-bottom:.75rem;border-bottom:1px solid var(--border);overflow-wrap:anywhere}
  .question-results span{display:block;margin-top:.3rem;color:var(--teal)}
  @media(max-width:42rem){.questions-grid{grid-template-columns:1fr}}
  .admin-tabs{display:flex;gap:.4rem;border-bottom:1px solid var(--border);margin:0 0 1rem}
  .admin-tabs a{padding:.75rem .95rem;text-decoration:none;color:var(--muted);border-bottom:2px solid transparent}
  .admin-tabs [aria-current="page"]{border-color:var(--teal);color:var(--teal);font-weight:650}
  .ticket-list{display:grid;gap:.65rem}
  .ticket-card{border:1px solid var(--border);border-radius:.75rem;background:#1b2326}
  .ticket-card summary{cursor:pointer;list-style:none;display:grid;grid-template-columns:minmax(0,1fr) minmax(8rem,.55fr) auto auto;align-items:center;gap:.7rem;padding:.85rem 1rem;min-height:3.5rem}
  .ticket-card summary::-webkit-details-marker{display:none}
  .ticket-card summary::after{content:"";width:.5rem;height:.5rem;border:solid var(--muted);border-width:0 2px 2px 0;transform:rotate(45deg);margin:.15rem}
  .ticket-card[open] summary::after{transform:rotate(225deg)}
  .ticket-number{color:var(--teal);font-weight:700}
  .ticket-details{display:flex;gap:1rem;flex-wrap:wrap;justify-content:space-between;align-items:end;padding:1rem;border-top:1px solid var(--border)}
  .ticket-details dl{margin:0;display:flex;gap:.75rem 1.5rem;flex-wrap:wrap}
  .ticket-details dt,.ticket-details small{color:var(--muted);font-size:.85rem}
  .ticket-details dd{margin:.15rem 0 0}
  .clear-token{display:grid;gap:.4rem}
  .clear-token button{position:relative;isolation:isolate;overflow:hidden;touch-action:none;user-select:none;border-color:#a25d54;background:#492b2a;color:#ffc8af}
  .undo-notice{display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-bottom:1rem;padding:.5rem .55rem .5rem 1rem;background:#1b2c29;border:1px solid #456860;border-radius:.75rem}
  .undo-status{display:flex;align-items:center;gap:.6rem}
  .undo-status b{color:#8de1c5}
  .undo-button{position:relative;overflow:hidden;isolation:isolate;min-width:6rem}
  .undo-button__progress{position:absolute;inset:0;background:#47766f;transform-origin:left;pointer-events:none}
  .undo-button__label{position:relative}
  .hold-label{position:relative}
  .clear-token button::before{content:"";position:absolute;inset:0;background:#9f3e36;transform:scaleX(0);transform-origin:left;transition:transform .18s ease-out}
  .clear-token button[data-holding]::before{transform:scaleX(1);transition:transform 1.6s linear}
  @media(prefers-reduced-motion:reduce){.clear-token button::before,.clear-token button[data-holding]::before{transition:none}}
  @media(max-width:36rem){.ticket-card summary{grid-template-columns:minmax(0,1fr) auto auto;gap:.2rem .65rem}.ticket-card .phone{grid-row:2;grid-column:1}.ticket-card summary::after{grid-row:1;grid-column:3}}
  .credentials{display:grid;gap:1rem}
  label{display:grid;gap:.35rem;color:#dce1df;font-size:.9375rem;font-weight:550}
  input{width:100%;min-height:2.8rem;background:#11191c;color:#f1f6f4;border:1px solid #526063;border-radius:.5rem;padding:.4rem .75rem}
  .error{margin:0 0 1rem;color:#ffb8af;line-height:1.5}
  .hint{color:var(--muted);margin:0 0 1rem}
  time,.phone,.ticket-number{font-variant-numeric:tabular-nums}
  .phone{white-space:nowrap;color:var(--muted)}
  .name{overflow-wrap:anywhere}
  .unavailable,.pagination span{color:var(--muted)}
  .pagination{display:flex;justify-content:flex-end;align-items:center;gap:.8rem;flex-wrap:wrap;margin-top:1rem}
  @media(max-width:34rem){.pagination{justify-content:flex-start}}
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

function layout(title, body, { signedIn = false, scanner = false, questions = false, status = 200, headers } = {}) {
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
    ${signedIn ? (questions ? '<script defer src="/admin-questions.js"></script>' : scanner ? '<script defer src="/admin-scanner.js"></script>' : '<script defer src="/admin-clear.js"></script>') : ""}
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

  const number = String(ticket.id).padStart(3, "0");
  const state = ticket.redeemed_at ? "Prize redeemed" : ticket.issued_at > Date.now() - 43200000 ? "Active" : "Expired";

  return `<details class="ticket-card">
    <summary>
      <strong class="name"><bdi>${name}</bdi></strong>
      <span class="phone">${phone}</span>
      <span class="ticket-number">#${number}</span>
    </summary>
    <div class="ticket-details">
      <dl>
        <div><dt>Issued (Bahrain time)</dt><dd>${time}</dd></div>
        <div><dt>Status</dt><dd>${state}</dd></div>
      </dl>
      <form method="post" action="/admin/clear" class="clear-token">
        <input type="hidden" name="ticket" value="${ticket.id}">
        <small>The holder can get a new ticket.</small>
        <button type="button" data-hold-clear aria-label="Hold to clear ticket #${number}"><span class="hold-label">Hold to clear</span></button>
        <noscript><button type="submit"><span class="hold-label">Clear token</span></button></noscript>
      </form>
    </div>
  </details>`;
}

async function dashboard(env, url, message = "") {
  const redeem = url.pathname === "/admin/redeem";
  const questions = url.pathname === "/admin/questions";
  const navigation = `<nav class="admin-tabs" aria-label="Administration">
    <a href="/admin/questions"${questions ? ' aria-current="page"' : ""}>Questions</a>
    <a href="/admin"${redeem || questions ? "" : ' aria-current="page"'}>Tickets</a>
    <a href="/admin/redeem"${redeem ? ' aria-current="page"' : ""}>Redeem prize</a>
  </nav>`;
  const heading = `<h1>Ticket administration</h1>${navigation}`;

  if (questions) {
    const { results } = await env.DB.prepare(`
      SELECT 'Quiz #' || quiz_rounds.id AS prompt, quiz_rounds.ends_at,
        quiz_rounds.winner_ticket_id, tickets.details, quiz_rounds.questions AS queue, quiz_rounds.winner_limit,
        (SELECT json_group_array(json_object('ticket', winner.ticket_id, 'place', winner.place, 'details', winner.details))
          FROM (
            SELECT quiz_race_winners.ticket_id, quiz_race_winners.place, winners.details
            FROM quiz_race_winners LEFT JOIN tickets AS winners ON winners.id = quiz_race_winners.ticket_id
            WHERE quiz_race_winners.round_id = quiz_rounds.id ORDER BY quiz_race_winners.place
          ) AS winner) AS race_winners, quiz_rounds.starts_at AS sort_time
      FROM quiz_rounds LEFT JOIN tickets ON tickets.id = quiz_rounds.winner_ticket_id
      UNION ALL
      SELECT questions.prompt, questions.ends_at, questions.winner_ticket_id, tickets.details, NULL, NULL, NULL, questions.ends_at
      FROM questions LEFT JOIN tickets ON tickets.id = questions.winner_ticket_id
      ORDER BY sort_time DESC LIMIT 20
    `).all();
    const now = Date.now();
    const history = await Promise.all(results.map(async row => {
      if (row.winner_limit !== null) {
        const winners = JSON.parse(row.race_winners);
        const names = await Promise.all(winners.map(async winner => {
          const details = await decryptTicketDetails(winner.details, env.TICKET_DETAILS_SECRET);
          return `<li>${escapeHtml(details?.name || "Ticket #" + winner.ticket)}</li>`;
        }));
        const state = winners.length >= row.winner_limit || row.ends_at <= now ? "Completed" : "Live";
        return `<li><strong>${escapeHtml(row.prompt)}</strong>
          <span>${state} · ${winners.length} of ${row.winner_limit} winners</span>
          ${names.length ? `<ol class="race-winners">${names.join("")}</ol>` : ""}
        </li>`;
      }
      const winner = row.winner_ticket_id && await decryptTicketDetails(row.details, env.TICKET_DETAILS_SECRET);
      const queue = row.queue ? JSON.parse(row.queue) : null;
      const elapsed = queue ? queue.at(-1).offset - (row.ends_at - now) : 0;
      const result = row.winner_ticket_id ? `Winner: ${winner?.name || "Ticket #" + row.winner_ticket_id}` :
        row.ends_at <= now ? "Closed · no winner" : row.queue
          ? `Question ${queue.filter(question => question.offset <= elapsed).length + 1} of 5 is live`
          : "Waiting for the first correct answer";
      return `<li><strong>${escapeHtml(row.prompt)}</strong><span>${escapeHtml(result)}</span></li>`;
    }));
    const questionFields = Array.from({length: maxQuestions}, (_, index) => {
      const number = index + 1;
      const prefix = `q${number}-`;
      return `<fieldset class="quiz-question credentials" data-quiz-question${number > 5 ? " hidden disabled" : ""}>
        <legend data-question-legend>Question ${number} of 5</legend>
        <label>Question<textarea name="${prefix}prompt" maxlength="240" required></textarea></label>
        <label>Answer type<select data-question-kind name="${prefix}kind">${Object.entries(questionTypes).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
        <label data-written-answer>Correct answer<input name="${prefix}answer" maxlength="160" required></label>
        <fieldset data-yes-no hidden disabled>
          <legend>Correct answer</legend>
          <label><input type="radio" name="${prefix}answer" value="yes" required><span>Yes</span></label>
          <label><input type="radio" name="${prefix}answer" value="no" required><span>No</span></label>
        </fieldset>
        <fieldset data-choice-fields class="choice-fields" hidden disabled>
          <legend>Answer options</legend>
          ${["A", "B", "C", "D"].map((letter, i) => `<label>Option ${letter}${i > 1 ? " (optional)" : ""}
            <input name="${prefix}option-${i + 1}" maxlength="120"${i < 2 ? " required" : ""}>
          </label>`).join("")}
          <label>Correct option
            <select name="${prefix}correct-option" required>
              <option value="">Choose the correct option</option>
              ${["A", "B", "C", "D"].map((letter, i) => `<option value="${i + 1}">${letter}</option>`).join("")}
            </select>
          </label>
        </fieldset>
        <label>Time limit in seconds<input name="${prefix}seconds" type="number" min="5" max="600" value="30" required></label>
      </fieldset>`;
    }).join("");
    return layout("Questions", `<main class="main">${heading}
      ${message || url.searchParams.get("published") === "1" ? `<p role="status">${message || "Quiz published."}</p>` : ""}
      <div class="questions-grid">
        <section class="panel" aria-labelledby="new-question">
          <h2 id="new-question">New quiz race</h2>
          <form method="post" action="/admin/questions" class="credentials">
            <div class="quiz-settings">
              <label>Number of questions<select name="question-count">${Array.from({length: maxQuestions}, (_, i) =>
                `<option value="${i + 1}"${i === 4 ? " selected" : ""}>${i + 1}</option>`).join("")}</select></label>
              <label>Number of winners<input name="winner-count" type="number" min="1" max="${maxWinners}" value="1" required></label>
            </div>
            ${questionFields}
            <button type="submit">Publish quiz</button>
          </form>
        </section>
        <section class="panel" aria-labelledby="question-results-heading">
          <h2 id="question-results-heading">Results</h2>
          <div id="question-results" aria-live="polite">${history.length ? `<ul class="question-results">${history.join("")}</ul>` : "<p>No questions published yet.</p>"}</div>
        </section>
      </div>
    </main>`, { signedIn: true, questions: true });
  }

  if (redeem) {
    return layout("Redeem prize", `<main class="main">${heading}
      <section class="panel admin-section" aria-label="Redeem a prize">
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
        ${message ? `<p role="status">${message}</p>` : ""}
      </section>
    </main>`, { signedIn: true, scanner: true });
  }

  const rawPage = url.searchParams.get("page") ?? "";
  const page = /^[1-9]\d{0,8}$/.test(rawPage) ? Number(rawPage) : 1;
  const { results } = await env.DB.prepare(readTickets)
    .bind(pageSize + 1, (page - 1) * pageSize).all();
  const rows = await Promise.all(results.slice(0, pageSize).map((row) => ticketRow(row, env.TICKET_DETAILS_SECRET)));
  const previous = page > 1 ? `<a class="button" href="${adminPath}?page=${page - 1}">Previous</a>` : "";
  const next = results.length > pageSize ? `<a class="button" href="${adminPath}?page=${page + 1}">Next</a>` : "";
  const pagination = previous || next ? `<nav class="pagination" aria-label="Ticket pages">
    ${previous}<span>Page ${page}</span>${next}
  </nav>` : "";
  const clearedId = Number(url.searchParams.get("cleared"));
  const pending = Number.isSafeInteger(clearedId) && clearedId > 0
    ? await env.DB.prepare("SELECT id, cleared_at FROM tickets WHERE id = ? AND cleared_at IS NOT NULL").bind(clearedId).first()
    : null;
  const remaining = pending ? Math.max(0, pending.cleared_at - Date.now()) : 0;
  const notice = remaining > 0 ? `<div class="undo-notice" data-undo-remaining="${remaining}">
    <span class="undo-status" role="status"><b aria-hidden="true">✓</b><span data-clear-status>Token cleared</span></span>
    <form method="post" action="/admin/undo-clear">
      <input type="hidden" name="ticket" value="${pending.id}">
      <input type="hidden" name="deadline" value="${pending.cleared_at}">
      <button class="undo-button" type="submit">
        <span class="undo-button__progress" aria-hidden="true"></span>
        <span class="undo-button__label"><span aria-hidden="true">↶ </span>Undo</span>
      </button>
    </form>
  </div>` : "";
  const feedback = message || (url.searchParams.has("restored") ? "Token restored." :
    url.searchParams.has("expired") ? "The undo window has expired." :
    pending && remaining === 0 ? "Token cleared. The holder can check in again." : "");

  return layout("Tickets", `<main class="main">${heading}
    ${notice}
    ${feedback ? `<p role="status">${feedback}</p>` : ""}
    ${rows.length ? `<div class="ticket-list">${rows.join("")}</div>` : '<p class="hint">No tickets on this page.</p>'}
    ${pagination}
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
    if (url.pathname === "/admin/questions") {
      if (!await validSession(request, key)) return loginPage();
      if (method === "GET") return await dashboard(env, url);
      if (await publishQuiz(env.DB, await request.formData())) {
        return new Response(null, {status: 303, headers: {Location: "/admin/questions?published=1", "Cache-Control": "no-store"}});
      }
      return await dashboard(env, url, "Check the quiz settings, answers, and time limits. Wait for any live round to finish before publishing.");
    }
    if (url.pathname === "/admin/undo-clear") {
      if (method !== "POST") return new Response(null, {status: 405, headers: {Allow: "POST"}});
      if (!await validSession(request, key)) return loginPage();
      const form = await request.formData();
      const ticket = Number(form.get("ticket"));
      const deadline = Number(form.get("deadline"));
      const restored = Number.isSafeInteger(ticket) && ticket > 0 && Number.isSafeInteger(deadline) &&
        await env.DB.prepare(`
          UPDATE tickets SET cleared_at = NULL
          WHERE id = ? AND cleared_at = ? AND cleared_at > ?
          RETURNING id
        `).bind(ticket, deadline, Date.now()).first();
      return new Response(null, {
        status: 303,
        headers: {Location: restored ? "/admin?restored=1" : "/admin?expired=1", "Cache-Control": "no-store"},
      });
    }
    if (url.pathname === "/admin/clear") {
      if (method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      if (!await validSession(request, key)) return loginPage();
      const ticket = (await request.formData()).get("ticket");
      if (typeof ticket !== "string" || !/^[1-9]\d*$/.test(ticket) || !Number.isSafeInteger(Number(ticket))) {
        return dashboard(env, url, "Choose a ticket to clear.");
      }
      const cleared = await env.DB.prepare(`
        UPDATE tickets SET cleared_at = ?
        WHERE id = ? AND cleared_at IS NULL
        RETURNING id
      `).bind(Date.now() + undoWindow, Number(ticket)).first();
      return new Response(null, {
        status: 303,
        headers: { Location: cleared ? `/admin?cleared=${cleared.id}` : "/admin", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname === "/admin/redeem") {
      if (!await validSession(request, key)) return loginPage();
      if (method !== "POST") return dashboard(env,url);
      const code = (await request.formData()).get("barcode");
      if (typeof code !== "string" || !/^\d{13}$/.test(code)) return dashboard(env,url,"Scan a 13-digit ticket barcode.");
      const now = Date.now();
      const result = await env.DB.prepare("UPDATE prizes SET redeemed_at=? WHERE barcode=? AND redeemed_at IS NULL AND ticket_id IN (SELECT id FROM tickets WHERE issued_at > ? AND (cleared_at IS NULL OR cleared_at > ?)) RETURNING ticket_id").bind(now,code,now-43200000,now).first();
      return dashboard(env,url,result ? "Prize awarded to ticket #" + result.ticket_id : "Already redeemed, expired, or unknown barcode.");
    }
    if (method === "POST") return await signIn(request, env, key);
    if (!await validSession(request, key)) return loginPage();
    return await dashboard(env, url);
  } catch {
    return unavailable();
  }
}
