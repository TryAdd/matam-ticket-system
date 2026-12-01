import { LiveQuestion } from "./live-question";
import { Barcode, usePrize } from "./prize";
import {
  PhoneIcon,
  TicketIcon,
  UserIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { ReceiptPrinter } from "./receipt-printer";
import { useTicket } from "./use-ticket";
import "./styles.css";
import "./ticket.css";

const ticketPath = "/ticket/";

function App() {
  const { ticket, stage, errors, generalError, isSubmitting, handleSubmit, clearError, restore, endSession } = useTicket();
  const prize = usePrize(ticket, restore, endSession);
  const [cutFinished, setCutFinished] = useState<number | null>(null);
  const lastIntactTicket = useRef<number | null>(null);
  useEffect(() => {
    if (!prize) return;
    if (!prize.won) {
      lastIntactTicket.current = prize.number;
      return;
    }
    if (lastIntactTicket.current !== prize.number) return;
    const timer = window.setTimeout(() => setCutFinished(prize.number), 600);
    return () => window.clearTimeout(timer);
  }, [prize]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const hasNavigated = useRef(false);

  const showTicket = Boolean(ticket);
  const cutting = Boolean(prize?.won && lastIntactTicket.current === prize.number &&
    cutFinished !== prize.number && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const hasWon = Boolean(prize?.won && !cutting);
  const isReady = stage === "complete";

  useEffect(() => {
    function syncPage() {
      const expectedPath = showTicket ? ticketPath : "/";
      if (window.location.pathname !== expectedPath) {
        window.history.replaceState(null, "", expectedPath);
      }
    }

    syncPage();
    window.addEventListener("popstate", syncPage);
    return () => window.removeEventListener("popstate", syncPage);
  }, [showTicket]);

  useEffect(() => {
    document.title = showTicket ? "Your ticket · The Counter" : "Take a ticket · The Counter";

    if (hasNavigated.current) {
      window.scrollTo(0, 0);
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [showTicket]);

  useEffect(() => {
    if (showTicket && isReady) {
      resultRef.current?.focus();
    }
  }, [showTicket, isReady]);

  useEffect(() => {
    if (errors.name) {
      nameRef.current?.focus();
    } else if (errors.phone) {
      phoneRef.current?.focus();
    }
  }, [errors]);

  useEffect(() => {
    if (hasWon) {
      document.title = "Prize confirmed · The Counter";
      headingRef.current?.focus();
    }
  }, [hasWon]);

  const ticketBody = ticket && (
    <div className="paper-body">
      <div className="paper-heading"><TicketIcon aria-hidden="true" size={17} weight="fill" /> The Counter</div>
      <div className="paper-details">
        <span className="paper-label">TICKET NUMBER</span>
        <strong className="paper-number">#{String(ticket.number).padStart(3, "0")}</strong>
        <span className="paper-name">{ticket.name}</span>
      </div>
    </div>
  );

  return (
    <div className="site">
      <header className="site-header">
        <div className="wordmark">
          <TicketIcon size={19} weight="fill" aria-hidden="true" />
          The Counter
        </div>
        <div className="page-label">{showTicket ? "Ticket" : "Check-in"}</div>
      </header>

      <main className="page-main">
        {hasWon && ticket ? (
          <section className={cutFinished === ticket.number ? "winner-page winner-page--reveal" : "winner-page"} aria-labelledby="page-heading">
            <div className="winner-confetti" aria-hidden="true">
              {Array.from({ length: 36 }, (_, index) => (
                <span key={index} style={{
                  "--left": `${(index * 37 % 99) + 1}%`,
                  "--drift": `${(index * 47 % 113) - 56}px`,
                  "--delay": `${-(index * 83 % 1300)}ms`,
                  "--duration": `${1300 + index * 137 % 800}ms`,
                  "--spin": `${index % 2 ? 420 : -420}deg`,
                } as CSSProperties} />
              ))}
            </div>
            <div className="winner-page__emblem" aria-hidden="true">
              <span className="winner-page__check" />
            </div>
            <h1 id="page-heading" ref={headingRef} tabIndex={-1}>Congratulations!</h1>
            <p>You won a prize.</p>
            <article className="winner-page__ticket" aria-label={`Winning ticket number ${ticket.number} for ${ticket.name}`}>
              {ticketBody}
            </article>
          </section>
        ) : showTicket && ticket ? (
          <section className={cutting ? "ticket-page cutting" : "ticket-page"} aria-labelledby="page-heading">
            <h1 className="ticket-page__heading" id="page-heading" ref={headingRef} tabIndex={-1}>Your ticket</h1>
            <ReceiptPrinter.Root stage={stage}>
              <ReceiptPrinter.Machine>
                <ReceiptPrinter.Screen>
                  <ReceiptPrinter.Status>{prize?.won ? "Congratulations" : undefined}</ReceiptPrinter.Status>
                </ReceiptPrinter.Screen>
              </ReceiptPrinter.Machine>
              <ReceiptPrinter.Output>
                <ReceiptPrinter.Paper tabIndex={-1} ref={resultRef}
                  aria-label={`Ticket number ${ticket.number} for ${ticket.name}`}>
                  {ticketBody}
                  {prize && <div className="paper-footer" onAnimationEnd={event => {
                    if (event.animationName === "tear-stub") setCutFinished(prize.number);
                  }}><Barcode code={prize.barcode} /></div>}
                </ReceiptPrinter.Paper>
              </ReceiptPrinter.Output>
            </ReceiptPrinter.Root>
          </section>
        ) : (
          <section className="entry" aria-labelledby="page-heading">
            <div className="entry-heading">
              <div className="ticket-mark" aria-hidden="true"><TicketIcon size={32} weight="duotone" /></div>
              <h1 id="page-heading" ref={headingRef} tabIndex={-1}>Take a ticket.</h1>
              <p>One ticket per phone number.</p>
            </div>

            <form className="ticket-form" noValidate aria-busy={isSubmitting} onSubmit={(event) => {
              hasNavigated.current = true;
              void handleSubmit(event);
            }}>
              <div className="field">
                <label htmlFor="name">Full name</label>
                <div className="input-wrap">
                  <UserIcon size={18} aria-hidden="true" />
                  <input id="name" ref={nameRef} name="name" autoComplete="name" placeholder="Enter your name" required maxLength={80} readOnly={isSubmitting}
                    aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined}
                    onChange={() => clearError("name")} />
                </div>
                {errors.name && <p className="field-error" id="name-error">{errors.name}</p>}
              </div>
              <div className="field">
                <label htmlFor="phone">Phone number</label>
                <div className="input-wrap">
                  <PhoneIcon size={18} aria-hidden="true" />
                  <input id="phone" ref={phoneRef} name="phone" type="tel" autoComplete="tel" placeholder="Enter your phone number" required maxLength={32} readOnly={isSubmitting}
                    aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : "phone-format"}
                    onChange={() => clearError("phone")} />
                </div>
                {errors.phone
                  ? <p className="field-error" id="phone-error">{errors.phone}</p>
                  : <p className="field-hint" id="phone-format">For numbers outside Bahrain, start with + and the country code.</p>}
              </div>
              {generalError && <p className="field-error" role="alert">{generalError}</p>}
              <button className="action" type="submit" disabled={isSubmitting}>
                <TicketIcon size={19} weight="bold" aria-hidden="true" /> {isSubmitting ? "Getting your ticket…" : "Get my ticket"}
              </button>
            </form>
          </section>
        )}
        {ticket && <LiveQuestion key={ticket.number} />}
      </main>
    </div>
  );
}

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(<App />);
}
