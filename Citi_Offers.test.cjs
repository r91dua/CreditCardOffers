"use strict";

// Whole-helper behavioral checks using the observed Citi All-panel schema.
// Fixtures contain invented cards/offers; no browser or network is involved.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "Citi_Offers.js"), "utf8");
const CARD = '#card-selector-cds-dropdown[role="combobox"]';
const ALL = '#tabs-0-tab-0[role="tab"][aria-label="All"][aria-controls="tab-0"]';
const PANEL = '#tab-0[role="tabpanel"][aria-labelledby="tabs-0-tab-0"]';
const TILE = 'app-shared-offer-tile[context="mo-page"]';
const TITLE = 'button[id$="-offer-title"]';
const ENROLL = 'button[id$="-oneclick"]';
const MERCHANT = '.merchant-name[role="heading"]';
const LIFESTYLE_EXPIRY = ".offer-expiry-days";
const CATEGORY_EXPIRY = ".tile-content-desc.text-nowrap";
const BROAD_CATEGORY_DESC = ".tile-content-desc";
const MODAL = '[role="dialog"], [aria-modal="true"], .cds-modal-show';
const SUCCESS_MODAL = '.cds-modal.cds-modal-show[aria-hidden="false"]';
const UUID_A = "00000000-0000-0000-0000-00000000000a";
const UUID_B = "00000000-0000-0000-0000-00000000000b";
const rect = { left: 100, top: 100, width: 80, height: 32, right: 180, bottom: 132 };
const activationTest = test;

function authenticationTrap(open) {
  const attrs = { role: "dialog", "aria-modal": "true", "aria-hidden": open ? "false" : "true" };
  return {
    tagName: "DIV", className: "mfa-swap-trap", isConnected: true, attrs,
    parentElement: { className: "mfa-modal", getAttribute: (name) => name === "aria-hidden" ? "true" : null },
    getAttribute: (name) => attrs[name] ?? null,
    getBoundingClientRect: () => rect,
    closest: () => null,
    setAttribute() { throw new Error("Authentication dialog attributes must never be changed"); },
    click() { throw new Error("Authentication dialog actions must never be automated"); },
    querySelectorAll() { throw new Error("Authentication dialog controls must never be inspected as success controls"); }
  };
}

