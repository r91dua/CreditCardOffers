"use strict";

// Runs the complete helper against a focused fixture of the inspected merchant
// list and card switcher. No browser session or real account is used.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "AMEX_Offers.js"), "utf8");
const SELECTED = '[data-testid="simple_switcher_selected_option_display"]';
const SWITCHER = '[data-testid="simple_switcher_combobox"][role="combobox"]';
const ROOT = '[data-testid="recommendedOffersContainer"]';
const HEADER = '[data-testid="recommendedOffersHeader"]';
const LIST = '[data-testid="listViewContainer"]';
const ROW = 'div[class*="_listViewRow_"]';
const DESCRIPTION = '[data-testid="overflowTextContainer"]';
const ADD = 'button[data-testid="merchantOfferListAddButton"]';
const ANY_ADD = '[data-testid="merchantOfferListAddButton"]';
const DETAILS = 'button[data-testid="merchantOfferDetailsLink"]';
const SUCCESS = '[data-testid="merchantOfferSuccessIcon"]';
const TERMS = 'button[data-testid="merchantOfferTermsLink"]';
const rect = { left: 100, top: 100, width: 80, height: 32 };

function fixture(specs = [{ id: "offer-a" }], options = {}) {
  const env = {
    now: 0, rows: [], clicks: [], panels: [], logs: [], observers: [],
    timers: new Set(), selectedLabel: "Test Amex Card ending TEST", selectedCount: 1,
    visibility: "visible", rootPresent: true, headerCount: 1,
    hasList: specs.length > 0, extraAdd: [], rootExtraButtons: [], listExtraMarkers: [], rootExtraMarkers: [], ...options
  };
  env.location = {
    protocol: "https:", hostname: "global.americanexpress.com", pathname: "/offers/eligible",
    search: "?opaqueAccountId=test-account", hash: "", ...options.location
  };
  const element = (textContent = "") => ({
    textContent, style: {}, disabled: false, isConnected: true, listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    getBoundingClientRect() { return rect; },
    closest() { return null; },
    matches() { return false; }
  });

  const markerNames = {
    merchantOfferListAddButton: ADD, merchantOfferDetailsLink: DETAILS,
    merchantOfferTermsLink: TERMS, merchantOfferSuccessIcon: SUCCESS
  };
  function markerQuery(selector, rows = env.rows, extras = []) {
    const parts = selector.split(",").map((part) => part.trim());
    const names = parts.map((part) => part.match(/^(?:button)?\[data-testid="([^"]+)"\]$/)?.[1]);
    if (names.some((name) => !markerNames[name])) return null;
    return [...new Set(names.flatMap((name) => {
      const canonical = markerNames[name];
      return [...rows.flatMap((row) => row.querySelectorAll(canonical)),
        ...extras.filter((node) => node.marker === canonical)];
    }))];
  }

  env.makeRow = (spec) => {
    const row = {
      ...element(), id: spec.id, saved: !!spec.saved, transitional: !!spec.transitional,
      promo: !!spec.promo,
      covered: !!spec.covered, disabledAncestor: !!spec.disabledAncestor,
      heading: element(spec.merchant || `Test Merchant ${spec.id}`),
      descriptions: (spec.descriptions || ["Test merchant context", "Spend $20, get $5 back"]).map(element),
      expiry: element(spec.expiry || "Expires 12/31/2099"),
      querySelectorAll(selector) {
        if (selector === "h3") return [row.heading];
        if (selector === "button") return row.promo ? [row.promoButton] :
          [...row.querySelectorAll(TERMS), ...row.querySelectorAll(ADD), ...row.querySelectorAll(DETAILS), ...(spec.extraButtons || [])];
        if (selector === DESCRIPTION) return row.descriptions;
        if (selector === "p") return row.promo ? [] : [row.expiry];
        if (selector === TERMS) return row.promo ? [] : [row.terms];
        if (selector === ADD) return controls(row.add, row.promo ? 0 : spec.addCount ?? (row.saved || row.transitional ? 0 : 1));
        if (selector === DETAILS) return controls(row.details, row.promo ? 0 : spec.detailsCount ?? (row.saved || spec.availableDetails ? 1 : 0));
        if (selector === SUCCESS) return controls(row.success, row.promo ? 0 : spec.successCount ?? (row.saved ? 1 : 0));
        const markers = markerQuery(selector, [row]);
        if (markers) return markers;
        throw new Error(`Unexpected row selector: ${selector}`);
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
      contains(node) {
        return node === row || node?.ownerRow === row ||
          [row.heading, ...row.descriptions, row.expiry, row.add, row.details, row.success, row.terms, row.promoButton].includes(node);
      },
      scrollIntoView() { env.scrolled = row.id; env.onScroll?.(row); }
    };
    row.add = {
      ...element("Add to Card"), tagName: "BUTTON",
      matches: (selector) => selector === ADD,
      closest: () => row.disabledAncestor ? {} : null,
      contains(node) { return node === this.child; },
      click() {
        env.clicks.push({ id: row.id, target: this });
        if (env.onClick) env.onClick(row);
        else row.saved = true;
      }
    };
    row.details = {
      ...element("View Details"), tagName: "BUTTON", matches: (s) => s === DETAILS,
      click() { throw new Error("View Details must never be used as an activation target"); }
    };
    row.success = { ...element(), matches: (s) => s === SUCCESS };
    row.terms = { ...element("Terms"), tagName: "BUTTON", matches: (s) => s === TERMS };
    row.promoButton = {
      ...element(spec.promoButton || "Learn More"), tagName: "BUTTON",
      click() { env.clicks.push({ id: row.id, target: this }); }
    };
    function controls(node, count) {
      return Array.from({ length: count }, (_, i) => i === 0 ? node : { ...node, ownerRow: row });
    }
    return row;
  };
  env.rows = specs.map(env.makeRow);
  const rowButtons = () => env.rows.flatMap((row) => row.querySelectorAll("button"));
  const headingNodes = () => env.rows.map((row) => row.heading);
  const list = {
    contains: (node) => env.listExtraMarkers.includes(node) || env.rows.some((row) => row.contains(node)),
    querySelectorAll(selector) {
      if (selector === ROW) return env.rows;
      if (selector === "h3") return headingNodes();
      const markers = markerQuery(selector, env.rows, env.listExtraMarkers);
      if (markers) return markers;
      throw new Error(`Unexpected list selector: ${selector}`);
    },
    querySelector(selector) {
      if (selector === "h3") return headingNodes()[0] || null;
      if (selector === "button") return rowButtons()[0] || null;
      const markers = markerQuery(selector, env.rows, env.listExtraMarkers);
      if (markers) return markers[0] || null;
      throw new Error(`Unexpected list query: ${selector}`);
    }
  };
  const root = {
    closest: () => env.busy ? {} : null,
    querySelectorAll(selector) {
      if (selector === LIST) return env.hasList ? [list] : [];
      if (selector === HEADER) return Array.from({ length: env.headerCount }, () => ({}));
      if (selector === "button") return [...rowButtons(), ...env.rootExtraButtons];
      const markers = markerQuery(selector, env.rows, [...env.listExtraMarkers, ...env.rootExtraMarkers]);
      if (markers) return markers;
      throw new Error(`Unexpected root selector: ${selector}`);
    },
    querySelector(selector) {
      if (selector === '[aria-busy="true"]') return env.busy ? {} : null;
      if (selector === "h3") return headingNodes()[0] || null;
      if (selector === 'button[data-testid^="merchantOffer"]') return rowButtons()[0] || null;
      const markers = markerQuery(selector, env.rows, [...env.listExtraMarkers, ...env.rootExtraMarkers]);
      if (markers) return markers[0] || null;
      throw new Error(`Unexpected root query: ${selector}`);
    }
  };
  const selected = {
    getAttribute: (name) => name === "aria-label" ? env.selectedLabel : null,
    closest(selector) { assert.equal(selector, SWITCHER); return env.invalidSwitcher ? null : {}; }
  };
  const document = {
    get visibilityState() { return env.visibility; },
    body: { append(host) { env.panels.push(host); } },
    createElement() {
      const host = element();
      host.remove = () => { env.panels = env.panels.filter((p) => p !== host); };
      host.attachShadow = () => {
        const nodes = Object.fromEntries(["close", "scope", "status", "preview", "one", "all", "stop"]
          .map((id) => [id, element()]));
        env.ui = nodes;
        return { innerHTML: "", getElementById(id) { assert.ok(nodes[id]); return nodes[id]; } };
      };
      return host;
    },
    querySelectorAll(selector) {
      if (selector === SELECTED) return Array.from({ length: env.selectedCount }, () => selected);
      if (selector === ROOT) return env.rootPresent ? [root] : [];
      if (selector === HEADER) return Array.from({ length: env.headerCount }, () => ({}));
      if (selector === ANY_ADD) return [...env.rows.flatMap((row) => row.querySelectorAll(ADD)), ...env.extraAdd];
      const markers = markerQuery(selector, env.rows, [...env.extraAdd, ...env.listExtraMarkers, ...env.rootExtraMarkers]);
      if (markers) return markers;
      throw new Error(`Unexpected document selector: ${selector}`);
    },
    elementFromPoint() {
      const row = env.rows.find((r) => r.id === env.scrolled);
      return env.hitOverride || (row?.covered ? {} : row?.add);
    }
  };
  const window = {};
  const context = vm.createContext({
    window, document, location: env.location, URLSearchParams, AbortController, DOMException,
    Date: { now: () => env.now },
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    MutationObserver: class MutationObserver {
      constructor(callback) { this.callback = callback; }
      observe() { env.observers.push(this); }
      disconnect() { env.observers = env.observers.filter((o) => o !== this); }
    },
    console: { info: (...args) => env.logs.push(args), warn: (...args) => env.logs.push(args) },
    setTimeout(callback, milliseconds) {
      const timer = { cancelled: false };
      env.timers.add(timer);
      setImmediate(() => {
        env.timers.delete(timer);
        if (timer.cancelled) return;
        env.now += milliseconds;
        env.beforeTimer?.(milliseconds);
        if (!timer.cancelled) callback();
      });
      return timer;
    },
    clearTimeout(timer) { timer.cancelled = true; env.timers.delete(timer); },
    fetch() { throw new Error("Network access is forbidden in these tests"); },
    XMLHttpRequest: class XMLHttpRequest { constructor() { throw new Error("Network access is forbidden in these tests"); } }
  });
  env.mutate = () => env.observers.forEach((observer) => observer.callback());
  env.evaluate = () => vm.runInContext(source, context, { timeout: 1000 });
  env.helper = () => window.amexOffersHelper;
  env.evaluate();
  return env;
}

test("zero eligible offers is a valid read-only preview with disabled Add buttons", async () => {
  const env = fixture([]);
  assert.equal(env.helper().report.mode, "preview");
  assert.equal(env.helper().report.total, 0);
  assert.equal(env.helper().report.available, 0);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.match(env.ui.status.textContent, /No eligible merchant offers/);
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 0);
});

test("modern Amex route supports an available offer with View Details already present", async () => {
  const env = fixture([{ id: "modern-offer", availableDetails: true }], {
    location: { pathname: "/offers", search: "?account_key=modern-test-account" }
  });
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.ui.one.disabled, false);
  assert.equal(env.clicks.length, 0);
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.deepEqual(env.clicks.map((click) => click.id), ["modern-offer"]);
  assert.equal(env.clicks[0].target, env.rows[0].add);
});

