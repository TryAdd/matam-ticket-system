const holdDuration = 1600;

for (const button of document.querySelectorAll("[data-hold-clear]")) {
  let timer;
  let pointer;
  let key;
  let submitted = false;

  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
    key = undefined;
    const captured = pointer;
    pointer = undefined;
    if (captured !== undefined && button.hasPointerCapture(captured)) {
      button.releasePointerCapture(captured);
    }
    if (!submitted) button.removeAttribute("data-holding");
  }

  function submit() {
    submitted = true;
    cancel();
    button.disabled = true;
    button.querySelector(".hold-label").textContent = "Clearing token…";
    button.form.requestSubmit();
  }

  function start() {
    button.setAttribute("data-holding", "");
    timer = window.setTimeout(submit, holdDuration);
  }

  button.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || timer !== undefined || submitted) return;
    pointer = event.pointerId;
    button.setPointerCapture(pointer);
    start();
  });
  button.addEventListener("pointermove", event => {
    if (event.pointerId !== pointer) return;
    const { left, right, top, bottom } = button.getBoundingClientRect();
    if (event.clientX < left - 8 || event.clientX > right + 8 ||
        event.clientY < top - 8 || event.clientY > bottom + 8) cancel();
  });
  for (const eventType of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(eventType, event => {
      if (event.pointerId === pointer) cancel();
    });
  }
  button.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (event.repeat || timer !== undefined || submitted) return;
    key = event.key;
    start();
  });
  button.addEventListener("keyup", event => {
    if (event.key !== key) return;
    event.preventDefault();
    cancel();
  });
  button.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  });
  button.addEventListener("click", event => {
    if (event.detail === 0 && !submitted &&
        window.confirm("Clear this token and let the holder check in again?")) submit();
  });
}

const notice = document.querySelector("[data-undo-remaining]");
if (notice) {
  const remaining = Number(notice.dataset.undoRemaining);
  const button = notice.querySelector(".undo-button");
  const progress = notice.querySelector(".undo-button__progress");
  const status = notice.querySelector("[data-clear-status]");

  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    progress.animate(
      [{transform: `scaleX(${Math.min(remaining / 5000, 1)})`}, {transform: "scaleX(0)"}],
      {duration: remaining, easing: "linear", fill: "forwards"},
    );
  }
  window.setTimeout(() => {
    button.disabled = true;
    progress.hidden = true;
    status.textContent = "Token cleared. The holder can check in again.";
  }, remaining);
}