function fixture(specs = [{ id: UUID_A }], options = {}) {
  const env = {
    now: 0, tiles: [], hiddenTiles: [], clicks: [], modalCloses: 0, panels: [], logs: [], observers: [], timers: new Set(),
    selectedLabel: "Test Citi Card ending TEST", selectedText: "Test Citi Card ending TEST", selectedValue: "test-card",
    cardCount: 1, allSelected: "true", activePanel: true, visibility: "visible", modals: [],
    inputs: [], chips: [], height: 1000, loadScrolls: 0, footerJumps: 0, tailAnchorCalls: 0, viewportScrollY: 0, ...options
  };
  env.location = { protocol: "https:", hostname: "online.citi.com", pathname: "/US/nga/products-offers/merchantoffers" };
  const element = (textContent = "") => ({
    textContent, style: {}, disabled: false, isConnected: true, listeners: {},
    addEventListener(type, listener) { this.listeners[type] = listener; },
    getBoundingClientRect() { return rect; },
    getAttribute() { return null; },
    closest() { return this.hiddenAncestor || this.disabledAncestor ? {} : null; },
    contains(node) { return node === this.child; }
  });
  env.makeTile = (spec) => {
    const merchant = spec.merchant || `Test Merchant ${spec.id}`;
    const category = spec.category || "Dining";
    const tile = {
      ...element(), canonical: spec.id, category, saved: !!spec.saved, transitional: !!spec.transitional,
      covered: !!spec.covered, heading: element(merchant), expiry: element(spec.expiry || "Expires 12/31/2099"),
      title: { ...element(spec.reward || "Spend $20, get $5 back"), id: spec.titleId || `${spec.id}-${category}-offer-title` },
      rewardWrapper: {
        ...element(spec.reward || "Spend $20, get $5 back"),
        className: "offer-title-oneclick tile-content-desc offer-title m-b-8 ng-star-inserted"
      },
      getBoundingClientRect() {
        if (!env.dynamicTailGeometry) return rect;
        const top = 200 + env.tiles.indexOf(tile) * 100 - env.viewportScrollY;
        return { ...rect, top, bottom: top + 100, height: 100 };
      },
      querySelectorAll(selector) {
        if (selector === MERCHANT) return [tile.heading];
        if (selector === TITLE) return [tile.title];
        if (selector === ENROLL) return tile.saved || tile.transitional ? [] : [tile.enroll];
        const expirySelectors = selector.split(",").map((part) => part.trim());
        if (expirySelectors.every((part) => [LIFESTYLE_EXPIRY, CATEGORY_EXPIRY, BROAD_CATEGORY_DESC].includes(part))) {
          return [...new Set(expirySelectors.flatMap((kind) => kind === BROAD_CATEGORY_DESC
            ? [tile.rewardWrapper, ...tile.expiryNodes.filter(({ selector: layout }) => layout === CATEGORY_EXPIRY).map(({ node }) => node)]
            : tile.expiryNodes.filter(({ selector: layout }) => layout === kind).map(({ node }) => node)))];
        }
        if (selector.startsWith("span") && selector.includes("aria-label")) return tile.saved ? [tile.savedSpan] : [];
        throw new Error(`Unexpected tile selector: ${selector}`);
      },
      querySelector(selector) {
        if (selector === ".lifestyle-tile-content, .mo-offer-tile-container") return spec.unknownLayout ? null : {};
        if (selector.startsWith("span") && selector.includes("aria-label")) return tile.saved ? tile.savedSpan : null;
        throw new Error(`Unexpected tile query: ${selector}`);
      },
      scrollIntoView(scrollOptions = {}) {
        env.scrolled = tile.canonical;
        if (scrollOptions.block === "end" && tile === env.tiles[env.tiles.length - 1]) {
          env.tailAnchorCalls++;
          env.offerTailAligned = true;
          if (env.dynamicTailGeometry) env.viewportScrollY = Math.max(0, 200 + env.tiles.length * 100 - 800);
        }
        env.onScroll?.(tile);
      }
    };
    const expiryKind = spec.expiryLayout === "lifestyle" || (!spec.expiryLayout && category === "LifeStyleOffers")
      ? LIFESTYLE_EXPIRY : CATEGORY_EXPIRY;
    tile.expiry.className = expiryKind === LIFESTYLE_EXPIRY
      ? "offer-expiry-days" : "tile-content-desc text-nowrap ng-star-inserted";
    tile.expiryNodes = [{ selector: expiryKind, node: tile.expiry }];
    if (spec.multipleExpiry) {
      const extraKind = spec.extraExpiryLayout === "lifestyle" ? LIFESTYLE_EXPIRY : CATEGORY_EXPIRY;
      tile.expiryNodes.push({ selector: extraKind, node: element(tile.expiry.textContent) });
    }
    tile.enroll = {
      ...element("Enroll in Offer"), tagName: "BUTTON", id: spec.enrollId || `${spec.id}-${category}-oneclick`,
      disabledAncestor: !!spec.disabledAncestor,
      getAttribute(name) {
        if (name === "aria-label") return spec.enrollLabel || `Enroll in Offer for ${merchant}`;
        if (name === "title") return spec.enrollTitle || `Enroll in Offer for ${merchant}`;
        return null;
      },
      click() {
        env.clicks.push({ id: tile.canonical, category: tile.category, target: this });
        if (env.onClick) env.onClick(tile);
        else env.enroll(tile);
      }
    };
    tile.savedIcon = {
      ...element(),
      getAttribute: (name) => name === "aria-label" ? spec.savedLabel || `Enrolled in ${merchant}` : name === "role" ? "img" : null
    };
    tile.savedSpan = {
      ...element(),
      getAttribute: (name) => name === "aria-label" ? spec.savedLabel || `Enrolled in ${merchant}` : null,
      querySelectorAll(selector) {
        if (selector.startsWith("div") && selector.includes("role")) return spec.missingSavedIcon ? [] : [tile.savedIcon];
        throw new Error(`Unexpected saved-span selector: ${selector}`);
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    };
    return tile;
  };
  env.tiles = specs.map(env.makeTile);
  env.makeModal = (tile, overrides = {}) => {
    const modal = {
      ...element(), successRoot: true, merchant: overrides.merchant || tile.heading.textContent,
      reward: overrides.reward || tile.title.textContent,
      card: overrides.card || env.selectedLabel,
      status: overrides.status || "Enrolled",
      getAttribute: (name) => name === "aria-hidden" ? "false" : null,
      querySelectorAll(selector) {
        if (selector === ".enrolled-text") return [element(modal.status)];
        if (selector === ".mo-modal-img-merchant-name") return [element(modal.merchant)];
        if (selector === "#mo-modal-body") return [modal.body];
        if (selector === "p.small.mb-0") return [element(modal.card)];
        if (selector === "span.mo-modal-section-txt" || selector === ".mo-modal-section-txt") return [element(tile.expiry.textContent)];
        if (selector === 'button[aria-label="Close"]') return [modal.close];
        if (selector === "button") return [modal.close];
        throw new Error(`Unexpected modal selector: ${selector}`);
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    };
    modal.body = {
      querySelectorAll(selector) {
        if (selector === "div") return [element("Offer details wrapper"), element(modal.reward)];
        if (selector === "p.small.mb-0") return [element(modal.card)];
        if (selector === "span.mo-modal-section-txt" || selector === ".mo-modal-section-txt") return [element(tile.expiry.textContent)];
        throw new Error(`Unexpected modal-body selector: ${selector}`);
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    };
    modal.close = {
      ...element("Close"), tagName: "BUTTON", getAttribute: (name) => name === "aria-label" ? "Close" : null,
      click() {
        env.modalCloses++;
        if (!env.modalPersists) {
          env.modals = env.modals.filter((candidate) => candidate !== modal && !modal.contains(candidate));
          if (!env.deferPanelRestore) env.panelAriaHidden = false;
        }
        env.onModalClose?.();
      }
    };
    return modal;
  };
  env.enroll = (tile, modalOverrides) => {
    for (const copy of env.tiles.filter((copy) => copy.canonical === tile.canonical)) copy.saved = true;
    env.modals = [env.makeModal(tile, modalOverrides)];
    env.panelAriaHidden = true;
  };
  env.categories = options.categories || [...new Set(env.tiles.map((tile) => tile.category))]
    .map((name) => ({ name, expected: env.tiles.filter((tile) => tile.category === name).length }));
  const categoryNode = (category) => ({
    querySelectorAll(selector) {
      if (selector === "h2") return category.expected === null ? [] : [element(`${category.name} (${category.expected})`)];
      if (selector === TILE) return env.tiles.filter((tile) => tile.category === category.name);
      throw new Error(`Unexpected category selector: ${selector}`);
    }
  });
  const panel = {
    ...element(), classList: { contains(name) { assert.equal(name, "tab-bar-panel-active"); return env.activePanel; } },
    closest(selector) {
      if (selector === '[aria-hidden="true"]' && env.panelAriaHidden) return {};
      if (selector.includes("[inert]") && env.panelInert) return {};
      if (selector.includes("[hidden]") && env.panelHidden) return {};
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "input, select") return env.inputs;
      if (selector === 'button[cdschip][aria-pressed="true"]') return env.chips.map(element);
      if (selector === TILE) return env.tiles;
      if (selector === ".category-container") return env.categories.map(categoryNode);
      throw new Error(`Unexpected panel selector: ${selector}`);
    }
  };
  const card = {
    get textContent() { return env.selectedText; },
    get value() { return env.selectedValue; },
    getAttribute: (name) => name === "aria-label" ? env.selectedLabel : null
  };
  const document = {
    get visibilityState() { return env.visibility; },
    documentElement: { get scrollHeight() { return env.height; } },
    body: {
      get scrollHeight() { return env.height; },
      append(host) { env.panels.push(host); }
    },
    createElement() {
      const host = element();
      host.remove = () => { env.panels = env.panels.filter((p) => p !== host); };
      host.attachShadow = () => {
        const nodes = Object.fromEntries(["close", "scope", "status", "preview", "load", "one", "all", "stop"]
          .map((id) => [id, element()]));
        env.ui = nodes;
        return { innerHTML: "", getElementById(id) { assert.ok(nodes[id]); return nodes[id]; } };
      };
      return host;
    },
    querySelectorAll(selector) {
      if (selector === CARD) return Array.from({ length: env.cardCount }, () => card);
      if (selector === ALL) return [{ getAttribute: (name) => name === "aria-selected" ? env.allSelected : null }];
      if (selector === PANEL) return [panel];
      if (selector === MODAL) return env.modals;
      if (selector === SUCCESS_MODAL) return env.modals.filter((modal) => modal.successRoot);
      throw new Error(`Unexpected document selector (may include hidden-panel copies): ${selector}`);
    },
    elementFromPoint() {
      const openModal = env.modals.find((modal) => modal.getAttribute("aria-hidden") !== "true");
      if (openModal) return env.closeCovered ? {} : openModal.close;
      const tile = env.tiles.find((tile) => tile.canonical === env.scrolled && !tile.saved && !tile.transitional);
      return env.hitOverride || (tile?.covered ? {} : tile?.enroll);
    }
  };
  const window = {
    innerHeight: 800,
    get scrollY() { return env.viewportScrollY; },
    set scrollY(value) { env.viewportScrollY = value; },
    scrollTo({ top }) {
      this.scrollY = Math.max(0, Math.min(top, env.height - this.innerHeight));
      env.offerTailAligned = false;
      env.footerJumps++;
      env.loadScrolls++;
      env.onLoadStep?.({ kind: "document-bottom" });
    },
    scrollBy(x, y) {
      assert.equal(x, 0);
      this.scrollY = Math.max(0, Math.min(this.scrollY + y, env.height - this.innerHeight));
      env.loadScrolls++;
      env.onLoadStep?.({ kind: "offer-tail", pixels: y, tailAligned: !!env.offerTailAligned });
      env.offerTailAligned = false;
    }
  };
  const context = vm.createContext({
    window, document, location: env.location, AbortController, DOMException,
    Date: { now: () => env.now },
    getComputedStyle: (node) => ({ display: node.display || "block", visibility: "visible", opacity: "1" }),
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
  env.element = element;
  env.mutate = () => env.observers.forEach((observer) => observer.callback());
  env.evaluate = () => vm.runInContext(source, context, { timeout: 1000 });
  env.helper = () => window.citiOffersHelper;
  env.evaluate();
  return env;
}

test("Citi preview is read-only and scopes the selected card", () => {
  const env = fixture();
  assert.equal(env.helper().report.mode, "preview");
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.available, 1);
  assert.match(env.ui.scope.textContent, /Only Test Citi Card/);
  assert.equal(env.clicks.length, 0);
  assert.equal(env.loadScrolls, 0);
});

test("empty active All panel is a valid zero-offer preview", () => {
  const env = fixture([]);
  assert.equal(env.helper().report.total, 0);
  assert.equal(env.helper().report.available, 0);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.clicks.length, 0);
});

test("hidden Available and Enrolled copies are never scanned", () => {
  const env = fixture([{ id: UUID_A }], { hiddenTiles: [{ id: "invalid-hidden-bank-promotion" }] });
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.copies, 1);
  assert.equal(env.clicks.length, 0);
});

test("canonical IDs retain UUID hyphens and RN prefix while deduplicating categories", () => {
  const env = fixture([
    { id: UUID_A, merchant: "Same Merchant", category: "LifeStyleOffers" },
    { id: UUID_A, merchant: "Same Merchant", category: "Travel" },
    { id: "RN-183100", merchant: "Another Merchant", category: "Featured" },
    { id: "RN-183100", merchant: "Another Merchant", category: "Dining" }
  ]);
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.copies, 4);
  assert.deepEqual(Array.from(env.helper().report.rows, (row) => row.id), [UUID_A, "RN-183100"]);
});

