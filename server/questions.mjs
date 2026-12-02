import { activeTicket, browserToken, lifetime } from "./prize.mjs";

export const maxQuestions = 10;
export const maxWinners = 50;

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

function readQuestion(form) {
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
  return {prompt: prompt.trim(), kind, answer, seconds, options};
}

export async function publishQuiz(db, form) {
  const count = Number(form.get("question-count"));
  const winners = Number(form.get("winner-count"));
  if (!Number.isInteger(count) || count < 1 || count > maxQuestions ||
      !Number.isInteger(winners) || winners < 1 || winners > maxWinners) return false;
  const questions = [];
  let duration = 0;
  for (let number = 1; number <= count; number++) {
    const question = readQuestion({get: name => form.get(`q${number}-${name}`)});
    if (!question) return false;
    duration += question.seconds * 1000;
    questions.push({...question, offset: duration});
  }
  const now = Date.now();
  const result = await db.prepare(`
    INSERT INTO quiz_rounds (questions, starts_at, ends_at, winner_limit)
    SELECT ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM quiz_rounds AS round WHERE ends_at > ? AND winner_ticket_id IS NULL
        AND (winner_limit IS NULL OR
          (SELECT COUNT(*) FROM quiz_race_winners WHERE round_id = round.id) < winner_limit)
    ) AND NOT EXISTS (
      SELECT 1 FROM questions WHERE ends_at > ? AND winner_ticket_id IS NULL
    ) RETURNING id
  `).bind(JSON.stringify(questions), now, now + duration, winners, now, now).first();
  return Boolean(result);
}

function answerFor(kind, options, value) {
  if (kind !== "choice") return normalizedAnswer(kind, value);
  return typeof value === "string" && /^[1-4]$/.test(value) && Number(value) <= options.length ? value : null;
}

function raceQuestion(round, queue, index, startsAt, now, status, place) {
  const question = queue[index];
  const duration = question.seconds * 1000;
  const endsAt = Math.min(round.ends_at, startsAt + duration);
  return {
    id: `quiz-${round.id}-${index + 1}`,
    number: index + 1,
    total: queue.length,
    status,
    place,
    duration,
    endsAt,
    remaining: Math.max(0, endsAt - now),
    prompt: question.prompt,
    kind: question.kind,
    options: question.options ?? [],
  };
}

async function handleRace(db, round, ticket, request, readJson, json) {
  const submitting = request.method === "POST";
  const body = submitting ? await readJson(request) : null;
  const now = Date.now();
  const queue = JSON.parse(round.questions);
  const state = await db.prepare(`
    SELECT progress.correct_count, progress.step_count, progress.advanced_at, winner.place
    FROM (SELECT ?1 AS round_id, ?2 AS ticket_id) AS player
    LEFT JOIN quiz_progress AS progress USING (round_id, ticket_id)
    LEFT JOIN quiz_race_winners AS winner USING (round_id, ticket_id)
  `).bind(round.id, ticket.id).first();
  const correctCount = state.correct_count ?? 0;
  const savedStep = state.step_count ?? correctCount;
  let startsAt = state.advanced_at ?? round.starts_at;
  let index = Math.min(savedStep, queue.length - 1);
  let question = raceQuestion(round, queue, index, startsAt, now, "open", state.place);

  // Missed questions use the end of the previous timer as their start.
  // Reloading or leaving a tab in the background cannot extend a round.
  while (question.remaining === 0 && index + 1 < queue.length) {
    startsAt = question.endsAt;
    index++;
    question = raceQuestion(round, queue, index, startsAt, now, "open", state.place);
  }
  if (state.place) question.status = "won";
  else if (savedStep === queue.length) question.status = "finished";
  else if (question.remaining === 0) question.status = "expired";
  if (index > savedStep) question.previous = "skipped";

  if (!submitting) return json(question);
  if (question.status === "won") return json({status: "won", place: state.place});
  if (question.status !== "open") return json({status: question.status}, 409);
  if (body?.id !== question.id) return json({status: "advanced", next: question});
  const answer = answerFor(question.kind, question.options, body.answer);
  if (answer === null) return json({status: "invalid"}, 400);
  const correct = answer === queue[index].answer;

  const progress = db.prepare(`
    INSERT INTO quiz_progress (round_id, ticket_id, step_count, correct_count, advanced_at)
    SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (
      SELECT 1 FROM quiz_rounds WHERE id = ?1 AND id = (SELECT MAX(id) FROM quiz_rounds) AND ends_at > ?5
    ) AND EXISTS (
      SELECT 1 FROM tickets WHERE id = ?2 AND issued_at > ?6 AND (cleared_at IS NULL OR cleared_at > ?5)
    )
    ON CONFLICT(round_id, ticket_id) DO UPDATE SET step_count = excluded.step_count,
      correct_count = excluded.correct_count, advanced_at = excluded.advanced_at
    WHERE COALESCE(quiz_progress.step_count, quiz_progress.correct_count) = ?7
    RETURNING step_count
  `).bind(round.id, ticket.id, index + 1, correctCount + Number(correct), now, now - lifetime, savedStep);
  if (index + 1 < queue.length) {
    const saved = await progress.first();
    if (!saved) return json({status: "sync"}, 409);
    const next = raceQuestion(round, queue, index + 1, now, Date.now(), "open", null);
    return json({status: "advanced", next, correct});
  }

  // D1 runs the final answer and rank assignment in one transaction.
  const [saved, winner] = await db.batch([
    progress,
    db.prepare(`
      INSERT INTO quiz_race_winners (round_id, ticket_id, place)
      SELECT ?1, ?2, (SELECT COUNT(*) + 1 FROM quiz_race_winners WHERE round_id = ?1)
      WHERE EXISTS (SELECT 1 FROM quiz_progress WHERE round_id = ?1 AND ticket_id = ?2
        AND step_count = ?3 AND correct_count = ?3 AND advanced_at = ?5)
        AND (SELECT COUNT(*) FROM quiz_race_winners WHERE round_id = ?1) < ?4
      ON CONFLICT DO NOTHING
      RETURNING place
    `).bind(round.id, ticket.id, queue.length, round.winner_limit, now),
  ]);
  const place = winner.results[0]?.place;
  if (place) return json({status: "won", place});
  return saved.results.length ? json({status: "finished"}) : json({status: "sync"}, 409);
}

