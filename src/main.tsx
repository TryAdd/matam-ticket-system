import {
  CheckIcon,
  LockSimpleIcon,
  PhoneIcon,
  TicketIcon,
  UserIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReceiptPrinter } from "./receipt-printer";
import { useTicket } from "./use-ticket";
import "./styles.css";
import "./ticket.css";

const ticketPath = "/ticket/";

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function isTicketPath() {
  return window.location.pathname === ticketPath || window.location.pathname === "/ticket";
}

function App() {
  const { ticket, stage, errors, handleSubmit, clearError, reset } = useTicket();
  const [onTicketPage, setOnTicketPage] = useState(isTicketPath);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const hasNavigated = useRef(false);

  const showTicket = onTicketPage && Boolean(ticket);
  const isReady = stage === "complete";

  useEffect(() => {
    function syncPage() {
      hasNavigated.current = true;
      setOnTicketPage(isTicketPath());
    }

    window.addEventListener("popstate", syncPage);
    return () => window.removeEventListener("popstate", syncPage);
  }, []);

  useEffect(() => {
    if (onTicketPage && !ticket) {
      window.history.replaceState(null, "", "/");
      setOnTicketPage(false);
    } else if (!onTicketPage && ticket) {
      reset();
    }
  }, [onTicketPage, ticket, reset]);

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
        {showTicket && ticket ? (
          <section className="ticket-page" aria-labelledby="page-heading">
            <h1 className="ticket-page__heading" id="page-heading" ref={headingRef} tabIndex={-1}>Your ticket</h1>
            <ReceiptPrinter.Root stage={stage}>
              <ReceiptPrinter.Machine>
                <ReceiptPrinter.Screen>
                  <ReceiptPrinter.Status />
                </ReceiptPrinter.Screen>
              </ReceiptPrinter.Machine>
              <ReceiptPrinter.Output>
                <ReceiptPrinter.Paper tabIndex={-1} ref={resultRef}
                  aria-label={`Ticket number ${ticket.number} for ${ticket.name}`}>
                  <div className="paper-heading"><TicketIcon aria-hidden="true" size={17} weight="fill" /> The Counter</div>
                  <div className="paper-rule" />
                  <span className="paper-label">TICKET NUMBER</span>
                  <strong className="paper-number">#{String(ticket.number).padStart(3, "0")}</strong>
                  <span className="paper-name">{ticket.name}</span>
                  <div className="paper-rule" />
                  <div className="paper-footer">
                    <time dateTime={ticket.issuedAt.toISOString()}>{dateFormatter.format(ticket.issuedAt)}</time>
                    <span><CheckIcon size={13} weight="bold" aria-hidden="true" /> Issued</span>
                  </div>
                </ReceiptPrinter.Paper>
              </ReceiptPrinter.Output>
            </ReceiptPrinter.Root>
            {isReady && (
              <button className="action action-secondary ticket-page__action" type="button"
                onClick={() => window.history.back()}>Get another ticket</button>
            )}
          </section>
        ) : (
          <section className="entry" aria-labelledby="page-heading">
            <div className="entry-heading">
              <div className="ticket-mark" aria-hidden="true"><TicketIcon size={32} weight="duotone" /></div>
              <h1 id="page-heading" ref={headingRef} tabIndex={-1}>Take a ticket.</h1>
              <p>Enter your details to receive a queue number.</p>
            </div>

            <form className="ticket-form" noValidate onSubmit={(event) => {
              if (handleSubmit(event)) {
                window.history.pushState(null, "", ticketPath);
                hasNavigated.current = true;
                setOnTicketPage(true);
              }
            }}>
              <div className="field">
                <label htmlFor="name">Full name</label>
                <div className="input-wrap">
                  <UserIcon size={18} aria-hidden="true" />
                  <input id="name" ref={nameRef} name="name" autoComplete="name" placeholder="Enter your name" required maxLength={80}
                    aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined}
                    onChange={() => clearError("name")} />
                </div>
                {errors.name && <p className="field-error" id="name-error">{errors.name}</p>}
              </div>
              <div className="field">
                <label htmlFor="phone">Phone number</label>
                <div className="input-wrap">
                  <PhoneIcon size={18} aria-hidden="true" />
                  <input id="phone" ref={phoneRef} name="phone" type="tel" autoComplete="tel" placeholder="Enter your phone number" required maxLength={32}
                    aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : undefined}
                    onChange={() => clearError("phone")} />
                </div>
                {errors.phone && <p className="field-error" id="phone-error">{errors.phone}</p>}
              </div>
              <button className="action" type="submit"><TicketIcon size={19} weight="bold" aria-hidden="true" /> Get my ticket</button>
            </form>
            <p className="privacy"><LockSimpleIcon size={15} aria-hidden="true" /> Your details stay in this tab.</p>
          </section>
        )}
      </main>
    </div>
  );
}

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(<App />);
}
