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