test("RKT numeric IDs deduplicate category copies while remaining distinct from RN IDs", () => {
  const env = fixture([
    { id: "RKT-900001", merchant: "Test Shopping Merchant", category: "Shopping" },
    { id: "RKT-900001", merchant: "Test Shopping Merchant", category: "Featured" },
    { id: "RN-900001", merchant: "Another Test Merchant", category: "Dining" }
  ]);
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.copies, 3);
  assert.deepEqual(Array.from(env.helper().report.rows, (row) => row.id), ["RKT-900001", "RN-900001"]);
});

activationTest("RKT enrollment binds the exact canonical title ID and enrolls duplicate copies once", async () => {
  const env = fixture([
    { id: "RKT-900002", merchant: "Test Shopping Merchant", category: "Shopping" },
    { id: "RKT-900002", merchant: "Test Shopping Merchant", category: "Featured" }
  ]);
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.modalCloses, 1);
  const mismatched = fixture([{ id: "RKT-900002", enrollId: "RKT-900003-Shopping-oneclick" }]);
  assert.equal(mismatched.helper().report, null);
  assert.match(mismatched.ui.status.textContent, /does not match its merchant offer/);
  assert.equal(mismatched.clicks.length, 0);
});

test("malformed RKT identifiers are rejected before any enrollment", () => {
  for (const id of ["RKT-", "RKT-abc", "RKT-900004-extra", "RKT--900004", "RKT-900004x"]) {
    const env = fixture([{ id, category: "Shopping" }]);
    assert.equal(env.helper().report, null, id);
    assert.match(env.ui.status.textContent, /unfamiliar format/);
    assert.equal(env.ui.one.disabled, true);
    assert.equal(env.ui.all.disabled, true);
    assert.equal(env.clicks.length, 0);
  }
});

