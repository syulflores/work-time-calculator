// Apply the cached appearance before the stylesheet paints the popup.
try {
  document.documentElement.dataset.theme = localStorage.getItem("darkMode") === "true" ? "dark" : "light";
  document.documentElement.dataset.palette = localStorage.getItem("themePalette") || "blue";
} catch {
  // The popup restores the saved preference even if the paint cache is unavailable.
}

const $ = (id) => document.getElementById(id);
const localDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const unitSeconds = () => $("timeUnit").value === "hours" ? 3600 : 60;
const displayNumber = (value) => Number(Number(value).toFixed(10));
const hoursMinutes = () => $("timeUnit").value === "hoursMinutes";
const unitLabel = () => hoursMinutes() ? "HH:MM" : $("timeUnit").value === "hours" ? "Hrs" : "Min";
const durationValue = (secs) => {
  if (!hoursMinutes()) return displayNumber(secs / unitSeconds());
  const minutes = Math.round(Math.max(0, secs) / 60);
  return Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
};
const durationSeconds = (value) => {
  if (!hoursMinutes()) return Math.max(0, Number(value) || 0) * unitSeconds();
  const match = /^(\d+):([0-5]\d)$/.exec(String(value).trim());
  return match ? (Number(match[1]) * 60 + Number(match[2])) * 60 : 0;
};
function configureDurationInput(input) {
  const useHoursMinutes = hoursMinutes();
  const type = useHoursMinutes ? "text" : "number";
  if (input.type !== type) {
    // Clear the old format before Chrome validates it against the new type.
    input.value = "";
    input.type = type;
  }
  if (useHoursMinutes) {
    input.placeholder = "HH:MM";
    input.pattern = "[0-9]+:[0-5][0-9]";
  } else {
    input.removeAttribute("placeholder");
    input.removeAttribute("pattern");
  }
}
const fmt = (secs) => hoursMinutes() ? durationValue(secs) :
  `${Number((Math.max(0, secs) / unitSeconds()).toFixed(2))} ${unitLabel()}`;
const dateTime = (ms) =>
  new Date(ms).toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const clockTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const clockInputValue = (ms) => {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};
const calculatorModes = {
  manual: { label: "Manual", unpaidKey: "manualTotalUnpaid" },
  paychex: {
    label: "Paychex",
    unpaidKey: "paychexUnpaidOverride",
    provider: {
      origin: "https://paychex.centralservers.com",
      bridge: "bridge-paychex.js",
      normalizationVersion: 2,
      summarize: (...args) => window.summarizePaychexTimecard(...args),
    },
  },
};
const defaultMode = "manual";
let mode = defaultMode;
const currentMode = () => calculatorModes[mode];
const hasProvider = () => Boolean(currentMode().provider);
const providerUrl = (provider) => provider.origin + "/*";
const unpaidKeys = Object.values(calculatorModes).map(({ unpaidKey }) => unpaidKey);
let data = null;
let refreshId = 0;
let integrationQueue = Promise.resolve();
let capturePaused = false;
const isDaily = () => $("periodMode").value === "day";
const useWeeklyClockOut = () => $("weeklyPaidEntry").value === "clockOut";
function setStatus(message, error = false) {
  $("status").textContent = message;
  $("status").dataset.state = error ? "error" : "ok";
}
let unpaidValues = {};
const gatheredClockIn = () => Number.isFinite(data?.inputs?.firstClockIn) &&
  Math.abs(data.inputs.firstClockIn) <= 8640000000000000 ? data.inputs.firstClockIn : null;
const gatheredUnpaid = () => data?.inputs?.todayRecords > 0 &&
  Number.isFinite(data.inputs.totalUnpaid) && data.inputs.totalUnpaid >= 0 ? data.inputs.totalUnpaid : null;
const useClockInput = () => $("manualEnabled").checked || gatheredClockIn() === null;
const useUnpaidInput = () => $("unpaidOverride").checked || gatheredUnpaid() === null;
// Saved unpaid values remain minutes, regardless of the displayed unit.
const unpaidMinutes = () => durationSeconds($("break").value) / 60;
function updateUnpaidInput(restoreValue = true) {
  const hours = $("timeUnit").value === "hours";
  configureDurationInput($("break"));
  $("breakLabel").textContent = `Unpaid time (${unitLabel()})`;
  const entered = useUnpaidInput();
  const gathered = gatheredUnpaid();
  $("unpaidOverrideLabel").hidden = !hasProvider();
  $("break").hidden = !entered;
  $("providerUnpaid").hidden = entered;
  $("providerUnpaid").textContent = gathered === null ? "?" : fmt(gathered);
  $("break").max = hours ? "8" : "480";
  if (restoreValue) {
    $("break").value = durationValue(Number(unpaidValues[currentMode().unpaidKey]) * 60);
  }
}
const periodTargets = { week: "40", day: "8" };
let dailyTargetOverride = {};
const defaultDailyTarget = () => Math.max(0, Number(periodTargets.day) || 0) * 3600;
const dailyTargetSeconds = () => dailyTargetOverride.enabled
  ? dailyTargetOverride.seconds ?? defaultDailyTarget() : defaultDailyTarget();

