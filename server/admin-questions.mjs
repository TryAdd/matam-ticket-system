const count = document.querySelector('select[name="question-count"]');
const questionFields = [...document.querySelectorAll("[data-quiz-question]")];

function syncQuestionCount() {
  questionFields.forEach((question, index) => {
    question.hidden = question.disabled = index >= Number(count.value);
    question.querySelector("[data-question-legend]").textContent = `Question ${index + 1} of ${count.value}`;
  });
}

count.addEventListener("change", syncQuestionCount);
syncQuestionCount();

for (const question of questionFields) {
  const type = question.querySelector("[data-question-kind]");
  const written = question.querySelector("[data-written-answer]");
  const yesNo = question.querySelector("[data-yes-no]");
  const choices = question.querySelector("[data-choice-fields]");
  const correct = choices.querySelector("select");
  const options = [...choices.querySelectorAll("input")];

  function syncAnswerFields() {
    written.hidden = type.value === "choice" || type.value === "yesno";
    written.querySelector("input").disabled = written.hidden;
    yesNo.hidden = yesNo.disabled = type.value !== "yesno";
    choices.hidden = choices.disabled = type.value !== "choice";
    options.forEach((option, index) => {
      correct.options[index + 1].disabled = !option.value.trim();
    });
    if (correct.selectedOptions[0]?.disabled) correct.value = "";
  }

  type.addEventListener("change", syncAnswerFields);
  choices.addEventListener("input", syncAnswerFields);
  syncAnswerFields();
}

const results = document.querySelector("#question-results");

async function refreshResults() {
  try {
    const response = await fetch("/admin/questions", {cache: "no-store"});
    if (!response.ok) return;
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const latest = page.querySelector("#question-results");
    if (latest && latest.innerHTML !== results.innerHTML) {
      results.replaceChildren(...latest.childNodes);
    }
  } catch {
    // Keep the last visible results when the connection drops.
  } finally {
    window.setTimeout(refreshResults, 1500);
  }
}

window.setTimeout(refreshResults, 1500);
