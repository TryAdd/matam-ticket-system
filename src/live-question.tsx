import { ArrowRightIcon, CheckCircleIcon, ClockIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { WinnerConfetti } from "./winner-confetti";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Question = {
  id: number | string;
  number?: number;
  total?: number;
  prompt: string;
  kind: "text" | "number" | "yesno" | "choice";
  options?: string[];
  remaining: number;
  status: "open" | "answered" | "won" | "closed" | "expired";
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
  const [sending, setSending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<number | string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/question", {headers: sessionHeaders(), signal: controller.signal});
        if (response.ok) {
          const latest: Question | null = await response.json();
          if (!controller.signal.aborted) {
            setQuestion(latest);
            setDeadline(Date.now() + (latest?.remaining ?? 0));
            setNow(Date.now());
          }
        }
      } catch {
        // Retry on the next poll.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1500);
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
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const open = question.status === "open" && seconds > 0;
  const result = question.status === "answered" ? "Correct! The next question opens when the timer ends." :
    question.status === "won" ? (question.total ? "You answered all five correctly!" : "You were first to answer correctly!") :
    question.status === "closed" ? (question.total ? "Another player answered all five correctly." : "Someone already answered correctly.") : "Time is up.";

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
      if (data?.status === "won" || data?.status === "closed" || data?.status === "answered") {
        setQuestion(latest => latest?.id === currentQuestion.id ? {...latest, status: data.status} : latest);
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
          {(open || question.status === "answered") && (
            <span className="live-question__time" data-urgent={seconds <= 5}>
              <ClockIcon aria-hidden="true" size={16} /> {seconds}s left
            </span>
          )}
          <form method="dialog">
            <button className="question-close" type="submit" aria-label="Close question"><XIcon aria-hidden="true" size={19} /></button>
          </form>
        </div>
        {question.total && (
          <div className="live-question__steps" aria-hidden="true">
            {Array.from({ length: question.total }, (_, index) => (
              <span key={index} data-reached={index + 1 <= (question.number ?? 1)} />
            ))}
          </div>
        )}
        {question.total === 5 && question.status === "won" && shown.current === question.id && (
          <WinnerConfetti key={question.id} once />
        )}
        <h2 id="live-question-title" ref={title} tabIndex={-1}>
          {question.total === 5 && question.status === "won" ? "Congratulations!" : question.prompt}
        </h2>
        {open ? (
          <form className="live-question__form" onSubmit={submit} key={question.id}>
            {question.kind === "choice" || question.kind === "yesno" ? (
              <fieldset className={question.kind === "choice" ? "question-options" : "question-options question-options--binary"}>
                <legend className="question-sr-only">Your answer</legend>
                {(question.kind === "choice" ? question.options ?? [] : ["Yes", "No"]).map((option, index) => (
                  <label key={index}>
                    <input type="radio" name="answer" value={question.kind === "choice" ? String(index + 1) : option.toLowerCase()} required />
                    {question.kind === "choice" && <span className="question-option-key" aria-hidden="true">{"ABCD"[index]}</span>}
                    <span className="question-option-label">{option}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <label>Your answer
                <input name="answer" inputMode={question.kind === "number" ? "decimal" : "text"} maxLength={160} required />
              </label>
            )}
            {feedback && <p className="question-feedback" role="status">{feedback}</p>}
            <button className="action question-submit" type="submit" disabled={sending}>
              {sending ? "Sending…" : "Submit answer"} <ArrowRightIcon aria-hidden="true" size={18} />
            </button>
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
