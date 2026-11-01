/*
 * Chase Offers helper — paste into Chrome's console, or use the bookmarklet.
 * Opens a preview panel. Nothing is added until you press an Add button.
 * Works on the currently selected account only. Never switches accounts.
 * Console controls: chaseOffersHelper.preview(), .start(1), .start(), .stop()
 * Refresh before first use to stop any older console script that is still running.
 */
(() => {
  "use strict";

  const VERSION = "2026-11-01.1";
  const HUB = "/dashboard/merchantOffers/offer-hub";
  const DETAIL = "/dashboard/merchantOffers/offer-activated/";
  const TILE = 'a[role="button"][data-testid="commerce-tile"]';
  const PLUS = '[data-testid="commerce-tile-button"]';
  const ADDED = '[data-testid="offer-tile-alert-container-success"]';
  const MAX_OFFERS = 200;
  const TIMEOUT_MS = 20000;
  const PAUSE_MS = 1600;

  function route() {
    const hash = location.hash.slice(1);
    const q = hash.indexOf("?");
    return {
      path: q < 0 ? hash : hash.slice(0, q),
      account: new URLSearchParams(q < 0 ? "" : hash.slice(q + 1)).get("accountId")
    };
  }

  if (location.protocol !== "https:" || location.hostname !== "secure.chase.com") {
    throw new Error("Open the Chase Offers grid at https://secure.chase.com first.");
  }
  if (window.chaseOffersHelper?.running) {
    console.warn("Chase Offers helper is already running. Use chaseOffersHelper.stop() to stop it.");
    return;
  }
  window.chaseOffersHelper?.close?.();

  const initialRoute = route();
  const initialPage = location.pathname;
  if (initialRoute.path !== HUB || !initialRoute.account) {
    throw new Error("Open All offers for your chosen account, then run this helper again.");
  }

  const state = { running: false, abort: null, report: null };
  const host = document.createElement("div");
  host.id = "chase-offers-helper-panel";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:calc(100vw - 32px)";
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = `
    <style>
      :host{color-scheme:light;font:14px/1.45 system-ui,sans-serif;color:#17212c}
      section{box-sizing:border-box;width:340px;max-width:calc(100vw - 32px);padding:18px;background:white;border:1px solid #bac5d0;border-radius:14px;box-shadow:0 8px 32px #0003}
      h2{margin:0 0 8px;font-size:17px}p{margin:8px 0;white-space:pre-line}
      button{font:inherit;border-radius:7px;padding:8px 11px;border:1px solid #a8b7c5;background:#fff;color:#17212c;cursor:pointer;margin:4px 4px 0 0}
      button.primary{background:#005eb8;color:white;border-color:#005eb8}button:disabled{opacity:.5;cursor:default}
      small{display:block;color:#526171;margin-top:9px}.close{float:right;padding:0 5px;margin:0;border:0;font-size:20px}
    </style>
    <section aria-label="Chase Offers helper">
      <button class="close" id="close" aria-label="Close helper">×</button>
      <h2>Chase Offers helper</h2>
      <p id="scope">Selected account only</p>
      <p id="status" role="status" aria-live="polite">Reading offers…</p>
      <button id="preview">Refresh preview</button>
      <button id="one">Add 1 test offer</button>
      <button class="primary" id="all">Add available offers</button>
      <button id="stop" disabled>Stop</button>
      <small>Keep this tab active while adding. An uncertain result stops the run.</small>
    </section>`;
  document.body.append(host);
  const el = (id) => ui.getElementById(id);
  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();

  function guard(allowDetailId = null) {
    const current = route();
    if (location.protocol !== "https:" || location.hostname !== "secure.chase.com" ||
        location.pathname !== initialPage || current.account !== initialRoute.account) {
      throw new Error("The page or selected account changed. Run the helper again on the intended account.");
    }
    if (current.path === HUB) return "hub";
    if (allowDetailId && current.path.startsWith(DETAIL) &&
        decodeURIComponent(current.path.slice(DETAIL.length)) === allowDetailId) return "detail";
    throw new Error("The page changed unexpectedly. Return to All offers and refresh the preview.");
  }

  function grid(required = true) {
    const containers = document.querySelectorAll('[data-testid="grid-items-container"]');
    if (!required && containers.length === 0) return null;
    if (containers.length !== 1) throw new Error("The offers grid is missing or ambiguous. Return to All offers.");
    return containers[0];
  }

  function isAdded(card) {
    return !!card.querySelector(ADDED) || /\bSuccess Added\b/i.test(card.getAttribute("aria-label") || "");
  }

  function snapshot() {
    guard();
    const cards = [...grid().querySelectorAll(TILE)];
    const seen = new Set();
    const positions = new Set();
    const totals = new Set();
    const rows = cards.map((card) => {
      const label = card.getAttribute("aria-label") || "";
      const ordinal = label.match(/^(\d+) of (\d+)\b/);
      if (!card.id || seen.has(card.id) || !ordinal) {
        throw new Error("Offer IDs or labels changed. Stopping instead of guessing.");
      }
      seen.add(card.id);
      positions.add(Number(ordinal[1]));
      totals.add(Number(ordinal[2]));
      const added = isAdded(card);
      const plusCount = card.querySelectorAll(PLUS).length;
      if ((added && plusCount > 0) || (!added && plusCount !== 1)) {
        throw new Error("An offer has an unfamiliar activation state. Wait for loading to finish and refresh the preview.");
      }
      return {
        id: card.id,
        offer: label.replace(/^\d+ of \d+\s+/, "").trim(),
        status: added ? "already added" : "available"
      };
    });
    // The inspected Chase UI mounts the whole grid, even before images load.
    // Refuse partial grids rather than silently reporting that all offers were handled.
    const expected = [...totals][0];
    if (!rows.length || totals.size !== 1 || expected !== rows.length ||
        positions.size !== expected || [...positions].some((n) => n < 1 || n > expected)) {
      throw new Error("The complete grid is not loaded. Scroll through All offers, then refresh the preview.");
    }
    return rows;
  }

  function setBusy(busy) {
    for (const id of ["preview", "one", "all", "close"]) el(id).disabled = busy;
    el("stop").disabled = !busy;
  }

  function showPreview() {
    if (state.running) return state.report;
    try {
      const rows = snapshot();
      const available = rows.filter((r) => r.status === "available").length;
      el("status").textContent = `${rows.length} offers · ${rows.length - available} already added\n${available} available to add`;
      // Read the account heading, not its internal account identifier.
      const heading = [...document.querySelectorAll("h2")].map(text).find((s) => /\(\.\.\.\d{4}\)/.test(s));
      el("scope").textContent = heading ? `Only ${heading}` : "Only the account currently selected in Chase";
      el("one").disabled = el("all").disabled = available === 0;
      el("all").textContent = `Add ${Math.min(available, MAX_OFFERS)} available offers`;
      state.report = { mode: "preview", total: rows.length, available, rows };
      console.info("Chase Offers preview:", { total: rows.length, alreadyAdded: rows.length - available, available });
      return state.report;
    } catch (error) {
      el("status").textContent = error.message;
      el("one").disabled = el("all").disabled = true;
      console.warn("Chase Offers preview:", error.message);
      return null;
    }
  }

  function check(signal, id) {
    signal.throwIfAborted();
    if (document.visibilityState !== "visible") throw new Error("The Chase tab is no longer active. Return to it and refresh the preview.");
    return guard(id);
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const cancel = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", cancel);
        resolve();
      }, ms);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }

  async function until(predicate, signal, id, message) {
    const end = Date.now() + TIMEOUT_MS;
    do {
      check(signal, id);
      const value = predicate();
      if (value) return value;
      await sleep(200, signal);
    } while (Date.now() < end);
    throw new Error(message);
  }

  function cardById(id, required = true) {
    // Do not interpolate IDs containing ':' into a CSS selector.
    const container = grid(required);
    return container && [...container.querySelectorAll(TILE)].find((card) => card.id === id);
  }

  function visible(node) {
    if (!node?.isConnected) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" &&
      style.visibility === "visible" && Number(style.opacity) > 0;
  }

  async function returnFromDetail(id, signal) {
    const back = await until(() => route().path === HUB ? "already hub" :
      document.querySelector('[data-testid="backNavigation"]')
        ?.shadowRoot?.querySelector('button#back-button[aria-label="Back"]'), signal, id,
    "Chase's Back button could not be found. Return to All offers manually.");
    if (check(signal, id) === "hub") return;
    if (!visible(back) || back.disabled) throw new Error("Chase's Back button is not ready.");
    back.click();
    await until(() => route().path === HUB && grid(false),
      signal, id, "Chase did not return to the offer grid. Return manually before trying again.");
  }

  async function confirmAdded(id, signal) {
    const outcome = await until(() => {
      if (route().path !== HUB) return "detail";
      const card = cardById(id, false);
      return card && isAdded(card) ? "added" : false;
    }, signal, id, "No confirmed activation. Check this offer manually before trying again.");
    if (outcome === "detail") await returnFromDetail(id, signal);
    await until(() => {
      if (route().path !== HUB) return false;
      const card = cardById(id, false);
      return card && isAdded(card);
    }, signal, id, "The grid did not confirm this offer was added. Check it manually.");
    // Also catch a delayed detail-page transition after an inline success.
    await sleep(PAUSE_MS, signal);
    if (check(signal, id) === "detail") await returnFromDetail(id, signal);
    check(signal);
    const card = cardById(id);
    if (!card || !isAdded(card)) throw new Error("The offer's saved state could not be verified.");
  }

  async function start(limit = MAX_OFFERS) {
    if (state.running) return;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_OFFERS) {
      throw new Error(`Choose a limit from 1 to ${MAX_OFFERS}.`);
    }
    state.running = true; // Set before the first await to prevent duplicate runs.
    state.abort = new AbortController();
    const signal = state.abort.signal;
    setBusy(true);
    const report = { mode: "add", attempted: 0, confirmed: 0, rows: [], outcome: "running" };
    state.report = report;
    let pending = null;
    try {
      check(signal);
      const rows = snapshot().filter((r) => r.status === "available").slice(0, limit);
      report.rows = rows.map((r) => ({ ...r, status: "not attempted" }));
      for (const row of report.rows) {
        pending = row;
        check(signal);
        let card = cardById(row.id);
        if (!card) throw new Error("An offer disappeared before clicking. Refresh the preview.");
        if (isAdded(card)) { row.status = "already added"; pending = null; continue; }
        card.scrollIntoView({ block: "center", behavior: "instant" });
        await sleep(250, signal);
        check(signal);
        card = cardById(row.id); // React may have replaced or moved it during scrolling.
        if (!card) throw new Error("An offer moved out of the grid. Refresh the preview.");
        if (isAdded(card)) { row.status = "already added"; pending = null; continue; }
        const targets = card.querySelectorAll(PLUS);
        const target = targets[0];
        if (targets.length !== 1 || !visible(card) || !visible(target) ||
            card.closest('[aria-busy="true"], [aria-disabled="true"], [inert]')) {
          throw new Error("The exact plus control is missing or unavailable. No click was made.");
        }
        const rect = target.getBoundingClientRect();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (!hit || (hit !== target && !target.contains(hit))) {
          throw new Error("The plus control is covered or outside the viewport. No click was made.");
        }
        check(signal);
        el("status").textContent = `Adding ${report.confirmed + 1} of ${report.rows.length}…\n${row.offer}`;
        row.status = "unconfirmed";
        report.attempted++;
        // The observed plus control is an SVG. Dispatch ONE click on that exact SVG,
        // retaining its event target; clicking its parent anchor can open details instead.
        target.dispatchEvent(new MouseEvent("click", {
          bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y
        }));
        await confirmAdded(row.id, signal);
        row.status = "confirmed added";
        report.confirmed++;
        pending = null;
      }
      report.outcome = "finished";
      const remaining = snapshot().filter((r) => r.status === "available").length;
      report.remaining = remaining;
      el("status").textContent = `${report.confirmed} newly added and verified.\n${remaining} offers still available.`;
    } catch (error) {
      report.outcome = signal.aborted ? "stopped" : "needs attention";
      report.message = signal.aborted ? "Stopped by you." : error.message;
      const uncertain = pending?.status === "unconfirmed";
      el("status").textContent = `${report.confirmed} newly added and verified.\n${report.message}${uncertain ? "\nThe last click may have succeeded. Check it before restarting." : ""}`;
      console.warn("Chase Offers helper:", report.message);
    } finally {
      state.running = false;
      state.abort = null;
      setBusy(false);
      // A successful run has just scanned the remaining grid. start() scans again.
      // Uncertain or stopped runs require an explicit preview before another UI action.
      const canContinue = report.outcome === "finished" && report.remaining > 0;
      el("one").disabled = el("all").disabled = !canContinue;
      if (report.outcome === "finished") {
        el("all").textContent = `Add ${Math.min(report.remaining, MAX_OFFERS)} available offers`;
      }
      console.info("Chase Offers result:", report);
    }
    return report;
  }

  const helper = {
    version: VERSION,
    get running() { return state.running; },
    get report() { return state.report; },
    preview: showPreview,
    start,
    stop() { state.abort?.abort(new DOMException("Stopped by you.", "AbortError")); },
    close() { if (!state.running) host.remove(); }
  };
  window.chaseOffersHelper = helper;
  el("preview").addEventListener("click", showPreview);
  el("one").addEventListener("click", () => { void start(1); });
  el("all").addEventListener("click", () => { void start(); });
  el("stop").addEventListener("click", helper.stop);
  el("close").addEventListener("click", helper.close);
  showPreview();
})();