test("legacy eligible route and opaqueAccountId remain supported", async () => {
  const env = fixture([{ id: "legacy-offer" }], {
    location: { pathname: "/offers/eligible", search: "?opaqueAccountId=legacy-test-account" }
  });
  assert.equal(env.helper().report.available, 1);
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.clicks.length, 1);
});

test("both supported routes remain bound to the exact route used at installation", async () => {
  for (const pathname of ["/offers", "/offers/eligible"]) {
    const env = fixture([{ id: "route-bound" }], { location: { pathname } });
    env.onScroll = () => { env.location.pathname = pathname === "/offers" ? "/offers/eligible" : "/offers"; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention", pathname);
    assert.equal(report.attempted, 0, pathname);
    assert.equal(env.clicks.length, 0, pathname);
  }
});

test("changing between supported routes after a click cannot confirm or advance", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }], { location: { pathname: "/offers", search: "?account_key=test-modern" } });
  env.onClick = (row) => { row.saved = true; env.location.pathname = "/offers/eligible"; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.attempted, 1);
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
});

test("unobserved Amex route variants are rejected at installation", () => {
  for (const pathname of ["/offers/", "/offers/eligible/", "/offers/added", "/offers/eligible/other"]) {
    assert.throws(() => fixture([], { location: { pathname } }), /Open the Amex Offers Available page/, pathname);
  }
});