function updateDailyTargetInput() {
  const input = $("paidTargetInput");
  const enabled = dailyTargetOverride.enabled === true;
  $("paidTargetOverride").checked = enabled;
  $("paidTargetLabel").textContent = enabled ? `Paid target today (${unitLabel()})` : "Paid target today";
  input.hidden = !enabled;
  $("worked").hidden = enabled;
  configureDurationInput(input);
  input.max = 86400 / unitSeconds();
  input.setCustomValidity("");
  input.value = durationValue(dailyTargetSeconds());
}

function updateClockInput() {
  const manual = useClockInput();
  const gathered = gatheredClockIn();
  $("clockOverrideLabel").hidden = !hasProvider();
  $("manualIn").hidden = !manual;
  $("manualIn").required = manual;
  $("providerClockIn").hidden = manual;
  $("providerClockIn").textContent = gathered === null ? "?" : clockTime(gathered);
}

function refresh(requestAccess = false, resumeCapture = false, modeSaved) {
  const source = mode;
  const { label, provider } = currentMode();
  const url = provider && providerUrl(provider);
  const paused = capturePaused && !resumeCapture;
  // Request immediately from the click/change handler to preserve the user gesture.
  const access = provider && !paused
    ? (requestAccess ? chrome.permissions.request({ origins: [url] }) : chrome.permissions.contains({ origins: [url] }))
      .catch((error) => ({ error }))
    : true;
  const requestId = ++refreshId;
  const isCurrent = () => requestId === refreshId;
  $("modeSubtitle").textContent = `Mode: ${label}`;
  for (const id of ["clockProviderHelp", "unpaidProviderHelp"]) $(id).hidden = !provider;
  for (const notice of document.querySelectorAll("[data-mode-notice]")) {
    notice.hidden = notice.dataset.modeNotice !== source;
  }
  setStatus(provider ? `Reading ${label} timecard…` : "");
  data = null;
  $("refresh").disabled = false;
  $("refresh").textContent = provider ? `Refresh from ${label}` : "Recalculate";
  $("providerUpdate").hidden = true;
  updateUnpaidInput();
  calculate();

  integrationQueue = integrationQueue.catch(() => {}).then(async () => {
    if (!isCurrent()) return;
    try {
      if (modeSaved) {
        const saved = await modeSaved;
        if (saved?.error) throw saved.error;
        if (!isCurrent()) return;
      }
      if (!provider) {
        // Cleanup must not block local calculations.
        await configureCapture().catch(() => {});
        await stopIntegrations().catch(() => {});
        return;
      }
      if (modeSaved) {
        // Remove the previous provider's registered scripts even if the new provider has no open tab.
        await configureCapture(source, false);
        if (!isCurrent()) return;
      }
      if (paused) {
        setStatus(`${label} capture is paused. Click Refresh from ${label} to resume.`);
        return;
      }
      await loadCachedTimecard(source, provider, label, isCurrent);
      if (!isCurrent()) return;
      const tabs = await chrome.tabs.query({ url });
      if (!isCurrent()) return;
      const tab = tabs.find((tab) => tab.active) || tabs[0];
      if (!tab) {
        if (!data) setStatus(`Sign in to ${label} and open your timecard, then refresh.`, true);
        return;
      }
      const granted = await access;
      if (!isCurrent()) return;
      if (granted?.error) throw granted.error;
      if (!granted) {
        if (!data) setStatus(`Refresh to allow ${label} access. If Chrome doesn't prompt you, enable ${label} under Site access in the extension settings.`, true);
        return;
      }
      if (capturePaused) {
        await chrome.storage.local.remove("capturePaused");
        capturePaused = false;
        if (!isCurrent()) return;
      }
      await configureCapture(source);
      if (!isCurrent()) return;
      // A stale or inaccessible tab must not block reading another provider tab.
      await stopIntegrations().catch(() => {});
      if (!isCurrent()) return;
      $("refresh").disabled = true;
      for (const { js, world } of captureScripts(source)) {
        if (!isCurrent()) return;
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: js, world });
      }
      if (!isCurrent()) return;
      await loadCachedTimecard(source, provider, label, isCurrent);
      if (isCurrent() && !data) setStatus(`No timecard data. Reload the timecard in ${label}, then refresh.`, true);
    } catch (error) {
      if (isCurrent()) setStatus(error.message, true);
    } finally {
      if (isCurrent()) $("refresh").disabled = false;
    }
  });
  return integrationQueue;
}

function captureScripts(source) {
  const provider = calculatorModes[source]?.provider;
  if (!provider) return [];
  return [
    { id: `work-time-${source}-relay`, js: ["relay.js"], world: "ISOLATED" },
    { id: `work-time-${source}-bridge`, js: [provider.bridge], world: "MAIN" },
  ];
}

