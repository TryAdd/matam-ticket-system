export type Ticket = {
  number: number;
  name: string;
  issuedAt: Date;
};

export const sessionKey = "counter-ticket:active-ticket:v2";
export const ticketSessionDuration = 12 * 60 * 60 * 1000;
const clockSkewAllowance = 5 * 60 * 1000;

export function parseTicket(value: unknown): Ticket | null {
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
  if (
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    number < 1 ||
    typeof name !== "string" ||
    !name.trim() ||
    typeof issuedAt !== "number" ||
    !Number.isSafeInteger(issuedAt) ||
    issuedAt < 0 ||
    issuedAt > Date.now() + clockSkewAllowance
  ) {
    return null;
  }

  const date = new Date(issuedAt);
  return Number.isNaN(date.getTime()) ? null : { number, name, issuedAt: date };
}

export function readTicketSession(): Ticket | null {
  try {
    window.localStorage.removeItem("counter-ticket:active-ticket");
  } catch {
    // A browser may restrict storage access.
  }

  let stored: string | null;

  try {
    stored = window.localStorage.getItem(sessionKey);
  } catch {
    return null;
  }

  if (stored === null) return null;

  try {
    const ticket = parseTicket(JSON.parse(stored));
    if (ticket && ticket.issuedAt.getTime() + ticketSessionDuration > Date.now()) {
      return ticket;
    }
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