test("modern account_key change stops before clicking even when the selected-card label is unchanged", async () => {
  const env = fixture([{ id: "modern" }], { location: { pathname: "/offers", search: "?account_key=test-a" } });
  env.onScroll = () => { env.location.search = "?account_key=test-b"; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /selected Amex card changed/);
  assert.equal(report.attempted, 0);
  assert.equal(env.clicks.length, 0);
});

test("both account query keys are bound by presence and value", async () => {
  const changes = [
    ["?account_key=modern-a&opaqueAccountId=legacy-a", "?account_key=modern-b&opaqueAccountId=legacy-a"],
    ["?account_key=modern-a&opaqueAccountId=legacy-a", "?account_key=modern-a&opaqueAccountId=legacy-b"],
    ["?account_key=modern-a&opaqueAccountId=legacy-a", "?account_key=modern-a"],
    ["?account_key=modern-a&opaqueAccountId=legacy-a", "?opaqueAccountId=legacy-a"],
    ["?account_key=test-a", "?account_key=test-a&opaqueAccountId=test-a"],
    ["?opaqueAccountId=test-a", "?account_key=test-a&opaqueAccountId=test-a"],
    ["?account_key=test-a", "?opaqueAccountId=test-a"],
    ["?opaqueAccountId=test-a", "?account_key=test-a"],
    ["", "?account_key=test-a"],
    ["", "?opaqueAccountId=test-a"]
  ];
  for (const [initial, changed] of changes) {
    const env = fixture([{ id: "query-bound" }], { location: { pathname: "/offers", search: initial } });
    env.onScroll = () => { env.location.search = changed; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention", `${initial} → ${changed}`);
    assert.equal(report.attempted, 0, `${initial} → ${changed}`);
    assert.equal(env.clicks.length, 0);
  }
});

test("duplicate or blank values in either account query key prevent installation", () => {
  for (const key of ["account_key", "opaqueAccountId"]) {
    for (const search of [`?${key}=test-a&${key}=test-b`, `?${key}=test-a&${key}=test-a`, `?${key}=`, `?${key}`, `?${key}=%20%20`]) {
      assert.throws(() => fixture([], { location: { pathname: "/offers", search } }), /selected Amex account is ambiguous/, search);
    }
  }
});

test("introducing duplicate or blank account parameters during a run prevents clicking", async () => {
  for (const key of ["account_key", "opaqueAccountId"]) {
    for (const changed of [`?${key}=test-a&${key}=test-b`, `?${key}=`]) {
      const env = fixture([{ id: "query-change" }], { location: { pathname: "/offers", search: `?${key}=test-a` } });
      env.onScroll = () => { env.location.search = changed; };
      const report = await env.helper().start();
      assert.equal(report.outcome, "needs attention");
      assert.match(report.message, /selected Amex account is ambiguous/);
      assert.equal(report.attempted, 0);
      assert.equal(env.clicks.length, 0);
    }
  }
});

test("account_key changes after one click prevent confirmation and additional offers", async () => {
  const env = fixture([{ id: "a", availableDetails: true }, { id: "b", availableDetails: true }], {
    location: { pathname: "/offers", search: "?account_key=test-a" }
  });
  env.onClick = (row) => { row.saved = true; env.location.search = "?account_key=test-b"; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(report.attempted, 1);
  assert.equal(env.clicks.length, 1);
});

test("available rows allow zero or one Details control but require no saved marker", async () => {
  for (const detailsCount of [0, 1]) {
    const env = fixture([{ id: `details-${detailsCount}`, availableDetails: detailsCount === 1 }]);
    assert.equal(env.helper().report.available, 1);
    const report = await env.helper().start(1);
    assert.equal(report.outcome, "finished");
    assert.equal(report.confirmed, 1);
    assert.equal(env.clicks.length, 1);
    assert.equal(env.clicks[0].target, env.rows[0].add);
  }
});

test("saved rows still require no Add control and exactly one Details and success marker", () => {
  const valid = fixture([{ id: "saved-valid", saved: true }]);
  assert.equal(valid.helper().report.available, 0);
  assert.equal(valid.helper().report.rows[0].status, "already added");
  for (const controls of [{ detailsCount: 0 }, { detailsCount: 2 }, { successCount: 0 }, { successCount: 2 }, { addCount: 1 }]) {
    const env = fixture([{ id: "saved-invalid", saved: true, ...controls }]);
    assert.equal(env.helper().report, null);
    assert.match(env.ui.status.textContent, /unfamiliar state/);
    assert.equal(env.ui.one.disabled, true);
    assert.equal(env.clicks.length, 0);
  }
});

test("duplicate Details controls and any success marker alongside Add remain unknown", async () => {
  for (const controls of [{ detailsCount: 2 }, { detailsCount: 0, successCount: 1 }, { detailsCount: 1, successCount: 1 }, { detailsCount: 1, successCount: 2 }]) {
    const env = fixture([{ id: "ambiguous-controls", ...controls }]);
    assert.equal(env.helper().report, null);
    assert.match(env.ui.status.textContent, /unfamiliar state/);
    assert.equal(env.ui.one.disabled, true);
    assert.equal(env.ui.all.disabled, true);
    await env.helper().start();
    assert.equal(env.clicks.length, 0);
  }
});

test("thirteen generic bank promotion rows in the shared list yield zero merchant offers", async () => {
  const promos = Array.from({ length: 13 }, (_, i) => ({
    id: `promotion-${i}`, promo: true, merchant: `Bank benefit ${i}`,
    descriptions: ["A bank product benefit", "Review this promotion"],
    promoButton: i % 2 ? "Enroll" : "Learn More"
  }));
  const env = fixture(promos);
  assert.equal(env.helper().report.total, 0);
  assert.equal(env.helper().report.available, 0);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.match(env.ui.status.textContent, /No eligible merchant offers/);
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.attempted, 0);
  assert.equal(env.clicks.length, 0);
});

test("mixed merchant and promotion rows include only merchant offers", async () => {
  const env = fixture([
    { id: "bank-benefit-a", promo: true, promoButton: "Enroll" },
    { id: "eligible-merchant" },
    { id: "saved-merchant", saved: true },
    { id: "bank-benefit-b", promo: true, promoButton: "+" }
  ]);
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.available, 1);
  const report = await env.helper().start();
  assert.equal(report.confirmed, 1);
  assert.equal(report.remaining, 0);
  assert.deepEqual(env.clicks.map((click) => click.id), ["eligible-merchant"]);
});

