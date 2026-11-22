/*
 * Amex Offers helper — opens a preview panel; never adds on installation.
 * Open Amex Offers in list view for your chosen card.
 * Console controls: amexOffersHelper.preview(), .start(1), .start(), .stop()
 * Refresh before first use to stop any older console script still running.
 * Uses only the observed merchant list Add button. Other layouts stop for review.
 * No requests, account switching, or browser-history navigation are performed.
 * One live addition was verified on 2026-11-21; test one available offer first.
 */
(() => {
  "use strict";

  const VERSION = "2026-11-21.1";
  const HOST = "global.americanexpress.com";
  const PATHS = new Set(["/offers", "/offers/eligible"]);
  const initialPath = location.pathname;
  const SELECTED = '[data-testid="simple_switcher_selected_option_display"]';
  const SWITCHER = '[data-testid="simple_switcher_combobox"][role="combobox"]';
  const ROOT = '[data-testid="recommendedOffersContainer"]';
  const HEADER = '[data-testid="recommendedOffersHeader"]';
  const LIST = '[data-testid="listViewContainer"]';
  const ROW = 'div[class*="_listViewRow_"]';
  const DESCRIPTION = '[data-testid="overflowTextContainer"]';
  const TERMS = 'button[data-testid="merchantOfferTermsLink"]';
  const ADD = 'button[data-testid="merchantOfferListAddButton"]';
  const DETAILS = 'button[data-testid="merchantOfferDetailsLink"]';
  const SUCCESS = '[data-testid="merchantOfferSuccessIcon"]';
  const MARKERS = '[data-testid="merchantOfferTermsLink"], [data-testid="merchantOfferListAddButton"], [data-testid="merchantOfferDetailsLink"], [data-testid="merchantOfferSuccessIcon"]';
  const MAX_OFFERS = 300;
  const TIMEOUT_MS = 20000;
  const PAUSE_MS = 1200;
  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();

  function selectedCard() {
    const displays = document.querySelectorAll(SELECTED);
    const display = displays[0];
    const label = display?.getAttribute("aria-label")?.trim();
    if (displays.length !== 1 || !label || !display.closest(SWITCHER)) {
      throw new Error("The selected Amex card could not be identified. Close the card picker and try again.");
    }
    const params = new URLSearchParams(location.search);
    const accounts = ["account_key", "opaqueAccountId"].map((key) => params.getAll(key));
    if (accounts.some((values) => values.length > 1 || values.some((value) => !value.trim()))) {
      throw new Error("The selected Amex account is ambiguous. Reopen Offers for the intended card and try again.");
    }
    return { label, account: JSON.stringify(accounts) };
  }

  function eligiblePage() {
    if (location.protocol !== "https:" || location.hostname !== HOST || !PATHS.has(location.pathname) ||
        location.pathname !== initialPath) {
      throw new Error("Open the Amex Offers Available page for your chosen card, then run this helper again.");
    }
  }

  eligiblePage();
  if (window.amexOffersHelper?.running) {
    console.warn("Amex Offers helper is already running. Use amexOffersHelper.stop() to stop it.");
    return;
  }
  const initialCard = selectedCard();
  window.amexOffersHelper?.close?.();

  const state = { running: false, abort: null, report: null, requiresPreview: true };
  const host = document.createElement("div");
  host.id = "amex-offers-helper-panel";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:calc(100vw - 32px)";
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = `
    <style>
      :host{color-scheme:light;font:14px/1.45 system-ui,sans-serif;color:#17212c}
      section{box-sizing:border-box;width:350px;max-width:calc(100vw - 32px);padding:18px;background:white;border:1px solid #bac5d0;border-radius:14px;box-shadow:0 8px 32px #0003}
      h2{margin:0 0 8px;font-size:17px}p{margin:8px 0;white-space:pre-line}
      button{font:inherit;border-radius:7px;padding:8px 11px;border:1px solid #a8b7c5;background:#fff;color:#17212c;cursor:pointer;margin:4px 4px 0 0}
      button.primary{background:#21675a;color:white;border-color:#21675a}button:disabled{opacity:.5;cursor:default}
      small{display:block;color:#526171;margin-top:9px}.close{float:right;padding:0 5px;margin:0;border:0;font-size:20px}
    </style>
    <section aria-label="Amex Offers helper">
      <button class="close" id="close" aria-label="Close helper">×</button>
      <h2>Amex Offers helper</h2>
      <p id="scope">Selected card only</p>
      <p id="status" role="status" aria-live="polite">Reading loaded offers…</p>
      <button id="preview">Refresh preview</button>
      <button id="one" disabled>Add 1 test offer</button>
      <button class="primary" id="all" disabled>Add available offers</button>
      <button id="stop" disabled>Stop</button>
      <small>Test one first. Keep this tab active. Only loaded merchant offers are included; an uncertain result stops the run.</small>
    </section>`;
  document.body.append(host);
  const el = (id) => ui.getElementById(id);
  el("scope").textContent = `Only ${initialCard.label}`;

  function guard() {
    eligiblePage();
    const current = selectedCard();
    if (current.label !== initialCard.label || current.account !== initialCard.account) {
      throw new Error("The selected Amex card changed. Run the helper again on the intended card.");
    }
  }

  function check(signal) {
    signal.throwIfAborted();
    if (document.visibilityState !== "visible") {
      throw new Error("The Amex tab is no longer active. Return to it and refresh the preview.");
    }
    guard();
  }

  function boundary(required = true) {
    const roots = document.querySelectorAll(ROOT);
    if (!required && roots.length === 0) return null;
    if (roots.length !== 1 || roots[0].querySelectorAll(HEADER).length !== 1) {
      throw new Error("The Available offers section is missing or ambiguous. Open Amex Offers and refresh the preview.");
    }
    return roots[0];
  }

  function rowIdentity(row) {
    const headings = row.querySelectorAll("h3");
    const descriptions = [...row.querySelectorAll(DESCRIPTION)].map(text);
    const expiry = [...row.querySelectorAll("p")].map(text).filter((s) => /^Expires\b/i.test(s));
    if (headings.length !== 1 || !text(headings[0]) || descriptions.length !== 2 ||
        descriptions.some((s) => !s) || expiry.length !== 1) {
      throw new Error("An offer's merchant, reward, or expiry changed format. Select list view and refresh the preview.");
    }
    const merchant = text(headings[0]);
    return {
      key: JSON.stringify([merchant, descriptions, expiry[0]]),
      merchant, descriptions, expiry: expiry[0],
      offer: `${merchant} · ${descriptions[1]} · ${expiry[0]}`
    };
  }

  function rowStatus(row) {
    const add = row.querySelectorAll(ADD);
    const details = row.querySelectorAll(DETAILS);
    const success = row.querySelectorAll(SUCCESS);
    // Current list rows include View Details before enrollment. Older rows did not.
    if (add.length === 1 && details.length <= 1 && success.length === 0) return "available";
    if (add.length === 0 && details.length === 1 && success.length === 1) return "already added";
    return "unknown";
  }

  function readRows(required = true, strict = true) {
    const root = boundary(required);
    if (!root) return null;
    const lists = root.querySelectorAll(LIST);
    if (lists.length > 1) throw new Error("Multiple merchant lists were found. Select list view and refresh the preview.");
    const list = lists[0];
    // Bank promotional cards share these row classes. Only exact merchant markers
    // identify an offer; generic headings, Learn More, and benefit controls are ignored.
    const nodes = list ? [...list.querySelectorAll(ROW)].filter((row) => row.querySelector(MARKERS)) : [];
    const markers = [...document.querySelectorAll(MARKERS)];
    if (markers.some((node) => !list?.contains(node) || !nodes.some((row) => row.contains(node)) ||
        !(node.matches(TERMS) || node.matches(ADD) || node.matches(DETAILS) || node.matches(SUCCESS)))) {
      throw new Error("A merchant control is outside the known merchant list. Select list view and refresh the preview.");
    }
    const unknownAdd = nodes.some((row) => [...row.querySelectorAll("button")].some((button) =>
      !button.matches(ADD) && /^(?:\+|＋)$|\b(?:add|activate|enroll)\b/i.test(text(button))));
    if (unknownAdd) throw new Error("An unfamiliar activation control was found. Select list view and review offers manually.");
    const seen = new Set();
    return nodes.map((node) => {
      if (node.querySelectorAll(TERMS).length !== 1) {
        throw new Error("A merchant offer's Terms control is missing or ambiguous. Select list view and refresh the preview.");
      }
      const identity = rowIdentity(node);
      if (seen.has(identity.key)) {
        throw new Error("Two offers have identical merchant, reward, and expiry details. Review them manually; no guessing is allowed.");
      }
      seen.add(identity.key);
      const status = rowStatus(node);
      if (strict && status === "unknown") {
        throw new Error("An offer is loading or has an unfamiliar state. Wait, then refresh the preview.");
      }
      return { ...identity, status, node };
    });
  }

  function snapshot() {
    guard();
    const root = boundary();
    if (root.closest('[aria-busy="true"], [inert]') || root.querySelector('[aria-busy="true"]')) {
      throw new Error("Offers are still loading. Wait, then refresh the preview.");
    }
    return readRows().map(({ node, ...row }) => row);
  }

  function setBusy(busy) {
    for (const id of ["preview", "one", "all", "close"]) el(id).disabled = busy;
    el("stop").disabled = !busy;
  }

  function showPreview() {
    if (state.running) return state.report;
    try {
      const rows = snapshot();
      const available = rows.filter((row) => row.status === "available").length;
      state.requiresPreview = false;
      state.report = { mode: "preview", total: rows.length, available, rows };
      el("status").textContent = `${rows.length} loaded merchant offers · ${rows.length - available} already added\n${available} available to add${rows.length ? "" : "\nNo eligible merchant offers are currently displayed."}`;
      el("one").disabled = el("all").disabled = available === 0;
      el("all").textContent = `Add ${Math.min(available, MAX_OFFERS)} available offers`;
      console.info("Amex Offers preview:", { loaded: rows.length, available });
      return state.report;
    } catch (error) {
      state.requiresPreview = true;
      el("status").textContent = error.message;
      el("one").disabled = el("all").disabled = true;
      console.warn("Amex Offers preview:", error.message);
      return null;
    }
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

  function rowByKey(key, required = true, strict = true) {
    return readRows(required, strict)?.find((row) => row.key === key);
  }

  function visible(node) {
    if (!node?.isConnected) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" &&
      style.visibility === "visible" && Number(style.opacity) > 0;
  }

  async function confirmAdded(key, signal) {
    const end = Date.now() + TIMEOUT_MS;
    do {
      check(signal);
      const current = rowByKey(key, false, false);
      // Disappearance, button removal, and a toast alone never confirm an offer.
      if (current?.status === "already added") {
        await sleep(PAUSE_MS, signal);
        check(signal);
        if (rowByKey(key, false, false)?.status !== "already added") {
          throw new Error("The offer's saved state could not be verified. Check it manually before restarting.");
        }
        return;
      }
      await sleep(200, signal);
    } while (Date.now() < end);
    throw new Error("No same-offer activation was confirmed. Check the last offer manually before trying again.");
  }

  async function start(limit = MAX_OFFERS) {
    if (state.running) return;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_OFFERS) {
      throw new Error(`Choose a limit from 1 to ${MAX_OFFERS}.`);
    }
    if (state.requiresPreview) {
      el("status").textContent = "Refresh the preview before starting another run.";
      return state.report;
    }
    state.running = true;
    state.abort = new AbortController();
    const signal = state.abort.signal;
    const report = { mode: "add", attempted: 0, confirmed: 0, rows: [], outcome: "running" };
    state.report = report;
    setBusy(true);
    let pending = null;
    try {
      check(signal);
      report.rows = snapshot().filter((row) => row.status === "available").slice(0, limit)
        .map((row) => ({ ...row, status: "not attempted" }));
      for (const row of report.rows) {
        pending = row;
        check(signal);
        let current = rowByKey(row.key);
        if (!current) throw new Error("An offer disappeared before clicking. Refresh the preview.");
        if (current.status === "already added") { row.status = "already added"; pending = null; continue; }
        current.node.scrollIntoView({ block: "center", behavior: "instant" });
        await sleep(250, signal);
        check(signal);
        current = rowByKey(row.key);
        if (!current) throw new Error("An offer moved out of the merchant list. Refresh the preview.");
        if (current.status === "already added") { row.status = "already added"; pending = null; continue; }
        const targets = current.node.querySelectorAll(ADD);
        const target = targets[0];
        if (targets.length !== 1 || !visible(current.node) || !visible(target) || target.disabled ||
            target.closest('[aria-busy="true"], [aria-disabled="true"], [inert]')) {
          throw new Error("The exact Add to Card button is missing or unavailable. No click was made.");
        }
        const rect = target.getBoundingClientRect();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (!hit || (hit !== target && !target.contains(hit))) {
          throw new Error("The Add to Card button is covered or outside the viewport. No click was made.");
        }
        check(signal);
        el("status").textContent = `Adding ${report.confirmed + 1} of ${report.rows.length} loaded offers…\n${row.offer}`;
        row.status = "unconfirmed";
        report.attempted++;
        target.click(); // One exact native HTML button click; never synthesize plus/benefit clicks.
        await confirmAdded(row.key, signal);
        row.status = "confirmed added";
        report.confirmed++;
        pending = null;
      }
      report.remaining = snapshot().filter((row) => row.status === "available").length;
      report.outcome = "finished";
      el("status").textContent = `${report.confirmed} newly added and verified.\n${report.remaining} loaded offers still available.`;
    } catch (error) {
      const stoppedByUser = signal.aborted && error.name === "AbortError";
      report.outcome = stoppedByUser ? "stopped" : "needs attention";
      report.message = stoppedByUser ? "Stopped by you." : error.message;
      state.requiresPreview = true;
      const uncertain = pending?.status === "unconfirmed";
      el("status").textContent = `${report.confirmed} newly added and verified.\n${report.message}${uncertain ? "\nThe last click may have succeeded. Check it before restarting." : ""}`;
      console.warn("Amex Offers helper:", report.message);
    } finally {
      state.running = false;
      state.abort = null;
      setBusy(false);
      const canContinue = report.outcome === "finished" && report.remaining > 0;
      el("one").disabled = el("all").disabled = !canContinue;
      if (report.outcome === "finished") el("all").textContent = `Add ${Math.min(report.remaining, MAX_OFFERS)} available offers`;
      console.info("Amex Offers result:", report);
    }
    return report;
  }

  let observer = null;
  const helper = {
    version: VERSION,
    get running() { return state.running; },
    get report() { return state.report; },
    preview: showPreview,
    start,
    stop() { state.abort?.abort(new DOMException("Stopped by you.", "AbortError")); },
    close() { if (!state.running) { observer?.disconnect(); host.remove(); } }
  };
  window.amexOffersHelper = helper;
  el("preview").addEventListener("click", showPreview);
  el("one").addEventListener("click", () => { void start(1); });
  el("all").addEventListener("click", () => { void start(); });
  el("stop").addEventListener("click", helper.stop);
  el("close").addEventListener("click", helper.close);
  // Catch a card change even when its URL does not change, including between polling ticks.
  if (typeof MutationObserver === "function") {
    observer = new MutationObserver(() => {
      if (!state.running) return;
      try { guard(); } catch (error) { state.abort?.abort(error); }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-label"] });
  }
  showPreview();
})();