test("lifestyle and normal category expiry layouts deduplicate the same canonical offer", () => {
  const expiry = "45d left for Test Merchant";
  const env = fixture([
    { id: UUID_A, merchant: "Test Merchant", category: "LifeStyleOffers", expiryLayout: "lifestyle", expiry },
    { id: UUID_A, merchant: "Test Merchant", category: "Travel", expiryLayout: "standard", expiry },
    { id: UUID_A, merchant: "Test Merchant", category: "Dining", expiryLayout: "standard", expiry }
  ]);
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.copies, 3);
  assert.equal(env.helper().report.rows[0].expiry, expiry);
});

test("Featured Travel and Dining tiles accept the observed tile-content-desc expiry", () => {
  const env = fixture([
    { id: UUID_A, category: "Featured", expiryLayout: "standard", expiry: "45d left for First Merchant" },
    { id: UUID_B, category: "Travel", expiryLayout: "standard", expiry: "30d left for Second Merchant" },
    { id: "RN-183100", category: "Dining", expiryLayout: "standard", expiry: "20d left for Third Merchant" }
  ]);
  assert.equal(env.helper().report.total, 3);
  assert.equal(env.helper().report.available, 3);
  assert.equal(env.clicks.length, 0);
});

test("normal reward wrappers sharing tile-content-desc are excluded from expiry detection", () => {
  const env = fixture([{ id: UUID_A, category: "Dining", expiryLayout: "standard", reward: "5% Back", expiry: "45d left for Test Merchant" }]);
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.rows[0].reward, "5% Back");
  assert.equal(env.helper().report.rows[0].expiry, "45d left for Test Merchant");
  assert.equal(env.clicks.length, 0);
});