test("known merchant controls outside styled merchant rows remain a hard stop", async () => {
  for (const marker of [TERMS, ADD, DETAILS, SUCCESS]) {
    const outside = { marker, matches: (selector) => selector === marker };
    const env = fixture([{ id: "generic", promo: true }], { listExtraMarkers: [outside] });
    assert.equal(env.ui.one.disabled, true, marker);
    assert.equal(env.ui.all.disabled, true, marker);
    assert.match(env.ui.status.textContent, /outside the known merchant list/);
    await env.helper().start();
    assert.equal(env.clicks.length, 0, marker);
  }
});

test("preview skips exact saved-marker rows without clicking", () => {
  const env = fixture([{ id: "saved", saved: true }, { id: "eligible" }]);
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
  assert.equal(env.helper().report.rows[0].status, "already added");
});

test("clicks only the exact Add button and preserves distinct expiry identities", async () => {
  const env = fixture([
    { id: "saved", saved: true },
    { id: "first", merchant: "Same Test Merchant", expiry: "Expires 12/01/2099" },
    { id: "second", merchant: "Same Test Merchant", expiry: "Expires 12/31/2099" }
  ]);
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.attempted, 2);
  assert.equal(report.confirmed, 2);
  assert.deepEqual(env.clicks.map((c) => c.id), ["first", "second"]);
  for (const click of env.clicks) {
    assert.equal(click.target.tagName, "BUTTON");
    assert.equal(click.target.matches(ADD), true);
  }
});

