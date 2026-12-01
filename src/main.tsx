import {
  CheckIcon,
  LockSimpleIcon,
  PhoneIcon,
  PrinterIcon,
  TicketIcon,
  UserIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ReceiptPrinter } from "./receipt-printer";
import { useTicket } from "./use-ticket";
import "./styles.css";

function printNumber(number: number) {
  return String(number).padStart(3, "0");
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function App() {
  const { ticket, stage, errors, handleSubmit, clearError, reset } = useTicket();
  const resultRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const isReady = stage === "complete";
  const isBusy = Boolean(ticket) && !isReady;
  const number = ticket ? printNumber(ticket.number) : null;

  useEffect(() => {
    if (isReady) {
      resultRef.current?.focus();
    }
  }, [isReady]);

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
        <div className="page-width header-inner">
          <div className="wordmark">
            <span className="wordmark-icon"><TicketIcon aria-hidden="true" size={23} weight="fill" /></span>
            <span>The Counter<span className="wordmark-period">.</span></span>
          </div>
          <div className="kiosk-status"><span aria-hidden="true" /> Ticket kiosk</div>
        </div>
      </header>

      <main className="page-width main-grid">
        <section className="entry" aria-labelledby="entry-heading">
          <div className="entry-tag"><TicketIcon size={15} aria-hidden="true" /> <span>Queue check-in</span></div>
          <h1 id="entry-heading">Take a <em>ticket.</em></h1>
          <p className="entry-description">Enter your details below to get a numbered ticket.</p>

          <form className="ticket-form" noValidate onSubmit={handleSubmit} onReset={() => {
            reset();
            nameRef.current?.focus();
          }}>
            <div className="field">
              <label htmlFor="name">Full name</label>
              <div className="input-wrap">
                <UserIcon size={19} aria-hidden="true" />
                <input id="name" ref={nameRef} name="name" autoComplete="name" placeholder="e.g. Jamie Lee" required maxLength={80} readOnly={Boolean(ticket)}
                  aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined}
                  onChange={() => clearError("name")} />
              </div>
              {errors.name && <span className="field-error" id="name-error">{errors.name}</span>}
            </div>
            <div className="field">
              <label htmlFor="phone">Phone number</label>
              <div className="input-wrap">
                <PhoneIcon size={19} aria-hidden="true" />
                <input id="phone" ref={phoneRef} name="phone" type="tel" autoComplete="tel" placeholder="e.g. (555) 123-4567" required maxLength={32} readOnly={Boolean(ticket)}
                  aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : undefined}
                  onChange={() => clearError("phone")} />
              </div>
              {errors.phone && <span className="field-error" id="phone-error">{errors.phone}</span>}
            </div>
            {isReady ? (
              <button key="reset" className="action" type="reset"><TicketIcon size={21} weight="bold" aria-hidden="true" /> Get another ticket</button>
            ) : (
              <button key="submit" className="action" type="submit" disabled={isBusy}><PrinterIcon size={21} weight="bold" aria-hidden="true" />
                {isBusy ? "Preparing your ticket…" : "Print my ticket"}
              </button>
            )}
          </form>
          <p className="privacy"><LockSimpleIcon size={15} aria-hidden="true" /> Your details stay on this page.</p>
        </section>

        <section className="printer-bay" aria-label="Ticket output">
          <div className="bay-header">
            <span><PrinterIcon size={17} aria-hidden="true" /> Ticket dispenser</span>
            <span className="bay-live"><span aria-hidden="true" /> Online</span>
          </div>

          <ReceiptPrinter.Root stage={stage} animate={Boolean(ticket)}>
            <ReceiptPrinter.Machine>
              <ReceiptPrinter.Header>
                <div className="machine-brand"><TicketIcon aria-hidden="true" size={17} weight="fill" /> <span>COUNTER<span>.</span></span></div>
                <div className="machine-vents" aria-hidden="true"><i /><i /><i /><i /></div>
              </ReceiptPrinter.Header>
              <ReceiptPrinter.Screen>
                <div className="screen-meta"><span>THERMAL PRINTER</span><span aria-hidden="true" className="screen-bars"><i /><i /><i /></span></div>
                <ReceiptPrinter.Status>{ticket ? undefined : "Ready to print"}</ReceiptPrinter.Status>
              </ReceiptPrinter.Screen>
            </ReceiptPrinter.Machine>

            {ticket ? (
              <ReceiptPrinter.Output>
                <ReceiptPrinter.Paper aria-label={`Ticket number ${number} for ${ticket.name}`} tabIndex={-1} ref={resultRef}>
                  <div className="paper-heading"><TicketIcon aria-hidden="true" size={17} weight="fill" /> The Counter</div>
                  <div className="paper-rule" />
                  <span className="paper-label">YOUR TICKET NUMBER</span>
                  <strong className="paper-number">#{number}</strong>
                  <span className="paper-name">{ticket.name}</span>
                  <div className="paper-rule" />
                  <div className="paper-footer"><time dateTime={ticket.issuedAt.toISOString()}>{dateFormatter.format(ticket.issuedAt)}</time><span><CheckIcon size={13} weight="bold" aria-hidden="true" /> Issued</span></div>
                </ReceiptPrinter.Paper>
              </ReceiptPrinter.Output>
            ) : (
              <div className="empty-ticket">
                <span className="empty-ticket-icon"><TicketIcon aria-hidden="true" size={25} /></span>
                <p>Your ticket will appear here</p>
              </div>
            )}
          </ReceiptPrinter.Root>
        </section>
      </main>

      <footer className="page-width site-footer"><span>The Counter</span><span>Ticket kiosk</span></footer>
    </div>
  );
}

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(<App />);
}
