import { useReducedMotion } from "motion/react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { receiptPrintDuration, type ReceiptPrinterStage } from "./receipt-printer";
import {
  clearTicketSession,
  parseTicket,
  readTicketSession,
  sessionKey,
  ticketSessionDuration,
  writeTicketSession,
} from "./ticket-session";

type TicketField = "name" | "phone";
type TicketErrors = Partial<Record<TicketField, string>>;

const requestIdKey = "counter-ticket:request-id";
const requestIdPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const requestTimeout = 15_000;
const processingDuration = 420;
const requestError = "We couldn’t get your ticket. Try again.";
const phoneFormatError = "Enter a valid phone number.";

function readText(data: FormData, name: TicketField) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function getRequestId() {
  const generated = window.crypto.randomUUID();

  try {
    const saved = window.localStorage.getItem(requestIdKey);
    const issued = Number(window.localStorage.getItem(requestIdKey + ":created"));
    if (saved && requestIdPattern.test(saved) && issued > Date.now() - ticketSessionDuration) return saved;
    window.localStorage.setItem(requestIdKey + ":created", String(Date.now()));
    window.localStorage.setItem(requestIdKey, generated);
  } catch {
    // The same ID remains available in memory for retries within this visit.
  }

  return generated;
}

function getErrorCode(value: unknown) {
  return value && typeof value === "object" && "error" in value ? value.error : null;
}

export function useTicket() {
  const shouldReduceMotion = useReducedMotion();
  const [ticket, setTicket] = useState(readTicketSession);
  const [stage, setStage] = useState<ReceiptPrinterStage>(ticket ? "complete" : "processing");
  const [errors, setErrors] = useState<TicketErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const active = useRef(Boolean(ticket));
  const requestId = useRef<string | null>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    clearTimeout(timer.current);
    const request = pendingRequest.current;
    pendingRequest.current = null;
    request?.abort();
  }, []);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    const request = pendingRequest.current;
    pendingRequest.current = null;
    request?.abort();
    active.current = false;
    requestId.current = null;
    setTicket(null);
    setStage("processing");
    setErrors({});
    setGeneralError(null);
    setIsSubmitting(false);
  }, []);

  useEffect(() => {
    let expiryTimer: number | undefined;

    function syncSession() {
      const stored = readTicketSession();
      if (!stored && !ticket) return;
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();

    if (active.current || pendingRequest.current) return false;

    const form = event.currentTarget;
    const data = new FormData(form);
    const name = readText(data, "name");
    const phone = readText(data, "phone");
    const nextErrors: TicketErrors = {};

    if (!name) nextErrors.name = "Enter your name.";
    else if (name.length > 80) nextErrors.name = "Enter a name with 80 characters or fewer.";
    if (!phone) nextErrors.phone = "Enter your phone number.";
    else if (phone.length > 32) nextErrors.phone = phoneFormatError;

    setErrors(nextErrors);
    setGeneralError(null);

    if (nextErrors.name || nextErrors.phone) return false;

    const stored = readTicketSession();
    if (stored) {
      active.current = true;
      setTicket(stored);
      setStage("complete");
      return true;
    }

    const request = new AbortController();
    pendingRequest.current = request;
    setIsSubmitting(true);
    const deadline = window.setTimeout(() => request.abort(), requestTimeout);

    try {
      requestId.current ??= getRequestId();
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, requestId: requestId.current }),
        signal: request.signal,
      });
      const payload: unknown = await response.json();

      if (pendingRequest.current !== request) return false;

      const error = getErrorCode(payload);
      if (response.status === 409 && error === "phone_already_registered") {
        setErrors({
          phone: "This phone number already has a ticket. Open it in the browser you used to check in.",
        });
        return false;
      }
      if (response.status === 400 && error === "invalid_phone") {
        setErrors({ phone: phoneFormatError });
        return false;
      }
      if (response.status === 400 && error === "invalid_name") {
        setErrors({ name: "Enter a valid name." });
        return false;
      }

      const issuedTicket = response.ok ? parseTicket(payload) : null;
      if (!issuedTicket) {
        setGeneralError(requestError);
        return false;
      }

      active.current = true;
      writeTicketSession(issuedTicket);
      setTicket(issuedTicket);

      if (shouldReduceMotion || response.status === 200) {
        setStage("complete");
      } else {
        setStage("processing");
        timer.current = setTimeout(() => {
          setStage("printing");
          timer.current = setTimeout(() => setStage("complete"), receiptPrintDuration);
        }, processingDuration);
      }

      return true;
    } catch {
      if (pendingRequest.current === request) setGeneralError(requestError);
      return false;
    } finally {
      window.clearTimeout(deadline);
      if (pendingRequest.current === request) {
        pendingRequest.current = null;
        setIsSubmitting(false);
      }
    }
  }

  function clearError(field: TicketField) {
    setErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
    setGeneralError(null);
  }

  const restore = useCallback((saved: NonNullable<typeof ticket>) => {
    active.current = true;
    writeTicketSession(saved);
    setTicket(saved);
    setStage("complete");
  }, []);

  const endSession = useCallback(() => {
    clearTicketSession();
    reset();
  }, [reset]);

  return { ticket, stage, errors, generalError, isSubmitting, handleSubmit, clearError, endSession, restore };
}