test("identical merchant/reward/expiry tuples are refused before any click", async () => {
  const env = fixture([{ id: "a", merchant: "Duplicate" }, { id: "b", merchant: "Duplicate" }]);
  assert.equal(env.ui.one.disabled, true);
  assert.match(env.ui.status.textContent, /identical merchant/);
  await env.helper().start();
  assert.equal(env.clicks.length, 0);
});

test("identity includes both full descriptions without truncation", async () => {
  const common = "Long reward details ".repeat(30);
  const env = fixture([
    { id: "a", merchant: "Same", descriptions: [common + "A", "Spend $20, get $5 back"] },
    { id: "b", merchant: "Same", descriptions: [common + "B", "Spend $20, get $5 back"] }
  ]);
  const report = await env.helper().start();
  assert.equal(report.confirmed, 2);
});

test("generic plus button is ignored and cannot become an activation fallback", async () => {
  const fake = { textContent: "+", matches: () => false };
  const env = fixture([], { rootExtraButtons: [fake] });
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.helper().report.total, 0);
  await env.helper().start();
  assert.equal(env.clicks.length, 0);
});

test("out-of-scope Add controls disable actions", async () => {
  const rogue = { marker: ADD, matches: (selector) => selector === ADD };
  const env = fixture([{ id: "known" }], { extraAdd: [rogue] });
  assert.match(env.ui.status.textContent, /outside the known merchant list/);
  await env.helper().start();
  assert.equal(env.clicks.length, 0);
});

