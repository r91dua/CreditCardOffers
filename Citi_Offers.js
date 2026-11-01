/*
 * Citi Merchant Offers helper — opens a preview; installation never enrolls.
 * Open the Merchant Offers page and select its All tab before using this helper.
 * Controls: citiOffersHelper.preview(), .loadMore(), .start(1), .start(), .stop()
 * Only the selected card, unchanged search/filters, and active All panel are used.
 * No requests, account switching, links, or history navigation. Only the verified
 * success dialog for the pending offer is closed after enrollment is confirmed.
 * Refresh before first use to stop an older console script that may be running.
 */
(() => {
  "use strict";

  const VERSION = "2026-11-01.1";
  const HOST = "online.citi.com";
  const PATH = "/US/nga/products-offers/merchantoffers";
  const CARD = '#card-selector-cds-dropdown[role="combobox"]';
  const ALL = '#tabs-0-tab-0[role="tab"][aria-label="All"][aria-controls="tab-0"]';
  const PANEL = '#tab-0[role="tabpanel"][aria-labelledby="tabs-0-tab-0"]';
  const TILE = 'app-shared-offer-tile[context="mo-page"]';
  const TITLE = 'button[id$="-offer-title"]';
  const ENROLL = 'button[id$="-oneclick"]';
  const MERCHANT = '.merchant-name[role="heading"]';
  const EXPIRY = ".offer-expiry-days, .tile-content-desc.text-nowrap";
  const MODAL = '[role="dialog"], [aria-modal="true"], .cds-modal-show';
  const SUCCESS_MODAL = '.cds-modal.cds-modal-show[aria-hidden="false"]';
  const MAX_OFFERS = 300;
  const TIMEOUT_MS = 20000;
  const PAUSE_MS = 1200;
  const LOAD_TIMEOUT_MS = 45000;
  const MAX_LOAD_STEPS = 50;
  const ACTIVATION_VERIFIED = true;
  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();

  function visible(node) {
    if (!node?.isConnected) return false;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" &&
      style.visibility === "visible" && Number(style.opacity) > 0 &&
      !node.closest('[hidden], [inert]');
  }

  function page() {
    if (location.protocol !== "https:" || location.hostname !== HOST || location.pathname !== PATH) {
      throw new Error("Open Citi Merchant Offers, select All, and run this helper again.");
    }
  }

  function cardScope() {
    const cards = document.querySelectorAll(CARD);
    const card = cards[0];
    const label = card?.getAttribute("aria-label")?.trim();
    if (cards.length !== 1 || !label) throw new Error("The selected Citi card could not be identified.");
    const value = typeof card.value === "string" ? card.value : card.getAttribute("value") || "";
    return { label, fingerprint: JSON.stringify([label, text(card), value]) };
  }

  function allPanel() {
    const tabs = document.querySelectorAll(ALL);
    const panels = document.querySelectorAll(PANEL);
    if (tabs.length !== 1 || tabs[0].getAttribute("aria-selected") !== "true" ||
        panels.length !== 1 || !panels[0].classList.contains("tab-bar-panel-active") || !visible(panels[0])) {
      throw new Error("Keep Citi's All tab selected. Hidden Available and Enrolled copies are never scanned.");
    }
    return panels[0];
  }

  function filterState(panel) {
    const inputs = [...panel.querySelectorAll("input, select")].map((node) => [
      node.getAttribute("placeholder") || "", node.getAttribute("name") || "", node.getAttribute("type") || "",
      String(node.value ?? ""), !!node.checked
    ]);
    const chips = [...panel.querySelectorAll('button[cdschip][aria-pressed="true"]')].map(text);
    return JSON.stringify([inputs, chips]);
  }

  function noModal(allowPending = false) {
    // Citi leaves a dormant authentication focus container laid out even when
    // its own aria-hidden="true" explicitly marks that dialog closed.
    const shown = [...document.querySelectorAll(MODAL)].filter((node) =>
      visible(node) && node.getAttribute("aria-hidden") !== "true");
    if (!shown.length) return null;
    if (allowPending) {
      const roots = [...document.querySelectorAll(SUCCESS_MODAL)].filter((node) => visible(node));
      if (roots.length === 1 && shown.every((node) => node === roots[0] || roots[0].contains(node))) return roots[0];
    }
    throw new Error("Close Citi's open dialog manually before using the helper. Only a verified success dialog for the pending offer may be closed.");
  }

  page();
  if (window.citiOffersHelper?.running) {
    console.warn("Citi Offers helper is already running. Use citiOffersHelper.stop() first.");
    return;
  }
  noModal();
  const initialCard = cardScope();
  const initialFilters = filterState(allPanel());
  window.citiOffersHelper?.close?.();

  const state = { running: false, abort: null, report: null, pendingOffer: null,
    requiresPreview: true, complete: false, completeSignature: null };
  const host = document.createElement("div");
  host.id = "citi-offers-helper-panel";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:calc(100vw - 32px)";
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = `
    <style>
      :host{color-scheme:light;font:14px/1.45 system-ui,sans-serif;color:#17212c}
      section{box-sizing:border-box;width:360px;max-width:calc(100vw - 32px);padding:18px;background:white;border:1px solid #bac5d0;border-radius:14px;box-shadow:0 8px 32px #0003}
      h2{margin:0 0 8px;font-size:17px}p{margin:8px 0;white-space:pre-line}
      button{font:inherit;border-radius:7px;padding:8px 11px;border:1px solid #a8b7c5;background:#fff;color:#17212c;cursor:pointer;margin:4px 4px 0 0}
      button.primary{background:#654767;color:white;border-color:#654767}button:disabled{opacity:.5;cursor:default}
      small{display:block;color:#526171;margin-top:9px}.close{float:right;padding:0 5px;margin:0;border:0;font-size:20px}
    </style>
    <section aria-label="Citi Merchant Offers helper">
      <button class="close" id="close" aria-label="Close helper">×</button>
      <h2>Citi Merchant Offers helper</h2>
      <p id="scope">Selected card only</p>
      <p id="status" role="status" aria-live="polite">Reading loaded offers…</p>
      <button id="preview">Refresh preview</button>
      <button id="load">Load more offers</button>
      <button id="one" disabled>Add 1 test offer</button>
      <button class="primary" id="all" disabled>Add loaded offers</button>
      <button id="stop" disabled>Stop</button>
      <small>Load more is read-only. Test one first. Keep this tab active; uncertain enrollment stops the run.</small>
    </section>`;
  document.body.append(host);
  const el = (id) => ui.getElementById(id);
  el("scope").textContent = `Only ${initialCard.label}`;

  function guard() {
    page();
    if (cardScope().fingerprint !== initialCard.fingerprint) {
      throw new Error("The selected Citi card changed. Run the helper again on the intended card.");
    }
    noModal(!!state.pendingOffer);
    // Citi can leave aria-hidden on visually restored bank content. Exact active-tab
    // scope, physical visibility, modal checks, and target hit tests govern actions.
    const panel = allPanel();
    if (filterState(panel) !== initialFilters) {
      throw new Error("Citi's search or category filters changed. Run the helper again with the intended filters.");
    }
    return panel;
  }

  function check(signal) {
    signal.throwIfAborted();
    if (document.visibilityState !== "visible") throw new Error("The Citi tab is no longer active. Return and refresh the preview.");
    return guard();
  }

  function canonicalId(id, kind) {
    const suffix = kind === "title" ? "offer-title" : "oneclick";
    const match = id.match(new RegExp(`^(.+)-[^-]+-${suffix}$`));
    const canonical = match?.[1];
    if (!canonical || !/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?:RN|RKT)-\d+)$/i.test(canonical)) {
      throw new Error("An offer ID has an unfamiliar format. Stopping instead of guessing.");
    }
    return canonical;
  }

  function savedMarkers(tile, merchant) {
    const label = `Enrolled in ${merchant}`;
    return [...tile.querySelectorAll('span[aria-label]')].filter((node) => node.getAttribute("aria-label") === label);
  }

  function isEnrolled(tile, merchant) {
    const badges = savedMarkers(tile, merchant);
    return badges.length === 1 && [...badges[0].querySelectorAll('div[role="img"][aria-label]')]
      .filter((node) => node.getAttribute("aria-label") === `Enrolled in ${merchant}`).length === 1;
  }

  function tileData(tile) {
    if (!tile.querySelector(".lifestyle-tile-content, .mo-offer-tile-container")) {
      throw new Error("A merchant tile has an unfamiliar layout. Refresh the preview after loading finishes.");
    }
    const headings = tile.querySelectorAll(MERCHANT);
    const titles = tile.querySelectorAll(TITLE);
    const enrolls = tile.querySelectorAll(ENROLL);
    const expiries = tile.querySelectorAll(EXPIRY);
    if (headings.length !== 1 || !text(headings[0]) || titles.length !== 1 || !text(titles[0]) ||
        expiries.length !== 1 || !text(expiries[0])) {
      throw new Error("An offer's merchant, reward, or expiry is missing or ambiguous.");
    }
    const id = canonicalId(titles[0].id, "title");
    const merchant = text(headings[0]), reward = text(titles[0]), expiry = text(expiries[0]);
    if (enrolls.length > 1) throw new Error("An offer has multiple enrollment controls.");
    if (enrolls.length === 1 && (canonicalId(enrolls[0].id, "enroll") !== id ||
        enrolls[0].getAttribute("aria-label") !== `Enroll in Offer for ${merchant}` ||
        enrolls[0].getAttribute("title") !== `Enroll in Offer for ${merchant}`)) {
      throw new Error("An enrollment control does not match its merchant offer.");
    }
    const saved = isEnrolled(tile, merchant);
    const status = saved && enrolls.length === 0 ? "already added" :
      savedMarkers(tile, merchant).length ? "unknown" : enrolls.length === 1 ? "available" : "unknown";
    return { id, merchant, reward, expiry, offer: `${merchant} · ${reward} · ${expiry}`,
      signature: JSON.stringify([merchant, reward, expiry]), status, tile, button: enrolls[0] };
  }

  function categoryProgress(panel) {
    const categories = [...panel.querySelectorAll(".category-container")].map((container) => {
      const headings = [...container.querySelectorAll("h2")].map(text)
        .map((s) => s.match(/^(.+?)\s*\((\d+)\)\s*$/)).filter(Boolean);
      if (headings.length > 1) throw new Error("Category counts are ambiguous. Refresh the preview.");
      const loaded = container.querySelectorAll(TILE).length;
      const expected = headings.length ? Number(headings[0][2]) : null;
      if (expected !== null && loaded > expected) throw new Error("A category's loaded count exceeds its stated total.");
      return { category: headings[0]?.[1] || "Uncounted category", loaded, expected };
    });
    return {
      categories,
      expected: categories.filter((c) => c.expected !== null).reduce((n, c) => n + c.expected, 0),
      countedLoaded: categories.filter((c) => c.expected !== null).reduce((n, c) => n + c.loaded, 0),
      countsSatisfied: categories.some((c) => c.expected !== null) && categories.every((c) => c.expected === null || c.loaded === c.expected)
    };
  }

  function snapshot(strict = true) {
    const panel = guard();
    const tiles = [...panel.querySelectorAll(TILE)];
    const grouped = new Map();
    for (const tile of tiles) {
      const row = tileData(tile);
      const group = grouped.get(row.id);
      if (group && group.signature !== row.signature) {
        throw new Error("Repeated copies of an offer disagree about its merchant, reward, or expiry.");
      }
      if (group) group.copies.push(row); else grouped.set(row.id, { ...row, copies: [row] });
    }
    const rows = [...grouped.values()].map((group) => {
      const status = group.copies.some((copy) => copy.status === "already added") ? "already added" :
        group.copies.every((copy) => copy.status === "available") ? "available" : "unknown";
      if (strict && status === "unknown") throw new Error("An offer has an unfamiliar enrollment state. Check it manually and refresh the preview.");
      return { ...group, status };
    });
    const progress = categoryProgress(panel);
    const signature = JSON.stringify([rows.map((row) => [row.id, row.signature]).sort(), progress.categories]);
    if (state.completeSignature !== signature) state.complete = false;
    return { rows, loaded: rows.length, copies: tiles.length, ...progress, complete: state.complete, signature };
  }

  function publicRows(rows) {
    return rows.map(({ tile, button, copies, ...row }) => row);
  }

  function loadNote(scan) {
    if (scan.complete) return "Category totals loaded; no more offers appeared at the end of the offer list.";
    const partial = scan.categories.filter((category) => category.expected !== null && category.loaded < category.expected);
    const progress = partial.map((category) => `${category.category}: ${category.loaded} of ${category.expected}`).join(" · ");
    return `${progress ? `${progress}. ` : ""}More offers may remain. Use Load more offers.`;
  }

  function previewReport(scan) {
    const available = scan.rows.filter((row) => row.status === "available").length;
    return { mode: "preview", total: scan.loaded, available, copies: scan.copies,
      complete: scan.complete, categories: scan.categories, rows: publicRows(scan.rows) };
  }

  function buttons(scan) {
    const available = scan.rows.filter((row) => row.status === "available").length;
    el("one").disabled = el("all").disabled = !ACTIVATION_VERIFIED || available === 0;
    el("all").textContent = `Add ${Math.min(available, MAX_OFFERS)} loaded offers`;
    el("load").disabled = scan.complete;
  }

  function showPreview() {
    if (state.running) return state.report;
    try {
      const scan = snapshot();
      state.requiresPreview = false;
      state.report = previewReport(scan);
      el("status").textContent = `${scan.loaded} unique loaded offers · ${state.report.available} available\n${loadNote(scan)}`;
      buttons(scan);
      console.info("Citi Offers preview:", state.report);
      return state.report;
    } catch (error) {
      state.requiresPreview = true;
      el("status").textContent = error.message;
      el("one").disabled = el("all").disabled = el("load").disabled = true;
      console.warn("Citi Offers preview:", error.message);
      return null;
    }
  }

  function busy(value) {
    for (const id of ["preview", "load", "one", "all", "close"]) el(id).disabled = value;
    el("stop").disabled = !value;
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const cancel = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, ms);
      signal.addEventListener("abort", cancel, { once: true });
    });
  }

  function atBottom() {
    const tiles = allPanel().querySelectorAll(TILE);
    const last = tiles[tiles.length - 1];
    if (last) {
      const rect = last.getBoundingClientRect();
      return rect.bottom >= 0 && rect.bottom <= window.innerHeight;
    }
    const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    return window.scrollY + window.innerHeight >= height - 4;
  }

  async function loadMore() {
    if (state.running) return;
    if (state.requiresPreview) { el("status").textContent = "Refresh the preview before loading more offers."; return state.report; }
    state.running = true;
    state.abort = new AbortController();
    const signal = state.abort.signal;
    const report = { mode: "load", attempted: 0, confirmed: 0, steps: 0, outcome: "running" };
    state.report = report;
    busy(true);
    let finalScan = null;
    try {
      const deadline = Date.now() + LOAD_TIMEOUT_MS;
      let previous = null, stable = 0;
      do {
        const panel = check(signal);
        const tiles = panel.querySelectorAll(TILE);
        const last = tiles[tiles.length - 1];
        if (last) {
          // The loading sentinel follows the last offer, before Citi's long footer.
          // Jumping to the document bottom skips that sentinel entirely.
          last.scrollIntoView({ block: "end", behavior: "instant" });
          window.scrollBy(0, Math.floor(window.innerHeight * 0.5));
        } else {
          const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
          window.scrollTo({ top: height, behavior: "instant" });
        }
        report.steps++;
        await sleep(Math.min(1200, Math.max(1, deadline - Date.now())), signal);
        check(signal);
        const scan = snapshot();
        finalScan = scan;
        stable = atBottom() && scan.countsSatisfied && scan.signature === previous ? stable + 1 : 0;
        previous = scan.signature;
        el("status").textContent = `Loading is read-only… ${scan.loaded} unique offers loaded.\n${loadNote(scan)}`;
        if (stable >= 2) {
          state.completeSignature = scan.signature;
          state.complete = true;
          scan.complete = true;
          break;
        }
      } while (report.steps < MAX_LOAD_STEPS && Date.now() < deadline);
      report.outcome = "finished";
      report.total = finalScan.loaded;
      report.complete = finalScan.complete;
      report.categories = finalScan.categories;
      state.requiresPreview = false;
      el("status").textContent = `${finalScan.loaded} unique loaded offers.\n${loadNote(finalScan)}${finalScan.complete ? "" : "\nLoading paused at the time or step limit. You can load more again."}`;
    } catch (error) {
      const stopped = signal.aborted && error.name === "AbortError";
      report.outcome = stopped ? "stopped" : "needs attention";
      report.message = stopped ? "Stopped by you." : error.message;
      state.requiresPreview = true;
      el("status").textContent = report.message;
    } finally {
      state.running = false;
      state.abort = null;
      busy(false);
      if (report.outcome === "finished") buttons(finalScan);
      else el("one").disabled = el("all").disabled = el("load").disabled = true;
    }
    return report;
  }

  function findOffer(id, strict = true) {
    return snapshot(strict).rows.find((row) => row.id === id);
  }

  function pickCopy(row) {
    return row.copies.find((copy) => visible(copy.tile) && visible(copy.button) &&
      copy.tile.getBoundingClientRect().top >= 0 && copy.tile.getBoundingClientRect().bottom <= window.innerHeight) ||
      row.copies.find((copy) => visible(copy.tile) && visible(copy.button));
  }

  function verifiedModalClose(modal, row) {
    const success = [...modal.querySelectorAll(".enrolled-text")].filter((node) => text(node) === "Enrolled");
    const merchants = modal.querySelectorAll(".mo-modal-img-merchant-name");
    const bodies = modal.querySelectorAll("#mo-modal-body");
    const cards = [...modal.querySelectorAll("p.small.mb-0")].filter((node) => text(node) === initialCard.label);
    const rewardMatches = bodies.length === 1 && [...bodies[0].querySelectorAll("div")].some((node) => text(node) === row.reward);
    if (success.length !== 1 || merchants.length !== 1 || text(merchants[0]) !== row.merchant ||
        !rewardMatches || cards.length !== 1) {
      throw new Error("Citi's dialog does not confirm the pending merchant, reward, and selected card. Review it manually.");
    }
    const closes = modal.querySelectorAll('button[aria-label="Close"]');
    const close = closes[0];
    if (closes.length !== 1 || !visible(close) || close.disabled ||
        close.closest('[aria-disabled="true"], [inert]')) {
      throw new Error("The verified success dialog's exact Close button is unavailable.");
    }
    const rect = close.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!hit || (hit !== close && !close.contains(hit))) throw new Error("The success dialog's Close button is covered.");
    return close;
  }

  async function confirmAdded(row, signal) {
    const deadline = Date.now() + TIMEOUT_MS;
    do {
      check(signal);
      const current = findOffer(row.id, false);
      const modal = noModal(true);
      // Both the canonical grid offer and its merchant/reward/card success dialog
      // must agree. A removed button, toast, or different offer's modal is insufficient.
      if (current?.status === "already added" && current.signature === row.signature && modal) {
        const close = verifiedModalClose(modal, row);
        check(signal);
        close.click(); // Close only this verified success dialog, exactly once.
        while (Date.now() < deadline) {
          const panel = check(signal);
          if (!noModal(true) && visible(panel)) break;
          await sleep(200, signal);
        }
        if (noModal(true) || !visible(allPanel())) {
          throw new Error("Citi's success dialog did not close or the offers page did not become ready. Review it manually.");
        }
        await sleep(PAUSE_MS, signal);
        check(signal);
        const saved = findOffer(row.id, false);
        if (noModal(true) || saved?.status !== "already added" || saved.signature !== row.signature) {
          throw new Error("The same offer's saved state and closed success dialog could not be verified.");
        }
        return;
      }
      await sleep(200, signal);
    } while (Date.now() < deadline);
    throw new Error("No same-offer enrollment was confirmed. Check the last offer manually before trying again.");
  }

  async function start(limit = MAX_OFFERS) {
    if (state.running) return;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_OFFERS) throw new Error(`Choose a limit from 1 to ${MAX_OFFERS}.`);
    if (!ACTIVATION_VERIFIED) { el("status").textContent = "Activation is paused until Citi's positive saved-state control is verified. Preview and Load more remain read-only."; return state.report; }
    if (state.requiresPreview) { el("status").textContent = "Refresh the preview before starting another run."; return state.report; }
    state.running = true;
    state.abort = new AbortController();
    const signal = state.abort.signal;
    const report = { mode: "add", attempted: 0, confirmed: 0, rows: [], outcome: "running" };
    state.report = report;
    busy(true);
    let pending = null, finalScan = null;
    try {
      check(signal);
      report.rows = publicRows(snapshot().rows.filter((row) => row.status === "available").slice(0, limit))
        .map((row) => ({ ...row, status: "not attempted" }));
      for (const row of report.rows) {
        pending = row;
        check(signal);
        let current = findOffer(row.id);
        if (!current) throw new Error("An offer disappeared before clicking. Refresh the preview.");
        if (current.signature !== row.signature) throw new Error("The offer's merchant, reward, or expiry changed. No click was made.");
        if (current.status === "already added") { row.status = "already added"; pending = null; continue; }
        let copy = pickCopy(current);
        if (!copy) throw new Error("No visible copy of this offer has the exact enrollment button.");
        copy.tile.scrollIntoView({ block: "center", behavior: "instant" });
        await sleep(250, signal);
        check(signal);
        current = findOffer(row.id);
        if (!current) throw new Error("An offer moved out of the active All panel.");
        if (current.signature !== row.signature) throw new Error("The offer's merchant, reward, or expiry changed while scrolling. No click was made.");
        if (current.status === "already added") { row.status = "already added"; pending = null; continue; }
        copy = pickCopy(current);
        const target = copy?.button;
        if (!target || !visible(target) || target.disabled ||
            target.closest('[aria-busy="true"], [aria-disabled="true"], [inert]')) {
          throw new Error("The exact Enroll in Offer control is unavailable. No click was made.");
        }
        const rect = target.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (!hit || (hit !== target && !target.contains(hit))) throw new Error("The enrollment button is covered or outside the viewport. No click was made.");
        check(signal);
        row.status = "unconfirmed";
        report.attempted++;
        state.pendingOffer = row;
        el("status").textContent = `Adding ${report.confirmed + 1} of ${report.rows.length} loaded offers…\n${row.offer}`;
        target.click(); // One exact grid button click per canonical offer; no modal button fallback.
        await confirmAdded(row, signal);
        row.status = "confirmed added";
        report.confirmed++;
        pending = null;
        state.pendingOffer = null;
      }
      finalScan = snapshot();
      report.remaining = finalScan.rows.filter((row) => row.status === "available").length;
      report.complete = finalScan.complete;
      report.outcome = "finished";
      el("status").textContent = `${report.confirmed} newly added and verified.\n${report.remaining} loaded offers still available.\n${loadNote(finalScan)}`;
    } catch (error) {
      const stopped = signal.aborted && error.name === "AbortError";
      report.outcome = stopped ? "stopped" : "needs attention";
      report.message = stopped ? "Stopped by you." : error.message;
      state.requiresPreview = true;
      el("status").textContent = `${report.confirmed} newly added and verified.\n${report.message}${pending?.status === "unconfirmed" ? "\nThe last click may have succeeded. Check it before restarting." : ""}`;
      console.warn("Citi Offers helper:", report.message);
    } finally {
      state.running = false;
      state.abort = null;
      state.pendingOffer = null;
      busy(false);
      if (report.outcome === "finished") buttons(finalScan);
      else el("one").disabled = el("all").disabled = el("load").disabled = true;
      console.info("Citi Offers result:", report);
    }
    return report;
  }

  let observer = null;
  const helper = {
    version: VERSION,
    get running() { return state.running; },
    get report() { return state.report; },
    preview: showPreview, loadMore, start,
    stop() { state.abort?.abort(new DOMException("Stopped by you.", "AbortError")); },
    close() { if (!state.running) { observer?.disconnect(); host.remove(); } }
  };
  window.citiOffersHelper = helper;
  el("preview").addEventListener("click", showPreview);
  el("load").addEventListener("click", () => { void loadMore(); });
  el("one").addEventListener("click", () => { void start(1); });
  el("all").addEventListener("click", () => { void start(); });
  el("stop").addEventListener("click", helper.stop);
  el("close").addEventListener("click", helper.close);
  if (typeof MutationObserver === "function") {
    observer = new MutationObserver(() => {
      if (!state.running) return;
      try { guard(); } catch (error) { state.abort?.abort(error); }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["aria-label", "aria-selected", "aria-pressed", "aria-hidden", "value", "class"] });
  }
  showPreview();
})();
