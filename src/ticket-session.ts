export type Ticket = {
  number: number;
  name: string;
  issuedAt: Date;
};

export const sessionKey = "counter-ticket:active-ticket";
export const ticketSessionDuration = 12 * 60 * 60 * 1000;

function parseTicket(value: unknown): Ticket | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("number" in value) ||
    !("name" in value) ||
    !("issuedAt" in value)
  ) {
    return null;
  }

  const { number, name, issuedAt } = value;
  const now = Date.now();

  if (
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    number < 1 ||
    typeof name !== "string" ||
    !name.trim() ||
    typeof issuedAt !== "number" ||
    !Number.isSafeInteger(issuedAt) ||
    issuedAt > now ||
    issuedAt + ticketSessionDuration <= now
  ) {
    return null;
  }

  return { number, name, issuedAt: new Date(issuedAt) };
}

export function readTicketSession(): Ticket | null {
  let stored: string | null;

  try {
    stored = window.localStorage.getItem(sessionKey);
  } catch {
    return null;
  }

  if (stored === null) return null;

  try {
    const ticket = parseTicket(JSON.parse(stored));
    if (ticket) return ticket;
  } catch {
    // Remove unreadable values so the next visit starts with an empty session.
  }

  clearTicketSession();
  return null;
}

export function writeTicketSession({ number, name, issuedAt }: Ticket) {
  try {
    window.localStorage.setItem(
      sessionKey,
      JSON.stringify({ number, name, issuedAt: issuedAt.getTime() }),
    );
  } catch {
    // The active ticket remains available in memory if storage is unavailable.
  }
}

export function clearTicketSession() {
  try {
    window.localStorage.removeItem(sessionKey);
  } catch {
    // There is nothing to clear when browser storage is unavailable.
  }
}