test("reacquires replaced rows and tolerates reordering after successful activation", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  const original = env.rows[0];
  env.onScroll = (row) => {
    const replacement = env.makeRow({ id: row.id });
    row.isConnected = row.add.isConnected = false;
    env.rows = env.rows.map((r) => r === row ? replacement : r);
  };
  env.onClick = (row) => { row.saved = true; env.rows.reverse(); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 2);
  assert.notEqual(env.clicks[0].target, original.add);
  assert.deepEqual(env.clicks.map((c) => c.id), ["a", "b"]);
});

test("selected-card label change before a click stops even with unchanged URL", async () => {
  const env = fixture();
  env.onScroll = () => { env.selectedLabel = "Another Test Card"; };
  const report = await env.helper().start();
  assert.equal(report.attempted, 0);
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /selected Amex card changed/);
  assert.equal(env.clicks.length, 0);
});

test("opaque account ID change stops even when the display label stays the same", async () => {
  const env = fixture();
  env.onScroll = () => { env.location.search = "?opaqueAccountId=another-test-account"; };
  const report = await env.helper().start();
  assert.equal(report.attempted, 0);
  assert.match(report.message, /selected Amex card changed/);
});

test("selected-card change after one click prevents confirmation and later clicks", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  env.onClick = (row) => { row.saved = true; env.selectedLabel = "Another Test Card"; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.attempted, 1);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.clicks.length, 1);
});

