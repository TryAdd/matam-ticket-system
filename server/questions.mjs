import { activeTicket, browserToken, lifetime } from "./prize.mjs";

export const questionTypes = { text: "Short text", number: "Number", yesno: "Yes or no", choice: "Multiple choice" };

function normalizedAnswer(kind, answer) {
  if (typeof answer !== "string" || answer.length > 160) return null;
  const text = answer.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  if (!text) return null;
  if (kind === "yesno") return ["yes", "no"].includes(text) ? text : null;
  if (kind !== "number") return text;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? String(number) : null;
}

export async function publishQuestion(db, form) {
  const prompt = form.get("prompt");
  const kind = form.get("kind");
  const seconds = Number(form.get("seconds"));
  const options = kind === "choice"
    ? Array.from({ length: 4 }, (_, i) => String(form.get(`option-${i + 1}`) ?? "").trim())
    : null;
  const answer = kind === "choice" ? form.get("correct-option") : normalizedAnswer(kind, form.get("answer"));
  if (options) {
    while (options.length && !options.at(-1)) options.pop();
    if (options.length < 2 || options.some(option => !option || option.length > 120) ||
        new Set(options.map(option => normalizedAnswer("text", option))).size !== options.length ||
        !/^[1-4]$/.test(answer ?? "") || Number(answer) > options.length) return false;
  }
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 240 ||
      !Object.hasOwn(questionTypes, kind) || !answer || !Number.isInteger(seconds) || seconds < 5 || seconds > 600) {
    return false;
  }
  const now = Date.now();
  const result = await db.prepare(`
    INSERT INTO questions (prompt, kind, correct_answer, ends_at, options)
    SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM questions WHERE ends_at > ? AND winner_ticket_id IS NULL
    )
    RETURNING id
  `).bind(prompt.trim(), kind, answer, now + seconds * 1000, options ? JSON.stringify(options) : null, now).first();
  return Boolean(result);
}

export async function handleQuestion(request, env, readJson) {
  const json = (value, status = 200) => Response.json(value, {status, headers: {"Cache-Control": "no-store"}});
  const url = new URL(request.url);
  const submitting = request.method === "POST";
  if (!submitting && request.method !== "GET") return json({error: "method_not_allowed"}, 405);
  if (submitting && request.headers.get("Origin") !== url.origin) return json({error: "forbidden"}, 403);

  const token = browserToken(request) || request.headers.get("X-Ticket-Session");
  if (!token) return json(null, submitting ? 401 : 200);
  const lookupTime = Date.now();
  const ticket = await env.DB.prepare(activeTicket).bind(token, lookupTime - lifetime, lookupTime).first();
  if (!ticket) return json(null, submitting ? 401 : 200);

  const current = await env.DB.prepare(`
    SELECT id, prompt, kind, ends_at, options, winner_ticket_id FROM questions ORDER BY id DESC LIMIT 1
  `).first();
  const options = current?.options ? JSON.parse(current.options) : [];
  if (!submitting) {
    return json(current && {
      id: current.id, prompt: current.prompt, kind: current.kind, options, endsAt: current.ends_at,
      remaining: Math.max(0, current.ends_at - Date.now()),
      status: current.winner_ticket_id === ticket.id ? "won" : current.winner_ticket_id ? "closed" :
        current.ends_at <= Date.now() ? "expired" : "open",
    });
  }

  const body = await readJson(request);
  const now = Date.now();
  if (!current || current.id !== body?.id || current.ends_at <= now || current.winner_ticket_id) {
    return json({status: "closed"}, 409);
  }
  const answer = current.kind === "choice"
    ? (typeof body.answer === "string" && /^[1-4]$/.test(body.answer) && Number(body.answer) <= options.length ? body.answer : null)
    : normalizedAnswer(current.kind, body.answer);
  if (answer === null) return json({status: "invalid"}, 400);

  const winner = await env.DB.prepare(`
    UPDATE questions SET winner_ticket_id = ?1, won_at = ?2
    WHERE id = ?3 AND id = (SELECT MAX(id) FROM questions) AND ends_at > ?2
      AND winner_ticket_id IS NULL AND correct_answer = ?4
      AND EXISTS (SELECT 1 FROM tickets WHERE id = ?1 AND (cleared_at IS NULL OR cleared_at > ?2) AND issued_at > ?5)
    RETURNING id
  `).bind(ticket.id, now, current.id, answer, now - lifetime).first();
  if (winner) return json({status: "won"});

  const outcome = await env.DB.prepare("SELECT winner_ticket_id, ends_at FROM questions WHERE id = ?")
    .bind(current.id).first();
  return json({status: outcome?.winner_ticket_id === ticket.id ? "won" :
    !outcome || outcome.winner_ticket_id || outcome.ends_at <= Date.now() ? "closed" : "incorrect"});
}