// Capture at document_start so a full page reload does not lose the timecard response.
async function configureCapture(source, register = true) {
  const provider = calculatorModes[source]?.provider;
  const scripts = captureScripts(source).map((script) => ({
    ...script, matches: [providerUrl(provider)], runAt: "document_start", persistAcrossSessions: true,
  }));
  const ids = Object.keys(calculatorModes).flatMap((mode) => captureScripts(mode).map(({ id }) => id));
  const installed = await chrome.scripting.getRegisteredContentScripts({ ids });
  const matches = (a, b) => a.id === b.id && a.js?.join() === b.js.join() && a.matches?.join() === b.matches.join();
  const obsolete = installed.filter((current) => !scripts.some((script) => matches(current, script)));
  if (obsolete.length) await chrome.scripting.unregisterContentScripts({ ids: obsolete.map(({ id }) => id) });
  if (!register) return;
  if (!provider) {
    await chrome.storage.local.remove("captureProvider");
    return;
  }
  // The relay needs this binding on page reloads even when the popup is closed.
  const { origin, normalizationVersion } = provider;
  await chrome.storage.local.set({ captureProvider: { source, origin, normalizationVersion } });
  const missing = scripts.filter((script) => !installed.some((current) => matches(current, script)));
  if (missing.length) await chrome.scripting.registerContentScripts(missing);
}

// Stop installed integrations across all registered provider tabs before starting one.
async function stopIntegrations() {
  const urls = Object.values(calculatorModes).flatMap(({ provider }) => provider ? [providerUrl(provider)] : []);
  const tabs = urls.length ? await chrome.tabs.query({ url: urls }) : [];
  await Promise.all(tabs.map(async (tab) => {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: "ISOLATED",
        func: async () => { await window.__workTimeRelayV1?.stop(); },
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: "MAIN",
        func: () => window.__workTimeBridge?.stop(),
      });
    } catch (error) {
      // A closed or navigated tab no longer has a running integration.
      const current = await chrome.tabs.get(tab.id).catch(() => null);
      if (current && urls.some((url) => current.url?.startsWith(url.slice(0, -1)))) throw error;
    }
  }));
}

const clockMinutes = (s) => {
  if (!/^\d{2}:\d{2}$/.test(s || "")) return null;
  const [h, m] = s.split(":").map(Number);
  return h < 24 && m < 60 ? h * 60 + m : null;
};
function clockOnDate(date, value) {
  const minutes = clockMinutes(value);
  return minutes === null ? null : new Date(date.getFullYear(), date.getMonth(), date.getDate(),
    Math.floor(minutes / 60), minutes % 60).getTime();
}

// Break timing is unavailable: subtract the entered total from elapsed shift time.
const elapsedPaid = (start, unpaid, now) => Math.max(0, (now - start) / 1000 - unpaid);
function remainingPaid(start, paid, unpaid, now) {
  return Math.max(0, paid - elapsedPaid(start, unpaid, now));
}
const countdownSeconds = (estimate) => $("countdownMode").value === "elapsed" ? estimate.remaining : estimate.workingRemaining;

function shiftEstimate(start, target, unpaid, now) {
  const out = start + (target + unpaid) * 1000;
  return { out, remaining: Math.max(0, (out - now) / 1000), workingRemaining: remainingPaid(start, target, unpaid, now) };
}

// Allocate remaining paid time to scheduled days rather than one continuous shift.
function weeklyEstimate(start, target, unpaid, now, dates, dayPlan) {
  let left = target;
  const today = localDay(new Date(start));
  let workingRemaining = 0;
  for (const date of dates) {
    const key = localDay(date);
    if (key < today) continue;
    const plan = dayPlan(key);
    const clock = key === today ? new Date(start) : new Date(date);
    if (key !== today) {
      const fallback = new Date(start);
      const minutes = plan.clock ?? fallback.getHours() * 60 + fallback.getMinutes();
      clock.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    }
    const dayUnpaid = key === today ? unpaid : plan.unpaid ?? unpaid;
    const plannedOut = clockOnDate(date, plan.clockOut);
    const hasPlannedOut = plannedOut !== null && plannedOut >= clock.getTime();
    const dayTarget = hasPlannedOut
      ? Math.max(0, (plannedOut - clock.getTime()) / 1000 - dayUnpaid)
      : plan.paidTarget;
    if (dayTarget <= 0) continue;
    const paid = Math.min(left, dayTarget);
    workingRemaining += remainingPaid(clock.getTime(), paid, dayUnpaid, now);
    left -= paid;
    if (left <= 0) {
      const out = clock.getTime() + (paid + dayUnpaid) * 1000;
      return { out, remaining: Math.max(0, (out - now) / 1000), workingRemaining };
    }
  }
  return null;
}