test("MutationObserver remembers a card change between polling checks", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  env.onClick = (row) => {
    row.saved = true;
    const prior = env.selectedLabel;
    env.selectedLabel = "Another Test Card";
    env.mutate();
    env.selectedLabel = prior;
  };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /selected Amex card changed/);
  assert.equal(env.clicks.length, 1);
});

test("disappearing offer is never considered saved", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  env.onClick = (row) => { env.rows = env.rows.filter((r) => r !== row); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(report.attempted, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(report.rows[0].status, "unconfirmed");
  assert.equal(report.rows[1].status, "not attempted");
});

test("button disappearance without both success markers times out after one click", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  env.onClick = (row) => { row.transitional = true; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.match(report.message, /No same-offer activation/);
  await env.helper().start();
  assert.equal(env.clicks.length, 1);
  assert.match(env.ui.status.textContent, /Refresh the preview/);
});

test("transient saved marker followed by disappearance is not confirmed", async () => {
  const env = fixture();
  env.beforeTimer = (ms) => { if (ms === 1200) env.rows = []; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /saved state could not be verified/);
});

test("duplicate invocation and concurrent start cannot overlap runs", async () => {
  const env = fixture();
  const helper = env.helper();
  const running = helper.start();
  env.evaluate();
  assert.equal(env.helper(), helper);
  assert.equal(env.panels.length, 1);
  assert.equal(await helper.start(), undefined);
  await running;
  assert.equal(env.clicks.length, 1);
});

test("Stop cancels activation waiting and requires a new preview", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  env.onClick = () => {};
  env.beforeTimer = (ms) => { if (ms === 200) env.helper().stop(); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "stopped");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.ui.preview.disabled, false);
  await env.helper().start();
  assert.equal(env.clicks.length, 1);
});

test("a covered Add button causes no click", async () => {
  const env = fixture([{ id: "a", covered: true }]);
  const report = await env.helper().start();
  assert.equal(report.attempted, 0);
  assert.equal(env.clicks.length, 0);
  assert.match(report.message, /covered or outside/);
});

test("successful Add 1 re-enables continuation and updates the remaining count", async () => {
  const env = fixture([{ id: "a" }, { id: "b" }]);
  const first = await env.helper().start(1);
  assert.equal(first.confirmed, 1);
  assert.equal(first.remaining, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.ui.one.disabled, false);
  assert.equal(env.ui.all.disabled, false);
  assert.equal(env.ui.all.textContent, "Add 1 available offers");
  const second = await env.helper().start();
  assert.equal(second.confirmed, 1);
  assert.equal(second.remaining, 0);
  assert.equal(env.clicks.length, 2);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
});

test("hidden tab and disabled Add buttons cannot activate offers", async () => {
  const hidden = fixture();
  hidden.visibility = "hidden";
  const hiddenResult = await hidden.helper().start();
  assert.equal(hiddenResult.attempted, 0);
  assert.match(hiddenResult.message, /no longer active/);
  const disabled = fixture();
  disabled.rows[0].add.disabled = true;
  const disabledResult = await disabled.helper().start();
  assert.equal(disabledResult.attempted, 0);
  assert.equal(disabled.clicks.length, 0);
});

test("ambiguous selected-card display prevents installation", () => {
  assert.throws(() => fixture([], { selectedCount: 2 }), /selected Amex card could not be identified/);
});

test("supports transient complete list replacement while awaiting confirmation", async () => {
  const env = fixture();
  env.onClick = (row) => {
    env.rows = [env.makeRow({ id: row.id, saved: true })];
    env.rootPresent = false;
  };
  env.beforeTimer = (ms) => { if (ms === 200) env.rootPresent = true; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 1);
  assert.equal(report.outcome, "finished");
});