async function quizQuestion(db, round, ticket, request, readJson, json) {
  const submitting = request.method === "POST";
  const body = submitting ? await readJson(request) : null;
  const now = Date.now();
  const queue = JSON.parse(round.questions);
  const index = queue.findIndex(question => round.starts_at + question.offset > now);
  const number = index < 0 ? 5 : index + 1;
  const question = queue[number - 1];
  const id = `quiz-${round.id}-${number}`;
  const progress = await db.prepare("SELECT correct_count FROM quiz_progress WHERE round_id = ? AND ticket_id = ?")
    .bind(round.id, ticket.id).first();
  const count = progress?.correct_count ?? 0;
  const status = round.winner_ticket_id === ticket.id ? "won" : round.winner_ticket_id ? "closed" :
    index < 0 ? "expired" : count === number ? "answered" : "open";
  const endsAt = round.starts_at + question.offset;
  if (!submitting) return json({
    id, number, total: 5, status, endsAt, duration: question.seconds * 1000, remaining: Math.max(0, endsAt - now),
    prompt: question.prompt, kind: question.kind, options: question.options ?? [],
  });
  if (body?.id !== id || status === "closed" || status === "expired") return json({status: "closed"}, 409);
  if (status === "won" || status === "answered") return json({status});
  const answer = answerFor(question.kind, question.options ?? [], body.answer);
  if (answer === null) return json({status: "invalid"}, 400);
  if (answer !== question.answer) return json({status: "incorrect"});
  if (count !== number - 1) return json({status: "missed"});

  const saveProgress = db.prepare(`
    INSERT INTO quiz_progress (round_id, ticket_id, correct_count)
    SELECT ?1, ?2, ?3 WHERE EXISTS (
      SELECT 1 FROM quiz_rounds WHERE id = ?1 AND id = (SELECT MAX(id) FROM quiz_rounds)
        AND winner_ticket_id IS NULL AND ends_at > ?4
    ) AND ?5 > ?4 AND EXISTS (
      SELECT 1 FROM tickets WHERE id = ?2 AND issued_at > ?6 AND (cleared_at IS NULL OR cleared_at > ?4)
    )
    ON CONFLICT(round_id, ticket_id) DO UPDATE SET correct_count = excluded.correct_count
    WHERE quiz_progress.correct_count = excluded.correct_count - 1
    RETURNING correct_count
  `).bind(round.id, ticket.id, number, now, endsAt, now - lifetime);
  if (number < 5) {
    const saved = await saveProgress.first();
    return json({status: saved ? "answered" : "closed"});
  }
  const [, result] = await db.batch([
    saveProgress,
    db.prepare(`
      UPDATE quiz_rounds SET winner_ticket_id = ?2 WHERE id = ?1 AND winner_ticket_id IS NULL
        AND EXISTS (SELECT 1 FROM quiz_progress WHERE round_id = ?1 AND ticket_id = ?2 AND correct_count = 5)
      RETURNING id
    `).bind(round.id, ticket.id),
  ]);
  return json({status: result.results.length ? "won" : "closed"});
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

  const round = await env.DB.prepare("SELECT * FROM quiz_rounds ORDER BY id DESC LIMIT 1").first();
  if (round?.winner_limit != null) return handleRace(env.DB, round, ticket, request, readJson, json);
  if (round) return quizQuestion(env.DB, round, ticket, request, readJson, json);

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
  const answer = answerFor(current.kind, options, body.answer);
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