let weeklyValues = {};
function weekDates(date = new Date()) {
  const first = new Date(date);
  first.setHours(0, 0, 0, 0);
  first.setDate(first.getDate() - ((first.getDay() - Number($("start").value) + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(first); date.setDate(date.getDate() + i); return date;
  });
}
function weeklyField(date, field) {
  const saved = weeklyValues[mode]?.[date] || {};
  const gathered = data?.inputs?.days?.[date]?.[field];
  const manual = saved[field + "Override"] === true || !Number.isFinite(gathered);
  return { saved, manual, value: manual ? saved[field] ?? (field === "totalUnpaid" ? 0 : "") : gathered };
}
function weeklyClockOutOverride(date, now) {
  if (!useWeeklyClockOut() || localDay(date) > localDay(now)) return null;
  const key = localDay(date);
  const clockOut = weeklyField(key, "lastClockOut");
  if (!clockOut.manual) return null;
  const out = clockOnDate(date, clockOut.value);
  if (out === null || out > now.getTime()) return null;
  const clockIn = weeklyField(key, "firstClockIn");
  const start = clockIn.manual ? clockOnDate(date, clockIn.value) : clockIn.value;
  if (start === null || out < start) return null;
  const unpaid = weeklyField(key, "totalUnpaid");
  const unpaidSeconds = Number(unpaid.value) * (unpaid.manual ? 60 : 1);
  return { out, paid: Math.max(0, (out - start) / 1000 - unpaidSeconds) };
}
function weeklyPaidTarget(date) {
  const key = localDay(date);
  const values = weeklyValues[mode]?.[key] || {};
  const recorded = key < localDay(new Date()) && data?.inputs
    ? data.inputs.days?.[key]?.paidSeconds ?? 0 : null;
  if (recorded !== null && (useWeeklyClockOut() || values.paidTargetOverride !== true)) return recorded;
  const saved = values.paidTarget;
  if (Number.isFinite(saved) && saved >= 0) return saved;
  if (recorded !== null) return recorded;
  return date.getDay() === 0 || date.getDay() === 6 ? 0 : defaultDailyTarget();
}
function weeklyPreviousPaid(dates, today, now) {
  return dates.filter((date) => localDay(date) < today)
    .reduce((total, date) => total + (weeklyClockOutOverride(date, now)?.paid ?? weeklyPaidTarget(date)), 0);
}
function renderWeek(today, dates) {
  const daily = isDaily();
  $("dailyInputs").hidden = !daily;
  $("weeklyInputs").hidden = $("weeklyHelpDisclosure").hidden = daily;
  document.documentElement.classList.toggle("weekly", !daily);
  if (daily) return;
  const provider = currentMode().provider;
  const table = $("weekTable");
  table.tHead?.remove();
  table.tBodies[0]?.remove();
  const header = table.createTHead().insertRow();
  const corner = document.createElement("th"); corner.textContent = "Day"; header.append(corner);
  for (const date of dates) {
    const th = document.createElement("th"); th.scope = "col";
    th.textContent = date.toLocaleDateString([], { weekday: "short" });
    const small = document.createElement("small");
    small.textContent = date.toLocaleDateString([], { month: "numeric", day: "numeric" }); th.append(small);
    if (localDay(date) === today) {
      th.className = "today";
      th.setAttribute("aria-current", "date");
    }
    header.append(th);
  }
  const body = table.createTBody();
  const paidRow = useWeeklyClockOut() ? ["lastClockOut", "Clock-out"] : ["paidTarget", provider ? "Paid time / target" : "Paid target"];
  for (const [field, label] of [["firstClockIn", "Clock-in"], ["totalUnpaid", "Unpaid"], paidRow]) {
    const row = body.insertRow(), heading = document.createElement("th"); heading.scope = "row";
    const clock = field === "firstClockIn" || field === "lastClockOut";
    heading.textContent = clock ? label : `${label} (${unitLabel()})`; row.append(heading);
    for (const date of dates) {
      const key = localDay(date);
      const state = weeklyField(key, field), cell = row.insertCell();
      const wrap = document.createElement("div"); wrap.className = "week-value";
      const name = `${date.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })} ${label}`;
      const save = (property, value) => {
        weeklyValues[mode] ??= {}; weeklyValues[mode][key] ??= {};
        weeklyValues[mode][key][property] = value;
        chrome.storage.local.set({ weeklyValues });
        calculate(property !== field);
      };
      const overrideKey = field + "Override";
      const overridden = state.saved[overrideKey] === true;
      if (provider) {
        const control = document.createElement("label"); control.className = "override-label";
        const check = document.createElement("input"); check.type = "checkbox";
        check.checked = overridden;
        check.setAttribute("aria-label", `Manual override: ${name}`);
        check.addEventListener("change", () => {
          const focused = document.activeElement === check;
          const rowIndex = row.rowIndex, cellIndex = cell.cellIndex;
          save(overrideKey, check.checked);
          // Recalculation redraws the weekly grid and replaces the checkbox.
          if (focused) table.rows[rowIndex].cells[cellIndex].querySelector(".override-label input").focus({ preventScroll: true });
        });
        control.append(check); wrap.append(control);
      }
      if (field === "paidTarget") {
        if (provider && !overridden) {
          const value = document.createElement("span"); value.textContent = fmt(weeklyPaidTarget(date));
          wrap.append(value); cell.append(wrap); continue;
        }
        const input = document.createElement("input");
        configureDurationInput(input); input.min = "0"; input.step = "any";
        input.setAttribute("aria-label", `${name} (${unitLabel()})`);
        input.value = durationValue(weeklyPaidTarget(date));
        input.title = "Planned paid time. Set 0 for a day off; clear to use the default.";
        input.addEventListener("input", () => {
          if (!input.validity.valid) return;
          save(field, input.value === "" ? null : durationSeconds(input.value));
        });
        input.addEventListener("change", () => {
          if (input.reportValidity() && input.value === "") input.value = durationValue(weeklyPaidTarget(date));
        });
        wrap.append(input); cell.append(wrap); continue;
      }
      if (state.manual || field === "lastClockOut") {
        const input = document.createElement("input"); input.type = clock ? "time" : "number";
        input.setAttribute("aria-label", clock ? name : `${name} (${unitLabel()})`);
        if (field === "totalUnpaid") { configureDurationInput(input); input.min = "0"; input.step = "any"; }
        input.readOnly = !state.manual;
        input.value = !state.manual ? clockInputValue(state.value)
          : field === "totalUnpaid" ? durationValue(Number(state.value) * 60) : state.value;
        input.addEventListener("input", () => {
          if (input.readOnly || !input.validity.valid) return;
          save(field, field === "totalUnpaid" ? durationSeconds(input.value) / 60 : input.value);
        });
        input.addEventListener("change", () => {
          if (input.reportValidity() && field === "totalUnpaid" && input.value === "") input.value = durationValue(0);
        });
        wrap.append(input);
      } else {
        const value = document.createElement("span");
        value.textContent = clock ? clockTime(state.value) : fmt(state.value); wrap.append(value);
      }
      cell.append(wrap);
    }
  }
  const paidHelp = useWeeklyClockOut()
    ? (provider ? `${currentMode().label} shows the last clock-out when all punches for that day are closed. ` : "") +
      "Enter today's clock-out when you're done working. Enter a future day's planned clock-out after its clock-in to set that day's paid hours, or leave it blank to use the paid target. "
    : (provider ? "Completed days show recorded regular and overtime hours; today and future days show planned targets. "
      : "Past paid targets count as completed paid time. ") + "Set a paid target to 0 for a day off; clear it to restore the default. ";
  $("weekHelp").textContent = paidHelp + "Blank future clock-ins and unpaid times use today's values." + (provider ? " Check a field to override it; enter missing values directly." : "");
}

function calculate(redrawWeek = true) {
  updateClockInput();
  updateUnpaidInput(false);
  const now = new Date(), nowMs = now.getTime(), today = localDay(now);
  const dates = isDaily() ? [now] : weekDates(now);
  const begin = dates[0], lastDay = dates.at(-1);
  const first = localDay(begin), last = localDay(lastDay);
  const inputs = data?.inputs;
  if (inputs && (inputs.today !== today || inputs.first !== first || inputs.last !== last)) {
    refresh();
    return;
  }
  const target = isDaily() ? dailyTargetSeconds() : Math.max(0, Number(periodTargets.week) || 0) * 3600;
  const previous = isDaily() ? 0 : weeklyPreviousPaid(dates, today, now);
  const completedToday = isDaily() ? null : weeklyClockOutOverride(now, now);
  const todayTarget = Math.max(0, target - previous - (completedToday?.paid ?? 0));
  if (redrawWeek) renderWeek(today, dates);
  const weekClock = weeklyField(today, "firstClockIn"), weekUnpaid = weeklyField(today, "totalUnpaid");
  const takenUnpaid = gatheredUnpaid();
  const enteredUnpaid = unpaidMinutes() * 60;
  const totalUnpaid = !isDaily() ? Number(weekUnpaid.value) * (weekUnpaid.manual ? 60 : 1) : useUnpaidInput() ? enteredUnpaid : takenUnpaid;
  const start = !isDaily() ? (weekClock.manual ? clockOnDate(now, weekClock.value) : weekClock.value)
    : useClockInput() ? clockOnDate(now, $("manualIn").value) : gatheredClockIn();
  const validStart = start !== null && start <= nowMs;
  const estimate = !validStart ? null : isDaily()
    ? shiftEstimate(start, todayTarget, totalUnpaid, nowMs)
    : completedToday && todayTarget === 0 ? { out: completedToday.out, remaining: 0, workingRemaining: 0 }
    : weeklyEstimate(start, todayTarget, totalUnpaid, nowMs, dates, (date) => {
      const clock = weeklyField(date, "firstClockIn"), unpaid = weeklyField(date, "totalUnpaid");
      const hasUnpaid = !unpaid.manual || Object.hasOwn(unpaid.saved, "totalUnpaid");
      const clockOut = useWeeklyClockOut() && date > today ? weeklyField(date, "lastClockOut") : null;
      return {
        clock: clock.manual ? clockMinutes(clock.value) : new Date(clock.value).getHours() * 60 + new Date(clock.value).getMinutes(),
        clockOut: clockOut?.manual ? clockOut.value : null,
        paidTarget: completedToday && date === today ? 0 : weeklyPaidTarget(new Date(date + "T00:00:00")),
        unpaid: hasUnpaid ? Number(unpaid.value) * (unpaid.manual ? 60 : 1) : null,
      };
    });
  $("worked").textContent = fmt(todayTarget);
  $("remainingLabel").textContent = $("countdownMode").value === "elapsed"
    ? "Time until clock-out" : "Working time left";
  $("remaining").textContent = estimate ? fmt(countdownSeconds(estimate)) : "—";
  $("paidTodayMetric").hidden = !isDaily();
  if (isDaily()) {
    const capturedToday = inputs?.days?.[today];
    const paidToday = !useClockInput() && !useUnpaidInput() && Number.isFinite(capturedToday?.lastClockOut)
      ? capturedToday.paidSeconds : validStart ? elapsedPaid(start, totalUnpaid, nowMs) : null;
    $("paidToday").textContent = paidToday === null ? "—" : fmt(paidToday);
  }
  $("earlierPaidMetric").hidden = isDaily();
  $("earlierPaid").textContent = fmt(previous);
  const formatOut = isDaily() && estimate && localDay(new Date(estimate.out)) === today ? clockTime : dateTime;
  $("out").textContent = estimate ? formatOut(estimate.out) : validStart && !isDaily() ? "Target exceeds this week's planned hours" : "Enter today's clock-in";
  $("out").closest(".metrics").dataset.ready = String(Boolean(estimate));
  $("period").textContent = isDaily() ? "" :
    new Intl.DateTimeFormat([], { month: "short", day: "numeric", year: "numeric" }).formatRange(begin, lastDay);
  $("detail").textContent =
    (completedToday ? "Today's paid time: " + fmt(completedToday.paid) + ". " : "") +
    (hasProvider() && takenUnpaid === null ? "Unpaid time unavailable. Using your entered total. " : "") +
    (start !== null && !validStart ? "Clock-in must not be in the future. " : "");
}

async function loadCachedTimecard(source, provider, label, isCurrent) {
  const key = "capturedTimecard:" + source;
  const saved = await chrome.storage.local.get(key);
  if (!isCurrent()) return;
  const capture = saved[key];
  if (capture?.source !== source || capture.schemaVersion !== 1 ||
      capture.normalizationVersion !== provider.normalizationVersion || !Number.isSafeInteger(capture.at) || !Array.isArray(capture.entries)) return;
  const now = new Date();
  const today = localDay(now);
  const dates = isDaily() ? [now] : weekDates(now);
  const result = provider.summarize(capture, today, localDay(dates[0]), localDay(dates.at(-1)), now.getTime());
  data = result;
  $("providerUpdatedAt").textContent = new Date(result.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  $("providerUpdateHelp").textContent = `Open or reload your ${label} timecard to update.`;
  $("providerUpdate").hidden = false;
  const count = isDaily() ? result.inputs.todayRecords : result.entries.length;
  setStatus(count ? `${count} cached timecard ${count === 1 ? "record" : "records"} loaded.`
    : "The cached timecard has no records for this period.", !count);
  calculate();
}

document.addEventListener("DOMContentLoaded", async () => {
  const saved = await chrome.storage.local.get([
    "countdownMode",
    "weeklyPaidEntry",
    "weeklyValues",
    "darkMode",
    "themePalette",
    "mode",
    "periodMode",
    "dailyTarget",
    "dailyTargetOverride",
    "start",
    "target",
    "breakUnit",
    "timeUnit",
    ...unpaidKeys,
    "manualIn",
    "manualEnabled",
    "unpaidOverride",
    "capturePaused",
  ]);
  function applyTheme(dark, palette, cache = true) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("themePalette").value = palette;
    palette = $("themePalette").value || "blue";
    $("themePalette").value = palette;
    document.documentElement.dataset.palette = palette;
    $("darkMode").checked = dark;
    if (!cache) return;
    try {
      localStorage.setItem("darkMode", String(dark));
      localStorage.setItem("themePalette", palette);
    } catch {
      // Saving in chrome.storage still works without the optional paint cache.
    }
  }
  for (const id of ["countdownMode", "weeklyPaidEntry", "start"]) {
    $(id).addEventListener("change", () => {
      chrome.storage.local.set({ [id]: $(id).value });
      calculate();
    });
  }
  for (const id of ["themePalette", "darkMode"]) {
    $(id).addEventListener("change", () => {
      const darkMode = $("darkMode").checked;
      const themePalette = $("themePalette").value;
      applyTheme(darkMode, themePalette);
      chrome.storage.local.set({ darkMode, themePalette });
    });
  }
  for (const [value, mode] of Object.entries(calculatorModes)) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = mode.label;
    $("mode").append(option);
  }
  $("mode").addEventListener("change", () => {
    mode = $("mode").value;
    refresh(true, false, chrome.storage.local.set({ mode }).catch((error) => ({ error })));
  });
  const periodToggle = $("periodToggle");
  function updatePeriodToggle() {
    periodToggle.textContent = isDaily() ? "Daily" : "Weekly";
    periodToggle.title = isDaily() ? "Switch to weekly calculation" : "Switch to daily calculation";
  }
  function changePeriod(value) {
    $("periodMode").value = value;
    updatePeriodToggle();
    chrome.storage.local.set({ periodMode: value });
    if (!hasProvider()) calculate();
    else refresh();
  }
  $("periodMode").addEventListener("change", () => changePeriod($("periodMode").value));
  periodToggle.addEventListener("click", () => changePeriod(isDaily() ? "week" : "day"));
  function updateTimeInputs() {
    for (const [period, id, max] of [["week", "weeklyTarget", 168], ["day", "dailyTarget", 24]]) {
      configureDurationInput($(id));
      $(id).value = durationValue(Number(periodTargets[period]) * 3600);
      $(id).max = max * 3600 / unitSeconds();
      $(id + "Label").textContent = (period === "week" ? "Weekly" : "Daily") + ` target (${unitLabel()})`;
    }
    updateUnpaidInput();
    updateDailyTargetInput();
  }
  function restoreWorkInputs(saved) {
    weeklyValues = saved.weeklyValues || {};
    dailyTargetOverride = saved.dailyTargetOverride || {};
    unpaidValues = Object.fromEntries(unpaidKeys.map((key) => [key, saved[key] ?? "0"]));
    $("manualIn").value = saved.manualIn ?? "";
    $("manualEnabled").checked = !!saved.manualEnabled;
    $("unpaidOverride").checked = !!saved.unpaidOverride;
  }
  function restoreSettings(saved) {
    capturePaused = saved.capturePaused === true;
    mode = Object.hasOwn(calculatorModes, saved.mode) ? saved.mode : defaultMode;
    $("mode").value = mode;
    $("periodMode").value = saved.periodMode === "week" ? "week" : "day";
    $("countdownMode").value = saved.countdownMode === "elapsed" ? "elapsed" : "working";
    $("weeklyPaidEntry").value = saved.weeklyPaidEntry === "duration" ? "duration" : "clockOut";
    $("start").value = saved.start ?? "0";
    const unit = saved.timeUnit ?? saved.breakUnit;
    $("timeUnit").value = ["minutes", "hours"].includes(unit) ? unit : "hoursMinutes";
    periodTargets.week = saved.target ?? "40";
    periodTargets.day = saved.dailyTarget ?? "8";
    applyTheme(saved.darkMode === true, saved.themePalette, saved.darkMode != null || saved.themePalette != null);
    restoreWorkInputs(saved);
    updatePeriodToggle();
    updateTimeInputs();
  }
  $("timeUnit").addEventListener("change", () => {
    updateTimeInputs();
    chrome.storage.local.set({ timeUnit: $("timeUnit").value });
    calculate();
  });
  for (const [period, id, storageKey] of [["week", "weeklyTarget", "target"], ["day", "dailyTarget", "dailyTarget"]]) {
    $(id).addEventListener("change", () => {
      if (!$(id).reportValidity()) return;
      periodTargets[period] = durationSeconds($(id).value) / 3600;
      chrome.storage.local.set({ [storageKey]: periodTargets[period] });
      if (period === "day") updateDailyTargetInput();
      calculate();
    });
  }
  $("break").addEventListener("input", () => {
    if (!$("break").validity.valid) return;
    const value = unpaidMinutes();
    const { unpaidKey } = currentMode();
    unpaidValues[unpaidKey] = value;
    chrome.storage.local.set({ [unpaidKey]: value });
    calculate();
  });
  $("break").addEventListener("change", () => $("break").reportValidity());
  const paidTargetInput = $("paidTargetInput");
  $("paidTargetOverride").addEventListener("change", (event) => {
    dailyTargetOverride.enabled = event.target.checked;
    chrome.storage.local.set({ dailyTargetOverride });
    updateDailyTargetInput();
    calculate();
  });
  paidTargetInput.addEventListener("input", () => {
    const seconds = durationSeconds(paidTargetInput.value);
    paidTargetInput.setCustomValidity(seconds > 86400 ? "Enter a paid target of 24 hours or less." : "");
    if (!paidTargetInput.validity.valid) return;
    dailyTargetOverride.seconds = paidTargetInput.value === "" ? null : seconds;
    chrome.storage.local.set({ dailyTargetOverride });
    calculate();
  });
  paidTargetInput.addEventListener("change", () => {
    if (paidTargetInput.reportValidity() && paidTargetInput.value === "") updateDailyTargetInput();
  });
  function showSettings(show) {
    $("calculatorPage").hidden = show;
    $("settingsPage").hidden = !show;
    $("openSettings").hidden = show;
    $("closeSettings").hidden = !show;
    $("openSettings").setAttribute("aria-expanded", String(show));
    $("pageTitle").textContent = show ? "Settings" : "Work Time Left";
    $("modeRow").hidden = show;
    (show ? $("closeSettings") : $("openSettings")).focus();
  }
  const overrideTooltip = $("overrideTooltip");
  let tooltipAnchor = null;
  let dismissedOverride = null;
  function hideOverrideTooltip() {
    tooltipAnchor = null;
    overrideTooltip.hidden = true;
  }
  function updateOverrideTooltip(anchor) {
    const name = anchor?.querySelector("input").getAttribute("aria-label") ?? null;
    if (name !== dismissedOverride) dismissedOverride = null;
    if (anchor === tooltipAnchor) return;
    hideOverrideTooltip();
    if (!anchor || name === dismissedOverride) return;
    tooltipAnchor = anchor;
    const bounds = anchor.getBoundingClientRect();
    overrideTooltip.hidden = false;
    const left = Math.max(4, Math.min(bounds.left, window.innerWidth - overrideTooltip.offsetWidth - 4));
    const top = bounds.bottom + 4 + overrideTooltip.offsetHeight <= window.innerHeight
      ? bounds.bottom + 4 : bounds.top - overrideTooltip.offsetHeight - 4;
    overrideTooltip.style.left = `${left}px`;
    overrideTooltip.style.top = `${Math.max(4, top)}px`;
  }
  function dismissOverrideTooltip(anchor) {
    // The accessible name stays stable if the weekly table replaces the control.
    dismissedOverride = anchor.querySelector("input").getAttribute("aria-label");
    hideOverrideTooltip();
  }
  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") updateOverrideTooltip(event.target.closest(".override-label"));
  });
  document.addEventListener("focusin", (event) => {
    if (event.target.matches(":focus-visible")) updateOverrideTooltip(event.target.closest(".override-label"));
    else hideOverrideTooltip();
  });
  document.addEventListener("click", (event) => {
    const anchor = event.target.closest(".override-label");
    if (anchor) dismissOverrideTooltip(anchor);
  }, true);
  $("calculatorPage").addEventListener("pointerleave", () => updateOverrideTooltip(null));
  document.addEventListener("scroll", hideOverrideTooltip, true);
  window.addEventListener("blur", hideOverrideTooltip);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && tooltipAnchor) dismissOverrideTooltip(tooltipAnchor);
  });
  for (const [buttonId, helpId] of [["clockHelpButton", "clockHelp"], ["unpaidHelpButton", "unpaidHelp"]]) {
    const button = $(buttonId), help = $(helpId);
    let pinned = false;
    let hoverTimer;
    const show = (visible) => {
      clearTimeout(hoverTimer);
      help.hidden = !visible;
      button.setAttribute("aria-expanded", String(visible));
    };
    button.addEventListener("mouseenter", () => {
      if (!pinned && window.matchMedia("(hover: hover)").matches) {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => show(true), 1000);
      }
    });
    button.addEventListener("mouseleave", () => { if (!pinned) show(false); });
    button.addEventListener("click", () => { pinned = !pinned; show(pinned); });
    button.addEventListener("blur", () => { pinned = false; show(false); });
    document.addEventListener("click", (event) => {
      if (!button.contains(event.target) && !help.contains(event.target)) {
        pinned = false;
        show(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { pinned = false; show(false); }
    });
  }
  $("openSettings").addEventListener("click", () => showSettings(true));
  $("closeSettings").addEventListener("click", () => showSettings(false));
  const clearDialog = $("clearCacheDialog"), confirmClear = $("confirmClearCache");
  const cancelClear = clearDialog.querySelector('[value="cancel"]'), cacheStatus = $("cacheStatus");
  const providerNames = new Intl.ListFormat().format(
    Object.values(calculatorModes).filter(({ provider }) => provider).map(({ label }) => label)
  );
  $("cacheHelp").textContent = `Clear cache deletes saved work inputs and ${providerNames} records. Clear data also resets all settings.`;
  let resetSettings = false;
  for (const id of ["clearCache", "clearData"]) {
    $(id).addEventListener("click", () => {
      resetSettings = id === "clearData";
      $("clearCacheTitle").textContent = resetSettings ? "Clear all extension data?" : "Clear saved work data?";
      $("clearCacheHelp").textContent = resetSettings
        ? `Permanently delete saved work inputs and ${providerNames} records, reset all settings, and return to ${calculatorModes[defaultMode].label} mode.`
        : `Delete saved work inputs and ${providerNames} records. Settings are kept and ${providerNames} capture pauses until you refresh.`;
      confirmClear.textContent = $(id).textContent;
      cacheStatus.textContent = "";
      clearDialog.showModal();
    });
  }
  clearDialog.addEventListener("cancel", (event) => {
    if (confirmClear.disabled) event.preventDefault();
  });
  confirmClear.addEventListener("click", async () => {
    confirmClear.disabled = cancelClear.disabled = true;
    confirmClear.textContent = "Clearing?";
    try {
      ++refreshId;
      await integrationQueue;
      capturePaused = true;
      await chrome.storage.local.set({ capturePaused });
      await configureCapture();
      await stopIntegrations();
      if (resetSettings) {
        await chrome.storage.local.clear();
      } else {
        const stored = await chrome.storage.local.get(null);
        const inputs = ["weeklyValues", "dailyTargetOverride", "manualIn", "manualEnabled",
          "unpaidOverride", ...unpaidKeys, "paychexAdditionalUnpaid", "break"];
        await chrome.storage.local.remove(Object.keys(stored).filter((key) =>
          inputs.includes(key) || key.startsWith("capturedTimecard:")));
      }
      try {
        if (resetSettings) localStorage.clear();
        else {
          localStorage.removeItem("darkMode");
          localStorage.removeItem("themePalette");
        }
      } catch {
        // The appearance cache is optional.
      }
      if (resetSettings) restoreSettings({});
      else {
        restoreWorkInputs({});
        updateDailyTargetInput();
      }
      $("providerUpdatedAt").textContent = "";
      refresh();
      cacheStatus.textContent = resetSettings ? "All data cleared. Default settings restored." : "Saved work data cleared.";
      cacheStatus.dataset.state = "ok";
    } catch {
      $("refresh").disabled = false;
      cacheStatus.textContent = "Could not clear data. Try again.";
      cacheStatus.dataset.state = "error";
    } finally {
      clearDialog.close();
      confirmClear.disabled = cancelClear.disabled = false;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !clearDialog.open && !$("settingsPage").hidden) showSettings(false);
  });
  $("unpaidOverride").addEventListener("change", () => {
    chrome.storage.local.set({ unpaidOverride: $("unpaidOverride").checked });
    updateUnpaidInput();
    calculate();
  });
  $("manualIn").addEventListener("input", () => {
    if ($("manualIn").validity.badInput) return;
    chrome.storage.local.set({ manualIn: $("manualIn").value });
    calculate();
  });
  $("manualEnabled").addEventListener("change", () => {
    chrome.storage.local.set({ manualEnabled: $("manualEnabled").checked });
    calculate();
  });
  $("refresh").addEventListener("click", () => refresh(true, true));
  restoreSettings(saved);
  refresh();
  setInterval(() => {
    if (!clearDialog.open && !$("weekTable").contains(document.activeElement)) calculate();
  }, 30000);
}, { once: true });