test("multiple expiry controls remain ambiguous even across the two accepted layouts", () => {
  for (const expiryLayout of ["lifestyle", "standard"]) {
    const env = fixture([{ id: UUID_A, expiryLayout, multipleExpiry: true, extraExpiryLayout: "standard" }]);
    assert.equal(env.helper().report, null);
    assert.match(env.ui.status.textContent, /merchant, reward, or expiry is missing or ambiguous/);
    assert.equal(env.ui.one.disabled, true);
    assert.equal(env.ui.all.disabled, true);
    assert.equal(env.clicks.length, 0);
  }
});

test("distinct canonical IDs stay separate even when merchant and reward match", () => {
  const env = fixture([{ id: UUID_A, merchant: "Same" }, { id: UUID_B, merchant: "Same" }]);
  assert.equal(env.helper().report.total, 2);
});

test("inconsistent duplicate metadata disables actions instead of merging offers", () => {
  const env = fixture([
    { id: UUID_A, merchant: "First", category: "Travel" },
    { id: UUID_A, merchant: "Different", category: "Dining" }
  ]);
  assert.equal(env.helper().report, null);
  assert.match(env.ui.status.textContent, /Repeated copies.*disagree/);
  assert.equal(env.ui.load.disabled, true);
});

test("mismatched enrollment ID, merchant label, or title never becomes a target", () => {
  for (const mismatch of [{ enrollId: `${UUID_B}-Dining-oneclick` }, { enrollLabel: "Enroll in Other Offer" }, { enrollTitle: "Other" }]) {
    const env = fixture([{ id: UUID_A, ...mismatch }]);
    assert.equal(env.helper().report, null);
    assert.match(env.ui.status.textContent, /does not match its merchant/);
    assert.equal(env.clicks.length, 0);
  }
});

test("unknown bank-promotion layouts and unknown IDs are refused", () => {
  const invalidLayout = fixture([{ id: UUID_A, unknownLayout: true }]);
  assert.match(invalidLayout.ui.status.textContent, /unfamiliar layout/);
  const invalidID = fixture([{ id: "bank-apply-now" }]);
  assert.match(invalidID.ui.status.textContent, /unfamiliar format/);
});

test("only the active All tab can install the helper", () => {
  assert.throws(() => fixture([], { allSelected: "false" }), /Keep Citi's All tab selected/);
  assert.throws(() => fixture([], { activePanel: false }), /Keep Citi's All tab selected/);
});

test("visible dialogs prevent installation; hidden dialog templates are ignored", () => {
  const visible = { isConnected: true, getBoundingClientRect: () => rect, closest: () => null, getAttribute: () => null };
  assert.throws(() => fixture([], { modals: [visible] }), /Close Citi's open dialog manually/);
  const hidden = { ...visible, display: "none" };
  const env = fixture([], { modals: [hidden] });
  assert.equal(env.helper().report.total, 0);
});

test("a laid-out authentication focus trap explicitly marked closed does not block preview", () => {
  const trap = authenticationTrap(false);
  const env = fixture([{ id: UUID_A }], { modals: [trap] });
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.available, 1);
  assert.equal(trap.getAttribute("aria-hidden"), "true");
  assert.equal(env.clicks.length, 0);
});

activationTest("a closed authentication focus trap can coexist with a verified enrollment success dialog", async () => {
  const trap = authenticationTrap(false);
  const env = fixture([{ id: UUID_A }], { modals: [trap] });
  env.onClick = (tile) => { env.enroll(tile); env.modals.unshift(trap); };
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.modalCloses, 1);
  assert.deepEqual(env.modals, [trap]);
  assert.equal(trap.getAttribute("aria-hidden"), "true");
});

test("the same authentication trap explicitly marked open still blocks installation and preview", async () => {
  assert.throws(() => fixture([], { modals: [authenticationTrap(true)] }), /Close Citi's open dialog manually/);
  const env = fixture();
  const trap = authenticationTrap(true);
  env.modals = [trap];
  assert.equal(env.helper().preview(), null);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  await env.helper().start();
  assert.equal(env.clicks.length, 0);
  assert.equal(env.modalCloses, 0);
  assert.equal(trap.getAttribute("aria-hidden"), "false");
});

activationTest("an open authentication trap beside a success dialog prevents automatic closure or continuation", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  const trap = authenticationTrap(true);
  env.onClick = (tile) => { env.enroll(tile); env.modals.unshift(trap); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.modalCloses, 0);
  assert.equal(trap.getAttribute("aria-hidden"), "false");
});

test("read-only loader includes newly mounted offers and waits for stable satisfied counts", async () => {
  const env = fixture([{ id: UUID_A }], { categories: [{ name: "Dining", expected: 2 }] });
  env.onLoadStep = () => {
    if (env.tiles.length === 1) env.tiles.push(env.makeTile({ id: UUID_B }));
  };
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "finished");
  assert.equal(report.total, 2);
  assert.equal(report.complete, true);
  assert.ok(report.steps >= 3);
  assert.equal(env.ui.load.disabled, true);
  assert.equal(env.clicks.length, 0);
});

