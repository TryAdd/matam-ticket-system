import { useReducedMotion } from "motion/react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { receiptPrintDuration, type ReceiptPrinterStage } from "./receipt-printer";
import {
  clearTicketSession,
  readTicketSession,
  sessionKey,
  ticketSessionDuration,
  writeTicketSession,
} from "./ticket-session";

type TicketField = "name" | "phone";
type TicketErrors = Partial<Record<TicketField, string>>;

const counterKey = "counter-ticket:issued-count";
const processingDuration = 420;

function readText(data: FormData, name: TicketField) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function isValidPhone(phone: string) {
  const digits = phone.replace(/\D/g, "").length;
  const withoutParentheses = phone.replace(/\((\d+)\)/g, "$1");

  return (
    digits >= 7 &&
    digits <= 15 &&
    /^\+?\d[\d .\u00a0\u202f\u2010-\u2015-]*\d$/u.test(withoutParentheses)
  );
}

function issueNumber(lastNumber: number) {
  let number = lastNumber + 1;

  try {
    const storedNumber = Number(window.localStorage.getItem(counterKey));

    if (
      Number.isSafeInteger(storedNumber) &&
      storedNumber < Number.MAX_SAFE_INTEGER
    ) {
      number = Math.max(number, storedNumber + 1);
    }

    window.localStorage.setItem(counterKey, String(number));
  } catch {
    // Keep issuing numbers within this visit when browser storage is unavailable.
  }

  return number;
}

export function useTicket() {
  const shouldReduceMotion = useReducedMotion();
  const [ticket, setTicket] = useState(readTicketSession);
  const [stage, setStage] = useState<ReceiptPrinterStage>(ticket ? "complete" : "processing");
  const [errors, setErrors] = useState<TicketErrors>({});
  const active = useRef(Boolean(ticket));
  const lastNumber = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    active.current = false;
    setTicket(null);
    setStage("processing");
    setErrors({});
  }, []);

  useEffect(() => {
    let expiryTimer: number | undefined;

    function syncSession() {
      const stored = readTicketSession();
      if (
        stored && ticket &&
        stored.number === ticket.number &&
        stored.issuedAt.getTime() === ticket.issuedAt.getTime()
      ) return;

      reset();
      if (stored) {
        active.current = true;
        setTicket(stored);
        setStage("complete");
      }
    }

    function scheduleExpiry() {
      window.clearTimeout(expiryTimer);
      if (!ticket) return;

      const remaining = ticket.issuedAt.getTime() + ticketSessionDuration - Date.now();
      if (remaining <= 0) {
        syncSession();
      } else {
        expiryTimer = window.setTimeout(scheduleExpiry, remaining);
      }
    }

    function handleStorage(event: StorageEvent) {
      if (event.key === sessionKey || event.key === null) syncSession();
    }

    scheduleExpiry();
    window.addEventListener("storage", handleStorage);
    window.addEventListener("pageshow", scheduleExpiry);
    document.addEventListener("visibilitychange", scheduleExpiry);
    return () => {
      window.clearTimeout(expiryTimer);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("pageshow", scheduleExpiry);
      document.removeEventListener("visibilitychange", scheduleExpiry);
    };
  }, [ticket, reset]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (active.current) return false;

    const form = event.currentTarget;
    const data = new FormData(form);
    const name = readText(data, "name");
    const phone = readText(data, "phone");
    const nextErrors: TicketErrors = {};

    if (!name) nextErrors.name = "Enter your name.";
    if (!phone) nextErrors.phone = "Enter your phone number.";
    else if (!isValidPhone(phone)) nextErrors.phone = "Enter a valid phone number.";

    setErrors(nextErrors);

    if (nextErrors.name || nextErrors.phone) return false;

    active.current = true;
    const stored = readTicketSession();
    if (stored) {
      setTicket(stored);
      setStage("complete");
      return true;
    }

    const number = issueNumber(lastNumber.current);
    lastNumber.current = number;
    const issuedTicket = { number, name, issuedAt: new Date() };
    writeTicketSession(issuedTicket);
    setTicket(issuedTicket);

    if (shouldReduceMotion) {
      setStage("complete");
      return true;
    }

    setStage("processing");
    timer.current = setTimeout(() => {
      setStage("printing");
      timer.current = setTimeout(() => setStage("complete"), receiptPrintDuration);
    }, processingDuration);
    return true;
  }

  function clearError(field: TicketField) {
    setErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  }

  function endSession() {
    clearTicketSession();
    reset();
  }

  return { ticket, stage, errors, handleSubmit, clearError, endSession };
}
