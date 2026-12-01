import { BrowserMultiFormatReader } from "@zxing/browser";

const button = document.querySelector("#scan-camera");
const video = document.querySelector("#scan-preview");
const input = document.querySelector("#barcode");
const feedback = document.querySelector("#scan-feedback");

button.addEventListener("click", async () => {
  button.disabled = true;
  video.hidden = false;
  feedback.textContent = "Point the camera at the ticket barcode.";
  let submitted = false;
  try {
    const reader = new BrowserMultiFormatReader();
    const controls = await reader.decodeFromVideoDevice(undefined, video, (result, _error, scanner) => {
      const digits = result?.getText();
      if (submitted || !digits || !/^\d{12,13}$/.test(digits)) return;
      submitted = true;
      scanner.stop();
      input.value = digits.padStart(13, "0");
      input.form.requestSubmit();
    });
    window.addEventListener("pagehide", () => controls.stop(), {once: true});
  } catch {
    feedback.textContent = "Camera unavailable. Use a barcode scanner or enter the digits below.";
    video.hidden = true;
    button.disabled = false;
  }
});
