(() => {
  if (window.__workTimeRelayV1) return;
  if (!globalThis.chrome?.runtime?.id || !globalThis.chrome?.storage?.local) return;
  let active = true;
  let paused;
  let mode, provider;
  const ready = chrome.storage.local.get(["mode", "capturePaused", "captureProvider"]).then((saved) => {
    paused ??= saved.capturePaused === true;
    mode ??= saved.mode;
    provider = saved.captureProvider;
    if (active && (provider?.origin !== location.origin || provider.source !== mode)) stop();
  }).catch(() => { paused ??= true; });
  const writes = new Set();
  function stop() {
    active = false;
    window.removeEventListener("message", onCapture);
    try {
      chrome.storage?.onChanged?.removeListener(onModeChange);
    } catch {
      // Extension updates can invalidate the APIs before cleanup runs.
    }
    window.postMessage({ channel: CHANNEL, type: "stop" }, location.origin);
    delete window.__workTimeRelayV1;
    return Promise.all(writes);
  }
  function onModeChange(changes, area) {
    if (area !== "local") return;
    if (changes.capturePaused) paused = changes.capturePaused.newValue === true;
    if (changes.mode) {
      mode = changes.mode.newValue ?? "";
      if (provider && mode !== provider.source) stop();
    }
  }
  window.__workTimeRelayV1 = { stop };
  const CHANNEL = "work-time-capture-v1";
  function isTimecardCapture(value) {
    const timestamp = (v) => v === null || (Number.isSafeInteger(v) && Math.abs(v) <= 8640000000000000);
    const seconds = (v) => Number.isFinite(v) && v >= 0;
    return value?.schemaVersion === 1 &&
      value.normalizationVersion === provider.normalizationVersion &&
      Number.isSafeInteger(value.at) && value.at > 0 &&
      Array.isArray(value.entries) && value.entries.every((row) =>
        row && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        timestamp(row.in) && timestamp(row.out) &&
        seconds(row.regular) && seconds(row.ot) && seconds(row.unpaid) &&
        typeof row.nonwork === "boolean" && typeof row.payType === "string"
      );
  }

  async function onCapture(ev) {
    if (
      !active ||
      ev.source !== window ||
      ev.origin !== location.origin ||
      ev.data?.channel !== CHANNEL ||
      ev.data?.type !== "capture"
    )
      return;
    await ready;
    if (!active || paused || !provider || ev.data.source !== provider.source || !isTimecardCapture(ev.data)) return;
    const capture = { schemaVersion: 1, normalizationVersion: ev.data.normalizationVersion,
      source: ev.data.source, entries: ev.data.entries, at: ev.data.at };
    try {
      if (!chrome.runtime?.id || !chrome.storage?.local) {
        stop();
        return;
      }
      const write = chrome.storage.local.set({ ["capturedTimecard:" + capture.source]: capture }).catch((error) => {
        console.error("Unable to save captured timecard:", error);
      }).finally(() => writes.delete(write));
      writes.add(write);
    } catch (error) {
      if (error.message?.includes("Extension context invalidated")) {
        stop();
        return;
      }
      console.error("Unable to save captured timecard:", error);
    }
  }
  window.addEventListener("message", onCapture);
  chrome.storage.onChanged.addListener(onModeChange);
})();