test("loader crosses the last-offer sentinel before a long footer and completes at the offer-list end", async () => {
  const env = fixture([{ id: "RN-100000" }], {
    dynamicTailGeometry: true, height: 100000,
    categories: [{ name: "Dining", expected: 61 }]
  });
  let loadedBatches = 0;
  env.onLoadStep = ({ kind, pixels, tailAligned }) => {
    // Jumping over the offer sentinel straight to the document footer loads nothing.
    if (kind !== "offer-tail" || !tailAligned || pixels !== 400 || env.tiles.length >= 61) return;
    loadedBatches++;
    const start = env.tiles.length;
    for (let i = 0; i < 20; i++) env.tiles.push(env.makeTile({ id: `RN-${100000 + start + i}` }));
  };
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "finished");
  assert.equal(report.complete, true);
  assert.equal(report.total, 61);
  assert.equal(loadedBatches, 3);
  assert.equal(env.footerJumps, 0);
  assert.equal(env.tailAnchorCalls, report.steps);
  assert.ok(env.viewportScrollY + 800 < env.height);
  assert.equal(env.clicks.length, 0);
});

test("a stable last-offer sentinel cannot claim completeness with unsatisfied category counts", async () => {
  const env = fixture([{ id: UUID_A }], {
    dynamicTailGeometry: true, height: 100000,
    categories: [{ name: "Dining", expected: 167 }]
  });
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "finished");
  assert.equal(report.complete, false);
  assert.equal(report.total, 1);
  assert.equal(env.footerJumps, 0);
  assert.ok(report.steps <= 50);
  assert.ok(env.now <= 45000);
  assert.equal(env.clicks.length, 0);
});

test("empty offer lists retain the bounded document-bottom loading fallback", async () => {
  const env = fixture([], { height: 10000, categories: [{ name: "Dining", expected: 0 }] });
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "finished");
  assert.equal(report.complete, true);
  assert.ok(env.footerJumps >= 3);
  assert.equal(env.tailAnchorCalls, 0);
  assert.equal(env.clicks.length, 0);
});

test("loader never claims completeness while category counts remain unsatisfied", async () => {
  const env = fixture([{ id: UUID_A }], { categories: [{ name: "Dining", expected: 167 }] });
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "finished");
  assert.equal(report.complete, false);
  assert.ok(report.steps <= 50);
  assert.ok(env.now <= 46200);
  assert.equal(env.ui.load.disabled, false);
  assert.equal(env.clicks.length, 0);
});

test("loader stops if any selected-card fingerprint component changes", async () => {
  for (const field of ["selectedLabel", "selectedText", "selectedValue"]) {
    const env = fixture();
    env.onLoadStep = () => { env[field] = "another-test-card"; };
    const report = await env.helper().loadMore();
    assert.equal(report.outcome, "needs attention", field);
    assert.match(report.message, /selected Citi card changed/);
    assert.equal(env.clicks.length, 0);
  }
});

test("loader stops when search filters or active categories change", async () => {
  const search = fixture();
  search.onLoadStep = () => { search.inputs = [{ id: "search", value: "new query", checked: false, getAttribute: () => "" }]; };
  assert.match((await search.helper().loadMore()).message, /search or category filters changed/);
  const category = fixture();
  category.onLoadStep = () => { category.chips = ["New category"]; };
  assert.match((await category.helper().loadMore()).message, /search or category filters changed/);
});

test("Stop cancels loading and prevents another load until preview refreshes", async () => {
  const env = fixture();
  env.beforeTimer = () => env.helper().stop();
  const report = await env.helper().loadMore();
  assert.equal(report.outcome, "stopped");
  assert.equal(env.clicks.length, 0);
  assert.equal(env.ui.load.disabled, true);
  const scrolls = env.loadScrolls;
  await env.helper().loadMore();
  assert.equal(env.loadScrolls, scrolls);
});

