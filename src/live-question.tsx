import { ArrowRightIcon, CheckCircleIcon, ClockIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { WinnerConfetti } from "./winner-confetti";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Question = {
  id: number | string;
  number?: number;
  total?: number;
  place?: number | null;
  previous?: "skipped";
  prompt: string;
  kind: "text" | "number" | "yesno" | "choice";
  options?: string[];
  remaining: number;
  duration?: number;
  status: "open" | "answered" | "won" | "closed" | "expired" | "finished";
};

function sessionHeaders() {
  try {
    return { "X-Ticket-Session": localStorage.getItem("counter-ticket:request-id") || "" };
  } catch {
    return { "X-Ticket-Session": "" };
  }
}

export function LiveQuestion() {
  const [question, setQuestion] = useState<Question | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [feedback, setFeedback] = useState("");
  const [incorrectStep, setIncorrectStep] = useState<Question["id"] | null>(null);
  const [sending, setSending] = useState(false);
  const [readyQuestion, setReadyQuestion] = useState<Question["id"] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const change = useRef(0);
  const shown = useRef<number | string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const revision = change.current;
      let pollDelay = 1500;
      try {
        const response = await fetch("/api/question", {headers: sessionHeaders(), signal: controller.signal});
        if (response.ok) {
          const latest: Question | null = await response.json();
          if (!controller.signal.aborted && change.current === revision) {
            if (latest?.status === "open" && latest.remaining > 0) {
              pollDelay = Math.min(pollDelay, latest.remaining + 40);
            }
            setQuestion(latest);
            setDeadline(Date.now() + (latest?.remaining ?? 0));
            setNow(Date.now());
          }
        }
      } catch {
        // Retry on the next poll.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, pollDelay);
      }
    }
    void poll();
    const clock = setInterval(() => setNow(Date.now()), 250);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, []);

  useEffect(() => {
    if (question?.status === "open" && shown.current !== question.id) {
      shown.current = question.id;
      setFeedback("");
      if (!dialog.current?.open) dialog.current?.showModal();
      title.current?.focus({ preventScroll: true });
    }
  }, [question]);

  if (!question) return null;
  const currentQuestion = question;
  const remaining = Math.max(0, deadline - now);
  const seconds = Math.ceil(remaining / 1000);
  const open = question.status === "open" && seconds > 0;
  const timed = open || (question.status === "answered" && seconds > 0);
  const result = question.status === "finished" ? "Quiz complete." : question.status === "answered" ? "Correct! The next question opens when the timer ends." :
    question.status === "won" ? (question.total ? (question.place ? `You finished in place #${question.place}!` : "You answered every question correctly!") : "You were first to answer correctly!") :
    question.status === "closed" ? (question.total ? "All winning places have been claimed." : "Someone already answered correctly.") : "Time is up.";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || sending) return;
    const answer = new FormData(event.currentTarget).get("answer");
    setSending(true);
    setFeedback("");
    try {
      const response = await fetch("/api/question", {
        method: "POST",
        headers: { ...sessionHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({id: currentQuestion.id, answer}),
      });
      const data = await response.json();
      if (data?.status === "advanced" && data.next) {
        change.current++;
        if (data.correct === false) setIncorrectStep(data.next.id);
        setQuestion(data.next);
        setDeadline(Date.now() + data.next.remaining);
        setNow(Date.now());
      } else if (data?.status === "won" || data?.status === "closed" || data?.status === "answered" || data?.status === "expired" || data?.status === "finished") {
        change.current++;
        setQuestion(latest => latest?.id === currentQuestion.id ? {...latest, status: data.status, place: data.place} : latest);
      } else if (data?.status === "sync") {
        // The next poll reconciles a simultaneous submission or an expired question.
        setFeedback("Checking your latest progress…");
      } else {
        setFeedback(data?.status === "incorrect" ? "That answer is incorrect. Try again." :
          data?.status === "invalid" ? "Enter a valid answer for this question." :
          data?.status === "missed" ? "All previous questions must be correct to win this round." : "Couldn’t submit your answer. Try again.");
      }
    } catch {
      setFeedback("Couldn’t submit your answer. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {open && (
        <button className="question-reopen" type="button" onClick={() => dialog.current?.showModal()}>
          <ClockIcon aria-hidden="true" size={18} /> Live question · {seconds}s
        </button>
      )}
      <dialog className="live-question" ref={dialog} aria-labelledby="live-question-title">
        <div className="live-question__header">
          <span>{question.total ? `Question ${question.number} of ${question.total}` : "Live question"}</span>
          {timed && (
            <span className="live-question__time" data-urgent={seconds <= 5}>
              <ClockIcon aria-hidden="true" size={16} /> {seconds}s left
            </span>
          )}
          <form method="dialog">
            <button className="question-close" type="submit" aria-label="Close question"><XIcon aria-hidden="true" size={19} /></button>
          </form>
        </div>
        {timed && question.duration && (
          <progress className="live-question__countdown" data-urgent={seconds <= 5} aria-label="Time remaining"
            max={question.duration} value={Math.min(remaining, question.duration)} />
        )}
        {question.total && (
          <div className="live-question__steps" aria-hidden="true">
            {Array.from({ length: question.total }, (_, index) => (
              <span key={index} data-step={index + 1 === question.number ? "current" : index + 1 < (question.number ?? 1) ? "past" : "next"} />
            ))}
          </div>
        )}
        {question.total && question.status === "won" && shown.current === question.id && (
          <WinnerConfetti key={question.id} once />
        )}
        <h2 id="live-question-title" ref={title} tabIndex={-1}>
          {question.total && question.status === "won" ? "Congratulations!" : question.prompt}
        </h2>
        {open && (incorrectStep === question.id || question.previous === "skipped") && (
          <p className="question-transition" role="status">
            {incorrectStep === question.id ? "Previous answer was incorrect." : "The previous question timed out."}
          </p>
        )}
        {open ? (
          <form className="live-question__form" onSubmit={submit} key={question.id} onChange={event => {
            const value = new FormData(event.currentTarget).get("answer");
            setReadyQuestion(typeof value === "string" && value.trim() ? question.id : null);
          }}>
            {question.kind === "choice" || question.kind === "yesno" ? (
              <fieldset className={question.kind === "choice" ? "question-options" : "question-options question-options--binary"}>
                <legend className="question-sr-only">Your answer</legend>
                {(question.kind === "choice" ? question.options ?? [] : ["Yes", "No"]).map((option, index) => (
                  <label key={index} className="question-choice">
                    <input type="radio" name="answer" value={question.kind === "choice" ? String(index + 1) : option.toLowerCase()} required />
                    {question.kind === "choice" && <span className="question-option-key" aria-hidden="true">{"ABCD"[index]}</span>}
                    <span className="question-option-label">{option}</span>
                    <CheckCircleIcon className="question-option-selected" aria-hidden="true" size={21} weight="fill" />
                  </label>
                ))}
              </fieldset>
            ) : (
              <label>Your answer
                <input name="answer" inputMode={question.kind === "number" ? "decimal" : "text"} maxLength={160} required />
              </label>
            )}
            <div className="question-actions">
              {feedback && <p className="question-feedback" role="status">{feedback}</p>}
              <button className="action question-submit" type="submit" disabled={sending || readyQuestion !== question.id}>
                {sending ? "Sending…" : "Submit answer"} <ArrowRightIcon aria-hidden="true" size={18} />
              </button>
            </div>
          </form>
        ) : (
          <div className="question-result" data-success={question.status === "answered" || question.status === "won"} role="status">
            {(question.status === "answered" || question.status === "won") && <CheckCircleIcon aria-hidden="true" size={22} />}
            <span>{result}</span>
          </div>
        )}
      </dialog>
    </>
  );
}
