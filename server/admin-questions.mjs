const type = document.querySelector('select[name="kind"]');
const written = document.querySelector("#written-answer");
const choices = document.querySelector("#choice-fields");
const correct = choices.querySelector('select[name="correct-option"]');
const options = [...choices.querySelectorAll("input")];

function syncAnswerFields() {
  const multipleChoice = type.value === "choice";
  written.hidden = multipleChoice;
  written.querySelector("input").disabled = multipleChoice;
  choices.hidden = !multipleChoice;
  choices.disabled = !multipleChoice;
  options.forEach((option, index) => {
    correct.options[index + 1].disabled = !option.value.trim();
  });
  if (correct.selectedOptions[0]?.disabled) correct.value = "";
}

type.addEventListener("change", syncAnswerFields);
choices.addEventListener("input", syncAnswerFields);
syncAnswerFields();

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
