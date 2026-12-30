import { decodeFrame, decodePhoto } from "./qr-frame";
import { readCode } from "./signaling.js";

const el = id => document.getElementById(id);
const dialog = el("reader");
const video = el("camera-video");
const incoming = el("incoming-code");
let request = null;
let stream = null;
let scanTimer;
let cameraRun = 0;

function showError(text = "") {
  if (el("reader-error").textContent !== text) el("reader-error").textContent = text;
  el("reader-error").hidden = !text;
}

function stopCamera() {
  cameraRun++;
  clearTimeout(scanTimer);
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
}

function finish(result = null) {
  const pending = request;
  request = null;
  stopCamera();
  if (dialog.open) dialog.close();
  incoming.value = "";
  el("qr-file").value = "";
  pending?.resolve(result);
}

function accept(code) {
  if (!request) return false;
  try {
    const result = readCode(code, request.kind, request.sessionId);
    finish(result);
    return true;
  } catch (error) {
    showError(error.message);
    return false;
  }
}

async function focusCamera(track) {
  try {
    if (track.getCapabilities?.().focusMode?.includes("continuous")) {
      await track.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
    }
  } catch { /* Keep the camera's default focus. */ }
}

// At most one native request in flight. A slow or missing detector must never block jsQR.
function nativeScanner(run) {
  const Detector = window.BarcodeDetector;
  let detector;
  let busy = false;
  return async () => {
    if (!Detector || busy) return;
    busy = true;
    try {
      if (!detector) {
        const formats = await Detector.getSupportedFormats();
        if (run !== cameraRun || !formats.includes("qr_code")) return;
        detector = new Detector({ formats: ["qr_code"] });
      }
      const codes = await detector.detect(video);
      if (run !== cameraRun) return;
      for (const code of codes) {
        if (code.format === "qr_code" && code.rawValue && accept(code.rawValue)) return;
      }
      busy = false;
    } catch { /* Unsupported or failed. Leave native scanning disabled for this run. */ }
  };
}

async function scanCamera() {
  stopCamera();
  const run = cameraRun;
  el("camera-note").textContent = "Allow camera access to scan. The image stays on this device.";
  if (!navigator.mediaDevices?.getUserMedia) {
    el("camera-note").textContent = "Camera access is unavailable here. Read a photo or paste the code.";
    return;
  }
  try {
    const acquired = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    if (run !== cameraRun || !request) {
      acquired.getTracks().forEach(track => track.stop());
      return;
    }
    stream = acquired;
    void focusCamera(stream.getVideoTracks()[0]);
    video.srcObject = stream;
    await video.play();
    if (run !== cameraRun) return;
    el("camera-note").textContent = "Center the whole code, including its white border. Move back if it looks blurry.";
    const scanNative = nativeScanner(run);
    let attempt = 0;
    const scan = () => {
      if (run !== cameraRun || !request) return;
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        try {
          void scanNative();
          const code = decodeFrame(video, video.videoWidth, video.videoHeight, attempt++);
          if (code && accept(code)) return;
        } catch {
          if (run !== cameraRun) return;
        }
      }
      scanTimer = setTimeout(scan, 145);
    };
    scan();
  } catch (error) {
    if (run !== cameraRun) return;
    stopCamera();
    el("camera-note").textContent = error.name === "NotAllowedError"
      ? "Camera permission was declined. Read a photo or switch to Paste code."
      : "The camera could not start. Read a photo or paste the code.";
  }
}

function switchTab(mode) {
  const camera = mode === "camera";
  el("camera-tab").setAttribute("aria-pressed", String(camera));
  el("paste-tab").setAttribute("aria-pressed", String(!camera));
  el("camera-panel").hidden = !camera;
  el("paste-panel").hidden = camera;
  showError();
  if (camera) scanCamera();
  else {
    stopCamera();
    incoming.focus();
  }
}

export function openReader(kind, mode, sessionId = null) {
  if (request) finish();
  const host = kind === "offer";
  el("reader-title").textContent = host ? "Read host code" : "Read reply code";
  el("reader-instruction").textContent = host ? "Use the code shown on the device hosting this session." : "Use the reply shown on the device joining this session.";
  el("paste-label").textContent = host ? "Host pairing code" : "Reply code";
  incoming.value = "";
  const result = new Promise(resolve => { request = { kind, sessionId, resolve }; });
  dialog.showModal();
  switchTab(mode);
  return result;
}

export function closeReader() {
  if (request) finish();
}

el("close-reader").addEventListener("click", () => finish());
dialog.addEventListener("cancel", event => { event.preventDefault(); finish(); });
el("camera-tab").addEventListener("click", () => switchTab("camera"));
el("paste-tab").addEventListener("click", () => switchTab("paste"));
el("paste-panel").addEventListener("submit", event => { event.preventDefault(); accept(incoming.value); });

el("qr-file").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file || !request) return;
  const receiver = request;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (request !== receiver) return;
    const code = decodePhoto(img);
    if (!code) throw new Error("No readable QR code was found. Try a closer, sharper photo.");
    accept(code);
  } catch (error) {
    if (request === receiver) showError(error.message === "No readable QR code was found. Try a closer, sharper photo." ? error.message : "This image could not be read. Try a screenshot or paste the code.");
  } finally {
    URL.revokeObjectURL(url);
    el("qr-file").value = "";
  }
});

document.addEventListener("visibilitychange", () => {
  if (!request || el("camera-panel").hidden) return;
  if (document.hidden) stopCamera();
  else scanCamera();
});