test("duplicate invocation and concurrent loader calls share one run", async () => {
  const env = fixture();
  const helper = env.helper();
  const pending = helper.loadMore();
  env.evaluate();
  assert.equal(env.helper(), helper);
  assert.equal(env.panels.length, 1);
  assert.equal(await helper.loadMore(), undefined);
  await pending;
  assert.equal(env.clicks.length, 0);
});

test("a new dialog or hidden tab stops loading without automated modal actions", async () => {
  const modal = fixture();
  modal.onLoadStep = () => { modal.modals = [modal.element("Enroll")]; };
  const modalResult = await modal.helper().loadMore();
  assert.equal(modalResult.outcome, "needs attention");
  assert.match(modalResult.message, /Close Citi's open dialog manually/);
  assert.equal(modal.clicks.length, 0);
  const hidden = fixture();
  hidden.visibility = "hidden";
  const hiddenResult = await hidden.helper().loadMore();
  assert.equal(hiddenResult.outcome, "needs attention");
  assert.equal(hidden.loadScrolls, 0);
});

activationTest("saved Citi markers skip all category copies and one native click verifies the remaining offer", async () => {
  const env = fixture([
    { id: UUID_A, merchant: "Saved Merchant", category: "Travel", saved: true },
    { id: UUID_A, merchant: "Saved Merchant", category: "Dining", saved: true },
    { id: UUID_B, merchant: "Available Merchant" }
  ]);
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.available, 1);
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(report.attempted, 1);
  assert.equal(env.clicks[0].target.tagName, "BUTTON");
  assert.deepEqual(env.clicks.map((click) => click.id), [UUID_B]);
  assert.equal(env.modalCloses, 1);
  assert.equal(env.modals.length, 0);
});

activationTest("canonical duplicates are enrolled exactly once despite matching category copies", async () => {
  const env = fixture([
    { id: UUID_A, merchant: "First Merchant", category: "LifeStyleOffers" },
    { id: UUID_A, merchant: "First Merchant", category: "Travel" },
    { id: "RN-183100", merchant: "Second Merchant", category: "Featured" },
    { id: "RN-183100", merchant: "Second Merchant", category: "Dining" }
  ]);
  const report = await env.helper().start();
  assert.equal(report.confirmed, 2);
  assert.equal(env.clicks.length, 2);
  assert.equal(env.modalCloses, 2);
});

activationTest("Add 1 enforces its limit and enables continuing with the remaining offer", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  const first = await env.helper().start(1);
  assert.equal(first.confirmed, 1);
  assert.equal(first.remaining, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.ui.one.disabled, false);
  assert.equal(env.ui.all.disabled, false);
  const second = await env.helper().start();
  assert.equal(second.confirmed, 1);
  assert.equal(second.remaining, 0);
  assert.equal(env.clicks.length, 2);
  assert.equal(env.ui.one.disabled, true);
});

activationTest("reacquires replacement tiles after scrolling instead of clicking detached references", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  const oldTarget = env.tiles[0].enroll;
  env.onScroll = (tile) => {
    const replacement = env.makeTile({ id: tile.canonical, category: tile.category });
    tile.isConnected = tile.enroll.isConnected = false;
    env.tiles = env.tiles.map((copy) => copy === tile ? replacement : copy);
  };
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 2);
  assert.notEqual(env.clicks[0].target, oldTarget);
});

activationTest("wrong merchant, reward, or card in the success dialog stops without closing it", async () => {
  for (const mismatch of [{ merchant: "Another Merchant" }, { reward: "Another Reward" }, { card: "Another Test Card" }]) {
    const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
    env.onClick = (tile) => env.enroll(tile, mismatch);
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.match(report.message, /does not confirm the pending merchant, reward, and selected card/);
    assert.equal(report.confirmed, 0);
    assert.equal(env.clicks.length, 1);
    assert.equal(env.modalCloses, 0);
    assert.equal(env.modals.length, 1);
  }
});

activationTest("an Enrolled dialog without the same-offer positive grid marker cannot confirm success", async () => {
  const env = fixture();
  env.onClick = (tile) => { env.modals = [env.makeModal(tile)]; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.modalCloses, 0);
  assert.equal(env.clicks.length, 1);
});

activationTest("a positive grid badge alone cannot confirm enrollment without its matching success dialog", async () => {
  const env = fixture();
  env.onClick = (tile) => { tile.saved = true; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.modalCloses, 0);
  assert.equal(env.clicks.length, 1);
});

