import { decryptTicketDetails } from "./ticket-details.mjs";

export const lifetime = 12 * 60 * 60 * 1000;
export const activeTicket = "SELECT * FROM tickets WHERE request_id = ? AND issued_at > ? AND (cleared_at IS NULL OR cleared_at > ?) ORDER BY id DESC LIMIT 1";

export function browserToken(request) {
  return request.headers.get("Cookie")?.match(/(?:^|; )ticket_holder=([a-f0-9-]{36})(?:;|$)/)?.[1];
}

function barcode() {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n % 10);
  const checksum = digits.reduce((total, n, i) => total + n * (i % 2 ? 3 : 1), 0);
  return digits.join("") + (10 - checksum % 10) % 10;
}

export async function ticketStatus(request, env) {
  const token = browserToken(request) || request.headers.get("X-Ticket-Session");
  const headers = { "Cache-Control": "no-store" };
  if (!token) return Response.json(null, { headers });
  const now = Date.now();
  const ticket = await env.DB.prepare(activeTicket).bind(token, now - lifetime, now).first();
  if (!ticket) return Response.json(null, { headers });
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await env.DB.prepare("INSERT OR IGNORE INTO prizes(ticket_id, barcode) VALUES (?, ?)").bind(ticket.id, barcode()).run();
    const prize = await env.DB.prepare("SELECT barcode, redeemed_at FROM prizes WHERE ticket_id=?").bind(ticket.id).first();
    if (!prize) continue;
    const details = await decryptTicketDetails(ticket.details, env.TICKET_DETAILS_SECRET);
    const seconds = Math.ceil((ticket.issued_at + lifetime - Date.now()) / 1000);
    return Response.json({number:ticket.id, name:details?.name || "Ticket holder", issuedAt:ticket.issued_at, barcode:prize.barcode, won:Boolean(prize.redeemed_at)}, {headers:{...headers, "Set-Cookie":cookie(token,seconds)}});
  }
  return new Response(null,{status:503,headers});
}

export function cookie(token,seconds) {
  return `ticket_holder=${token}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Strict`;
}
