import { useReducedMotion } from "motion/react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { receiptPrintDuration, type ReceiptPrinterStage } from "./receipt-printer";

export type Ticket = {
  number: number;
  name: string;
  phone: string;
  issuedAt: Date;
};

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
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [stage, setStage] = useState<ReceiptPrinterStage>("processing");
  const [errors, setErrors] = useState<TicketErrors>({});
  const active = useRef(false);
  const lastNumber = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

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
    const number = issueNumber(lastNumber.current);
    lastNumber.current = number;
    setTicket({ number, name, phone, issuedAt: new Date() });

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

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    active.current = false;
    setTicket(null);
    setStage("processing");
    setErrors({});
  }, []);

  return { ticket, stage, errors, handleSubmit, clearError, reset };
}