test("saved status requires the exact merchant badge and nested positive icon", () => {
  const noIcon = fixture([{ id: UUID_A, saved: true, missingSavedIcon: true }]);
  assert.equal(noIcon.helper().report, null);
  assert.match(noIcon.ui.status.textContent, /unfamiliar enrollment state/);
  const wrongMerchant = fixture([{ id: UUID_A, saved: true, savedLabel: "Enrolled in Different Merchant" }]);
  assert.equal(wrongMerchant.helper().report, null);
  assert.match(wrongMerchant.ui.status.textContent, /unfamiliar enrollment state/);
});

activationTest("covered success Close button stops without closing or advancing", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }], { closeCovered: true });
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /Close button is covered/);
  assert.equal(env.modalCloses, 0);
  assert.equal(env.clicks.length, 1);
});

activationTest("a success dialog that does not close is clicked only once and remains unconfirmed", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }], { modalPersists: true });
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.match(report.message, /success dialog did not close/);
  assert.equal(env.modalCloses, 1);
  assert.equal(env.clicks.length, 1);
});

activationTest("tolerates delayed aria-hidden cleanup after closing a verified success dialog", async () => {
  const env = fixture([{ id: UUID_A }], { deferPanelRestore: true });
  env.beforeTimer = () => { if (!env.modals.length) env.panelAriaHidden = false; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.modalCloses, 1);
  assert.equal(env.clicks.length, 1);
});

activationTest("stale All-panel aria-hidden after closing a success dialog does not block physical visible content", async () => {
  const env = fixture([{ id: UUID_A }], { deferPanelRestore: true });
  const report = await env.helper().start();
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.modalCloses, 1);
  assert.equal(env.clicks.length, 1);
});

test("initial preview accepts physically visible active All content under stale aria-hidden", () => {
  const env = fixture([{ id: UUID_A }], { panelAriaHidden: true });
  assert.equal(env.helper().report.total, 1);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
});

test("truly hidden or inert All panels cannot install the helper", () => {
  assert.throws(() => fixture([], { panelHidden: true }), /Keep Citi's All tab selected/);
  assert.throws(() => fixture([], { panelInert: true }), /Keep Citi's All tab selected/);
});

activationTest("same-ID reward or expiry changes during scrolling prevent the enrollment click", async () => {
  for (const field of ["title", "expiry"]) {
    const env = fixture();
    env.onScroll = (tile) => { tile[field].textContent = "Changed offer metadata"; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.confirmed, 0);
    assert.equal(report.attempted, 0, field);
    assert.equal(env.clicks.length, 0, field);
  }
});

activationTest("disappearance never counts as enrollment and cannot advance to another offer", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  env.onClick = (tile) => { env.tiles = env.tiles.filter((copy) => copy.canonical !== tile.canonical); };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.attempted, 1);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.clicks.length, 1);
  assert.equal(env.modalCloses, 0);
});

activationTest("unchanged activation times out after one click and requires another preview", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  env.onClick = () => {};
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.clicks.length, 1);
  await env.helper().start();
  assert.equal(env.clicks.length, 1);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
});

activationTest("covered and disabled enrollment buttons never receive clicks", async () => {
  const covered = fixture([{ id: UUID_A, covered: true }]);
  const coveredReport = await covered.helper().start();
  assert.equal(coveredReport.attempted, 0);
  assert.match(coveredReport.message, /covered or outside/);
  const disabled = fixture();
  disabled.tiles[0].enroll.disabled = true;
  const disabledReport = await disabled.helper().start();
  assert.equal(disabledReport.attempted, 0);
  assert.equal(disabled.clicks.length, 0);
});

activationTest("a selected-card change before activation prevents every click", async () => {
  const env = fixture();
  env.onScroll = () => { env.selectedLabel = "Another Test Card"; };
  const report = await env.helper().start();
  assert.equal(report.attempted, 0);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.clicks.length, 0);
});

activationTest("a selected-card change after activation prevents dialog closure and later clicks", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  env.onClick = (tile) => { env.enroll(tile); env.selectedLabel = "Another Test Card"; };
  const report = await env.helper().start();
  assert.equal(report.confirmed, 0);
  assert.equal(report.outcome, "needs attention");
  assert.equal(env.clicks.length, 1);
  assert.equal(env.modalCloses, 0);
});

activationTest("Stop cancels confirmation without retrying or clicking another offer", async () => {
  const env = fixture([{ id: UUID_A }, { id: UUID_B }]);
  env.onClick = () => {};
  env.beforeTimer = (ms) => { if (ms === 200) env.helper().stop(); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "stopped");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
});

activationTest("activation, loader, and repeated installation cannot overlap", async () => {
  const env = fixture();
  const helper = env.helper();
  const pending = helper.start();
  env.evaluate();
  assert.equal(env.helper(), helper);
  assert.equal(await helper.start(), undefined);
  assert.equal(await helper.loadMore(), undefined);
  await pending;
  assert.equal(env.clicks.length, 1);
  assert.equal(env.panels.length, 1);
});
