"use strict";

// Behavioral regression checks against a small DOM fixture modeled on the
// inspected Chase offer grid. No browser, Chase requests, or real offers involved.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "Chase_Offers.js"), "utf8");
const HUB = "/dashboard/merchantOffers/offer-hub";
const CATEGORY = "/dashboard/merchantOffers/offerCategoriesPage";
const DETAIL = "/dashboard/merchantOffers/offer-activated/";
const GRID = '[data-testid="grid-items-container"]';
const CATEGORY_GRID = '[data-testid="categoryOffersSectionContainer"]';
const VIRTUAL_GRID = '[class*="carouselExploreMoreVirtualGridContainer"]';
const ALL_LINK = '[data-testid="offerHubCategoryNavbarButtonTopLink"]';
const ACCOUNT = 'button[data-testid="account-selector-trigger"]';
const SORT = '[data-testid="sort-select-select-button"]';
const MODAL = '[role="dialog"], [aria-modal="true"]';
const TILE = 'a[role="button"][data-testid="commerce-tile"]';
const PLUS = '[data-testid="commerce-tile-button"]';
const ADDED = '[data-testid="offer-tile-alert-container-success"]';
const rect = { left: 100, top: 100, width: 32, height: 32 };

function fixture(specs = [{ id: "FIGG:1" }], options = {}) {
  const env = {
    now: 0, cards: [], clicks: [], backs: 0, panels: [], timers: new Set(),
    logs: [], scrolled: null, visibility: "visible", navigationClicks: 0, checkboxes: [],
    accountLabel: "Freedom Flex (...1234)", accountText: "Freedom Flex (...1234)",
    sortLabel: "Recommended", dialogs: [], ...options
  };
  env.location = {
    protocol: "https:", hostname: "secure.chase.com", pathname: "/web/auth/dashboard",
    hash: `#${HUB}?accountId=test-account`, ...options.location
  };
  const initialParams = new URLSearchParams(env.location.hash.split("?")[1] || "");
  const initialAccount = initialParams.get("accountId") || "test-account";
  const initialGridPath = env.location.hash.startsWith(`#${CATEGORY}?`) || env.modernHome ? CATEGORY : HUB;
  env.setRoute = (route, account = "test-account") => {
    env.location.hash = `#${route}?accountId=${account}${route === CATEGORY ? "&offerCategoryName=ALL" : ""}`;
  };
  env.isHub = () => env.location.hash.startsWith(`#${HUB}?`);
  env.isCategory = () => env.location.hash.startsWith(`#${CATEGORY}?`);

  function element() {
    return {
      textContent: "", disabled: false, style: {}, isConnected: true,
      listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; },
      getAttribute() { return null; },
      closest() { return null; },
      getBoundingClientRect() { return rect; }
    };
  }

  env.makeCard = function makeCard(spec) {
    const card = {
      ...element(), tagName: "A", id: spec.id, added: !!spec.added,
      merchant: spec.merchant || "Test Merchant", reward: spec.reward || "10% cash back", expiry: spec.expiry || "30 days left", covered: !!spec.covered,
      plusCount: spec.plusCount, disabledAncestor: !!spec.disabledAncestor,
      get textContent() { return `${card.merchant} ${card.reward} ${card.expiry}`; },
      getAttribute(name) {
        if (name !== "aria-label") return null;
        const ordinal = spec.ordinal || env.cards.indexOf(card) + 1;
        return spec.label || `${ordinal} of ${env.expected || env.cards.length} ${card.merchant} ${card.reward} ${card.added ? "Success Added" : env.modernHome || env.isCategory() ? "Add offer" : ""}`;
      },
      querySelector(selector) {
        if (selector === ADDED) return card.added ? {} : null;
        throw new Error(`Unexpected card querySelector: ${selector}`);
      },
      querySelectorAll(selector) {
        if (selector !== PLUS) throw new Error(`Unexpected card querySelectorAll: ${selector}`);
        return Array.from({ length: card.plusCount ?? (card.added ? 0 : 1) }, () => card.plus);
      },
      closest() { return card.disabledAncestor ? {} : null; },
      scrollIntoView() { env.scrolled = card.id; env.onScroll?.(card); }
    };
    card.plus = {
      ...element(), tagName: "svg", contains(node) { return node === this.child; },
      dispatchEvent(event) {
        env.clicks.push({ id: card.id, target: this, event });
        if (env.onClick) env.onClick(card, event);
        else card.added = true;
        return true;
      }
    };
    return card;
  };
  env.cards = specs.map(env.makeCard);
  const grid = {
    querySelectorAll(selector) {
      if (selector === TILE) return env.cards;
      if (["input[type=\"checkbox\"]", "input[type='checkbox']", "input[type=checkbox]"].includes(selector)) return env.checkboxes;
      if (selector === SORT) return env.isCategory() ? Array.from({ length: env.sortCount ?? 1 }, () => sort) : [];
      throw new Error(`Unexpected grid selector: ${selector}`);
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  };
  const sort = { ...element(), get textContent() { return env.sortLabel; } };
  const account = {
    ...element(), get textContent() { return env.accountText; },
    getAttribute: (name) => name === "aria-label" ? env.accountLabel : name === "aria-expanded" && env.accountExpanded ? "true" : null
  };
  const allLink = {
    ...element(), tagName: "BUTTON", textContent: "All",
    click() {
      env.navigationClicks++;
      if (env.onAllNavigate) env.onAllNavigate(env);
      else env.setRoute(CATEGORY, initialAccount);
    }
  };
  const back = {
    ...element(),
    click() {
      env.backs++;
      env.setRoute(env.backRoute || initialGridPath, env.backAccount || initialAccount);
      env.onBack?.(env);
    }
  };
  const nav = {
    shadowRoot: {
      querySelector(selector) {
        assert.equal(selector, 'button#back-button[aria-label="Back"]');
        return env.missingBack ? null : back;
      }
    }
  };
  const document = {
    get visibilityState() { return env.visibility; },
    body: { append(host) { env.panels.push(host); } },
    createElement() {
      const host = { ...element() };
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
      if (selector === GRID) return env.isHub() && !env.modernHome ? [grid] : [];
      if (selector === CATEGORY_GRID) return env.isCategory() && !env.categoryNotReady ? [grid] : [];
      if (selector === VIRTUAL_GRID) return env.isHub() && env.modernHome ? [grid] : [];
      if (selector === ALL_LINK) return env.isHub() && env.modernHome ? Array.from({ length: env.allLinkCount ?? 1 }, () => allLink) : [];
      if (selector === ACCOUNT) return !env.isCategory() && env.accountSelector !== false ? Array.from({ length: env.accountCount ?? 1 }, () => account) : [];
      if (selector === SORT) return env.isCategory() ? Array.from({ length: env.sortCount ?? 1 }, () => sort) : [];
      if (selector === MODAL) return env.dialogs;
      if (["input[type=\"checkbox\"]", "input[type='checkbox']", "input[type=checkbox]"].includes(selector)) return env.checkboxes;
      if (selector === "h2") return [{ textContent: "Freedom Flex (...1234)" }];
      throw new Error(`Unexpected document querySelectorAll: ${selector}`);
    },
    querySelector(selector) {
      if ([GRID, CATEGORY_GRID, VIRTUAL_GRID, ALL_LINK, ACCOUNT, SORT].includes(selector)) return this.querySelectorAll(selector)[0] || null;
      if (selector === '[data-testid="backNavigation"]') return env.isHub() ? null : nav;
      throw new Error(`Unexpected document querySelector: ${selector}`);
    },
    elementFromPoint() {
      if (!env.scrolled && env.isHub() && env.modernHome) return allLink;
      const card = env.cards.find((c) => c.id === env.scrolled);
      return env.hitOverride || (card?.covered ? {} : card?.plus);
    }
  };

  const window = {};
  const context = vm.createContext({
    window, document, location: env.location, URLSearchParams, AbortController, DOMException,
    Date: { now: () => env.now },
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    MouseEvent: class MouseEvent {
      constructor(type, init) { this.type = type; Object.assign(this, init); }
    },
    console: {
      info: (...args) => env.logs.push(args), warn: (...args) => env.logs.push(args)
    },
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
    clearTimeout(timer) { timer.cancelled = true; env.timers.delete(timer); }
  });
  env.evaluate = () => vm.runInContext(source, context, { timeout: 1000 });
  env.helper = () => window.chaseOffersHelper;
  if (!env.deferEvaluation) env.ready = env.evaluate();
  return env;
}

test("preview identifies saved offers and never dispatches a click", () => {
  const env = fixture([{ id: "FIGG:saved", added: true }, { id: "CDLX:1" }]);
  assert.equal(env.helper().report.mode, "preview");
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
  assert.match(env.ui.scope.textContent, /Only Freedom Flex/);
});

test("modern All page previews every offer without requiring a Home account selector", async () => {
  const specs = Array.from({ length: 141 }, (_, i) => ({ id: `FIGG:${1000 + i}`, added: i < 31 }));
  const env = fixture(specs, {
    expected: 141, accountSelector: false,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  assert.equal(env.helper().report.total, 141);
  assert.equal(env.helper().report.available, 110);
  assert.equal(env.navigationClicks, 0);
  assert.equal(env.clicks.length, 0);
});

test("modern partial Home opens the native All page once before installing a read-only preview", async () => {
  const env = fixture(Array.from({ length: 45 }, (_, i) => ({ id: `FIGG:${1000 + i}` })), {
    expected: 141, modernHome: true,
    onAllNavigate(state) {
      state.cards = Array.from({ length: 141 }, (_, i) => state.makeCard({ id: `FIGG:${1000 + i}`, added: i < 31 }));
      state.setRoute(CATEGORY);
    }
  });
  await env.ready;
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.helper().report.total, 141);
  assert.equal(env.helper().report.available, 110);
  assert.equal(env.clicks.length, 0);
});

test("duplicate bookmark invocations while All is opening share one navigation and expose no start action", async () => {
  const env = fixture([{ id: "FIGG:opening" }], { modernHome: true, categoryNotReady: true });
  const duplicate = env.evaluate();
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.helper(), undefined);
  assert.equal(env.clicks.length, 0);
  env.categoryNotReady = false;
  await env.ready;
  await duplicate;
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
});

test("All bootstrap waits for the sort control after its route and offers root mount", async () => {
  const env = fixture([{ id: "FIGG:late-sort" }], { modernHome: true, sortCount: 0 });
  assert.equal(env.helper(), undefined);
  env.beforeTimer = () => { if (env.isCategory()) env.sortCount = 1; };
  await env.ready;
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
});

test("a timed-out All navigation never activates and releases its opening lock for retry", async () => {
  const env = fixture([{ id: "FIGG:navigation" }], { modernHome: true, onAllNavigate() {} });
  await Promise.resolve(env.ready).catch(() => {});
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.helper(), undefined);
  assert.equal(env.clicks.length, 0);
  env.onAllNavigate = (state) => state.setRoute(CATEGORY);
  await env.evaluate();
  assert.equal(env.navigationClicks, 2);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.clicks.length, 0);
});

test("All navigation rejects another account or a non-ALL category without installing an activator", async () => {
  for (const destination of [
    `#${CATEGORY}?accountId=another-account&offerCategoryName=ALL`,
    `#${CATEGORY}?accountId=test-account&offerCategoryName=Shopping`,
    `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL&offerCategoryName=ALL`
  ]) {
    const env = fixture([{ id: "FIGG:scope" }], {
      modernHome: true,
      onAllNavigate(state) { state.location.hash = destination; }
    });
    await Promise.resolve(env.ready).catch(() => {});
    assert.equal(env.navigationClicks, 1);
    assert.equal(env.helper(), undefined);
    assert.equal(env.clicks.length, 0);
  }
});

test("missing or ambiguous native All navigation never becomes a fallback offer click", async () => {
  for (const allLinkCount of [0, 2]) {
    const env = fixture([{ id: "FIGG:no-all" }], { modernHome: true, allLinkCount });
    await Promise.resolve(env.ready).catch(() => {});
    assert.equal(env.navigationClicks, 0);
    assert.equal(env.helper(), undefined);
    assert.equal(env.clicks.length, 0);
  }
});

test("duplicate blank or absent account IDs prevent installation", async () => {
  for (const query of ["", "accountId=", "accountId=%20", "accountId=a&accountId=a", "accountId=a&accountId=b"]) {
    const env = fixture([{ id: "FIGG:ambiguous-account" }], {
      deferEvaluation: true,
      location: { hash: `#${HUB}${query ? `?${query}` : ""}` }
    });
    await Promise.resolve().then(() => env.evaluate()).catch(() => {});
    assert.equal(env.helper(), undefined);
    assert.equal(env.navigationClicks, 0);
    assert.equal(env.clicks.length, 0);
  }
});

test("modern category requires exactly one literal ALL category parameter", async () => {
  for (const query of ["", "offerCategoryName=", "offerCategoryName=All", "offerCategoryName=Shopping", "offerCategoryName=ALL&offerCategoryName=ALL"]) {
    const env = fixture([{ id: "FIGG:category-scope" }], {
      deferEvaluation: true,
      location: { hash: `#${CATEGORY}?accountId=test-account${query ? `&${query}` : ""}` }
    });
    await Promise.resolve().then(() => env.evaluate()).catch(() => {});
    assert.equal(env.helper(), undefined);
    assert.equal(env.clicks.length, 0);
  }
});

test("modern All keeps partial grids disabled instead of claiming a complete preview", async () => {
  const env = fixture([{ id: "FIGG:partial" }], {
    expected: 141,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.match(env.ui.status.textContent, /complete grid is not loaded/);
  await env.helper().start();
  assert.equal(env.clicks.length, 0);
});

test("featured carousel duplicates and out-of-grid offer controls are excluded from the All scan", async () => {
  const env = fixture([{ id: "FIGG:known" }, { id: "FIGG:saved", added: true }], {
    carouselCards: [{ id: "carousel_0_FIGG:known" }, { id: "carousel_1_FIGG:unrelated" }],
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  assert.equal(env.helper().report.total, 2);
  assert.equal(env.helper().report.available, 1);
  const report = await env.helper().start();
  assert.equal(report.confirmed, 1);
  assert.deepEqual(env.clicks.map((click) => click.id), ["FIGG:known"]);
});

test("modern All activation and shadow Back return to the same All route and account", async () => {
  const env = fixture([{ id: "FIGG:modern-detail" }], {
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.backs, 1);
  assert.equal(env.isCategory(), true);
});

test("modern native Back may return Home before one read-only All navigation verifies the saved offer", async () => {
  const env = fixture([{ id: "FIGG:express" }, { id: "FIGG:other" }], {
    modernHome: true, backRoute: HUB,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(report.attempted, 1);
  assert.equal(report.remaining, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.backs, 1);
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.isCategory(), true);
});

test("Back-to-Home recovery waits for the All sort control before restoring the preview scope", async () => {
  const env = fixture([{ id: "FIGG:return-sort" }], {
    modernHome: true, backRoute: HUB,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
    onAllNavigate(state) { state.setRoute(CATEGORY); state.sortCount = 0; }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  env.beforeTimer = () => { if (env.navigationClicks && env.isCategory()) env.sortCount = 1; };
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.backs, 1);
  assert.equal(env.navigationClicks, 1);
});

test("repeated Home renders during return recovery cause only one native All navigation", async () => {
  let homeWaits = 0;
  const env = fixture([{ id: "FIGG:slow-home-return" }], {
    modernHome: true, backRoute: HUB,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
    onAllNavigate() {}
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  env.beforeTimer = () => {
    if (env.navigationClicks === 1 && env.isHub() && ++homeWaits >= 3) env.setRoute(CATEGORY);
  };
  const report = await env.helper().start(1);
  assert.equal(report.outcome, "finished");
  assert.equal(report.confirmed, 1);
  assert.ok(homeWaits >= 3);
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.clicks.length, 1);
});

test("return recovery stays bounded when the All sort control never becomes ready", async () => {
  const env = fixture([{ id: "FIGG:missing-return-sort" }, { id: "FIGG:unattempted" }], {
    modernHome: true, backRoute: HUB,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
    onAllNavigate(state) { state.setRoute(CATEGORY); state.sortCount = 0; }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.navigationClicks, 1);
  assert.ok(env.now <= 21000);
});

test("native Back to another account or an unrelated route cannot trigger All recovery", async () => {
  for (const change of ["account", "route", "category"]) {
    const env = fixture([{ id: "FIGG:wrong-return" }, { id: "FIGG:unattempted" }], {
      modernHome: true, backRoute: HUB,
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
      onBack(state) {
        if (change === "account") state.setRoute(HUB, "another-account");
        else if (change === "route") state.setRoute("/dashboard/accounts");
        else state.location.hash = `#${CATEGORY}?accountId=test-account&offerCategoryName=Shopping`;
      }
    });
    await env.ready;
    env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention", change);
    assert.equal(report.confirmed, 0);
    assert.equal(env.clicks.length, 1);
    assert.equal(env.backs, 1);
    assert.equal(env.navigationClicks, 0);
  }
});

test("All recovery rejects a changed account or category after its one navigation click", async () => {
  for (const destination of [
    `#${CATEGORY}?accountId=another-account&offerCategoryName=ALL`,
    `#${CATEGORY}?accountId=test-account&offerCategoryName=Shopping`
  ]) {
    const env = fixture([{ id: "FIGG:recovery-scope" }, { id: "FIGG:unattempted" }], {
      modernHome: true, backRoute: HUB,
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
      onAllNavigate(state) { state.location.hash = destination; }
    });
    await env.ready;
    env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.confirmed, 0);
    assert.equal(env.clicks.length, 1);
    assert.equal(env.navigationClicks, 1);
  }
});

test("a missing All return control stops without retrying an offer that already saved", async () => {
  const env = fixture([{ id: "FIGG:no-return-all" }, { id: "FIGG:unattempted" }], {
    modernHome: true, backRoute: HUB, allLinkCount: 0,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.cards[0].added, true);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.navigationClicks, 0);
  assert.equal(await env.helper().start(), report);
  assert.equal(env.clicks.length, 1);
});

test("an open dialog after native Back blocks recovery and no dialog action is attempted", async () => {
  const dialog = {
    isConnected: true, getBoundingClientRect: () => rect,
    getAttribute: (name) => name === "aria-hidden" ? "false" : null
  };
  const env = fixture([{ id: "FIGG:return-dialog" }], {
    modernHome: true, backRoute: HUB,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
    onBack(state) { state.dialogs = [dialog]; }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.navigationClicks, 0);
});

test("returned All filters and the same-offer saved marker must still match before confirmation", async () => {
  for (const change of ["filters", "saved state", "plus control remains"]) {
    const env = fixture([{ id: "FIGG:return-verify" }, { id: "FIGG:unattempted" }], {
      modernHome: true, backRoute: HUB, checkboxes: [checkbox("test-return-filter")],
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` },
      onAllNavigate(state) {
        state.setRoute(CATEGORY);
        if (change === "filters") state.checkboxes[0].checked = true;
        else if (change === "saved state") state.cards[0].added = false;
        else state.cards[0].plusCount = 1;
      }
    });
    await env.ready;
    env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention", change);
    assert.equal(report.confirmed, 0);
    assert.equal(env.clicks.length, 1);
    assert.equal(env.navigationClicks, 1);
  }
});

test("Home outside an exact pending-detail Back transition remains unexpected", async () => {
  const env = fixture([{ id: "FIGG:unexpected-home" }, { id: "FIGG:unattempted" }], {
    modernHome: true,
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  env.onClick = (card) => { card.added = true; env.setRoute(HUB); };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.backs, 0);
  assert.equal(env.navigationClicks, 0);
});

test("modern account and category changes before activation stop without a click", async () => {
  for (const changed of [
    `#${CATEGORY}?accountId=another-account&offerCategoryName=ALL`,
    `#${CATEGORY}?accountId=test-account&offerCategoryName=Shopping`,
    `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL&offerCategoryName=ALL`,
    `#${CATEGORY}?accountId=test-account&accountId=another-account&offerCategoryName=ALL`
  ]) {
    const env = fixture([{ id: "FIGG:guard" }], {
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
    });
    await env.ready;
    env.onScroll = () => { env.location.hash = changed; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.attempted, 0);
    assert.equal(env.clicks.length, 0);
  }
});

test("a legacy account-selector label change stops even when hash accountId is unchanged", async () => {
  for (const field of ["accountText", "accountLabel"]) {
    const env = fixture([{ id: "FIGG:selector" }]);
    env.onScroll = () => { env[field] = "Another Test Chase Card"; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.attempted, 0);
    assert.equal(env.clicks.length, 0);
  }
});

test("an expanded or ambiguous account picker prevents initial offer actions", async () => {
  for (const options of [{ accountExpanded: true }, { accountCount: 2 }]) {
    const env = fixture([{ id: "FIGG:picker" }], { deferEvaluation: true, ...options });
    await Promise.resolve().then(() => env.evaluate()).catch(() => {});
    assert.equal(env.helper(), undefined);
    assert.equal(env.navigationClicks, 0);
    assert.equal(env.clicks.length, 0);
  }
});

function checkbox(value) {
  return {
    type: "checkbox", value, checked: false, testid: `filter-${value}`,
    getAttribute(name) { return name === "type" ? this.type : name === "data-testid" ? this.testid : null; }
  };
}

test("modern checkbox filter identity and selection changes stop before activation", async () => {
  for (const field of ["type", "value", "checked", "testid"]) {
    const env = fixture([{ id: "FIGG:filters" }], {
      checkboxes: Array.from({ length: 9 }, (_, i) => checkbox(`test-${i}`)),
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
    });
    await env.ready;
    env.onScroll = () => { env.checkboxes[0][field] = field === "checked" ? true : "changed-filter"; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention", field);
    assert.equal(report.attempted, 0, field);
    assert.equal(env.clicks.length, 0);
  }
});

test("modern sort changes stop before activation", async () => {
  const env = fixture([{ id: "FIGG:sort" }], {
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  env.onScroll = () => { env.sortLabel = "Expiring soon"; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.attempted, 0);
  assert.equal(env.clicks.length, 0);
});

test("filter or sort changes after one click prevent confirmation and additional offers", async () => {
  for (const change of ["filter", "sort"]) {
    const env = fixture([{ id: "FIGG:first" }, { id: "FIGG:second" }], {
      checkboxes: [checkbox("test-filter")],
      location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
    });
    await env.ready;
    env.onClick = (card) => {
      card.added = true;
      if (change === "filter") env.checkboxes[0].checked = true;
      else env.sortLabel = "Newest";
    };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.confirmed, 0);
    assert.equal(report.attempted, 1);
    assert.equal(env.clicks.length, 1);
  }
});

test("same-ID merchant or reward changes while scrolling prevent activation", async () => {
  for (const field of ["merchant", "reward"]) {
    const env = fixture([{ id: "FIGG:changed" }]);
    env.onScroll = (card) => { card[field] = "Changed offer metadata"; };
    const report = await env.helper().start();
    assert.equal(report.outcome, "needs attention");
    assert.equal(report.attempted, 0);
    assert.equal(env.clicks.length, 0);
  }
});

test("a saved marker arriving before its plus control disappears never causes another activation", async () => {
  const env = fixture([{
    id: "FIGG:transition", plusCount: 1,
    label: "1 of 1 Test Merchant 10% cash back Add offer"
  }]);
  env.onScroll = (card) => { card.added = true; };
  const report = await env.helper().start();
  assert.equal(report.outcome, "needs attention");
  assert.equal(report.attempted, 0);
  assert.equal(env.clicks.length, 0);
});

test("one exact SVG event per offer; skips saved offers and keeps same-merchant IDs distinct", async () => {
  const env = fixture([
    { id: "FIGG:saved", added: true },
    { id: "CDLX:1", merchant: "Same Merchant" },
    { id: "CDLX:2", merchant: "Same Merchant" }
  ]);
  const result = await env.helper().start();
  assert.equal(result.outcome, "finished");
  assert.equal(result.attempted, 2);
  assert.equal(result.confirmed, 2);
  assert.deepEqual(env.clicks.map((c) => c.id), ["CDLX:1", "CDLX:2"]);
  for (const click of env.clicks) {
    assert.equal(click.target.tagName, "svg");
    assert.equal(click.event.type, "click");
    assert.equal(click.event.bubbles, true);
    assert.equal(click.event.composed, true);
  }
});

test("Add 1 enforces its limit and accepts a grid with one card", async () => {
  const env = fixture([{ id: "FIGG:only" }]);
  const result = await env.helper().start(1);
  assert.equal(result.outcome, "finished");
  assert.equal(result.confirmed, 1);
  assert.equal(env.clicks.length, 1);
  assert.equal(result.remaining, 0);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.ui.all.textContent, "Add 0 available offers");
  const multiple = fixture([{ id: "FIGG:1" }, { id: "FIGG:2" }]);
  const limited = await multiple.helper().start(1);
  assert.equal(limited.confirmed, 1);
  assert.equal(multiple.clicks.length, 1);
  assert.equal(multiple.cards[1].added, false);
  assert.equal(limited.remaining, 1);
  assert.equal(multiple.ui.one.disabled, false);
  assert.equal(multiple.ui.all.disabled, false);
  assert.equal(multiple.ui.all.textContent, "Add 1 available offers");
  const continued = await multiple.helper().start();
  assert.equal(continued.confirmed, 1);
  assert.equal(continued.remaining, 0);
  assert.equal(multiple.clicks.length, 2);
  assert.equal(multiple.ui.one.disabled, true);
  assert.equal(multiple.ui.all.disabled, true);
});

test("reacquires replacement cards after scrolling and survives inline reorder", async () => {
  const env = fixture([{ id: "FIGG:1" }, { id: "FIGG:2" }]);
  const first = env.cards[0];
  env.onScroll = (card) => {
    const replacement = env.makeCard({ id: card.id });
    card.isConnected = card.plus.isConnected = false;
    env.cards = env.cards.map((c) => c === card ? replacement : c);
  };
  env.onClick = (card) => { card.added = true; env.cards.reverse(); };
  const result = await env.helper().start();
  assert.equal(result.confirmed, 2);
  assert.equal(result.outcome, "finished");
  assert.notEqual(env.clicks[0].target, first.plus);
  assert.deepEqual(env.clicks.map((c) => c.id), ["FIGG:1", "FIGG:2"]);
});

test("returns through the exact shadow Back control and verifies the grid marker", async () => {
  const env = fixture();
  env.onClick = (card) => { card.added = true; env.setRoute(DETAIL + card.id); };
  const result = await env.helper().start();
  assert.equal(result.confirmed, 1);
  assert.equal(result.outcome, "finished");
  assert.equal(env.backs, 1);
  assert.equal(env.isHub(), true);
});

test("handles a delayed detail transition after inline success", async () => {
  const env = fixture();
  let navigated = false;
  env.beforeTimer = (ms) => {
    if (ms === 1600 && !navigated) {
      navigated = true;
      env.setRoute(DETAIL + env.cards[0].id);
    }
  };
  const result = await env.helper().start();
  assert.equal(result.confirmed, 1);
  assert.equal(result.outcome, "finished");
  assert.equal(env.backs, 1);
  assert.equal(env.clicks.length, 1);
});

test("detail route alone is not counted as successful activation", async () => {
  const env = fixture();
  env.onClick = (card) => env.setRoute(DETAIL + card.id);
  const result = await env.helper().start();
  assert.equal(env.backs, 1);
  assert.equal(result.attempted, 1);
  assert.equal(result.confirmed, 0);
  assert.equal(result.outcome, "needs attention");
});

test("account change during scrolling prevents every activation click", async () => {
  const env = fixture();
  env.onScroll = () => env.setRoute(HUB, "another-account");
  const result = await env.helper().start();
  assert.equal(result.outcome, "needs attention");
  assert.match(result.message, /selected account changed/);
  assert.equal(result.attempted, 0);
  assert.equal(env.clicks.length, 0);
});

test("account change after a click stops before confirming or adding another offer", async () => {
  const env = fixture([{ id: "FIGG:1" }, { id: "FIGG:2" }]);
  env.onClick = (card) => { card.added = true; env.setRoute(HUB, "another-account"); };
  const result = await env.helper().start();
  assert.equal(result.outcome, "needs attention");
  assert.equal(result.attempted, 1);
  assert.equal(result.confirmed, 0);
  assert.equal(env.clicks.length, 1);
});

test("uncertain activation stops after one click without attempting another offer", async () => {
  const env = fixture([{ id: "FIGG:1" }, { id: "FIGG:2" }]);
  env.onClick = () => {};
  const result = await env.helper().start();
  assert.equal(result.outcome, "needs attention");
  assert.equal(result.attempted, 1);
  assert.equal(result.confirmed, 0);
  assert.equal(result.rows[0].status, "unconfirmed");
  assert.equal(result.rows[1].status, "not attempted");
  assert.equal(env.clicks.length, 1);
  assert.match(env.ui.status.textContent, /may have succeeded/);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.ui.preview.disabled, false);
});

test("repeated invocation and concurrent start cannot create overlapping runs", async () => {
  const env = fixture();
  const helper = env.helper();
  const running = helper.start();
  env.evaluate();
  const duplicate = await helper.start();
  assert.equal(duplicate, undefined);
  assert.equal(env.helper(), helper);
  assert.equal(env.panels.length, 1);
  await running;
  assert.equal(env.clicks.length, 1);
});

test("Stop aborts an activation wait without retrying or advancing", async () => {
  const env = fixture([{ id: "FIGG:1" }, { id: "FIGG:2" }]);
  env.onClick = () => {};
  env.beforeTimer = (ms) => { if (ms === 200) env.helper().stop(); };
  const result = await env.helper().start();
  assert.equal(result.outcome, "stopped");
  assert.equal(result.confirmed, 0);
  assert.equal(env.clicks.length, 1);
  assert.equal(env.helper().running, false);
  assert.equal(env.ui.one.disabled, true);
  assert.equal(env.ui.all.disabled, true);
  assert.equal(env.ui.preview.disabled, false);
});

test("direct API restarts after uncertain or stopped activation require a fresh preview", async () => {
  for (const stop of [false, true]) {
    const env = fixture([{ id: "FIGG:restart" }]);
    env.onClick = () => {};
    if (stop) env.beforeTimer = (ms) => { if (ms === 200) env.helper().stop(); };
    const report = await env.helper().start();
    assert.equal(report.outcome, stop ? "stopped" : "needs attention");
    assert.equal(env.clicks.length, 1);
    env.onClick = null;
    env.beforeTimer = null;
    assert.equal(await env.helper().start(), report);
    assert.equal(env.clicks.length, 1);
    env.helper().preview();
    const resumed = await env.helper().start(1);
    assert.equal(resumed.confirmed, 1);
    assert.equal(env.clicks.length, 2);
  }
});

test("a cached closed controller cannot preview or activate again", async () => {
  const env = fixture([{ id: "FIGG:closed" }]);
  const old = env.helper();
  old.close();
  assert.equal(env.helper(), undefined);
  assert.equal(old.preview(), null);
  assert.equal(await old.start(), old.report);
  assert.equal(env.clicks.length, 0);
  assert.equal(env.panels.length, 0);
});

test("an old controller cannot activate while a replacement bookmark is opening All", async () => {
  const env = fixture([{ id: "FIGG:old-opening" }], {
    location: { hash: `#${CATEGORY}?accountId=test-account&offerCategoryName=ALL` }
  });
  await env.ready;
  const old = env.helper();
  env.modernHome = true;
  env.categoryNotReady = true;
  env.setRoute(HUB);
  const opening = env.evaluate();
  assert.equal(env.helper(), undefined);
  env.categoryNotReady = false;
  assert.equal(await old.start(), old.report);
  assert.equal(old.preview(), null);
  await opening;
  assert.notEqual(env.helper(), old);
  assert.equal(env.helper().report.available, 1);
  assert.equal(env.navigationClicks, 1);
  assert.equal(env.clicks.length, 0);
});

test("covered plus control causes no fallback tile click", async () => {
  const env = fixture([{ id: "FIGG:1", covered: true }]);
  const result = await env.helper().start();
  assert.equal(result.outcome, "needs attention");
  assert.equal(env.clicks.length, 0);
  assert.match(result.message, /covered or outside/);
});

test("partially mounted grid disables actions instead of claiming completeness", async () => {
  const env = fixture([{ id: "FIGG:1" }], { expected: 2 });
  assert.equal(env.ui.one.disabled, true);
  assert.match(env.ui.status.textContent, /complete grid is not loaded/);
  const result = await env.helper().start();
  assert.equal(result, null);
  assert.equal(env.clicks.length, 0);
});

test("unexpected detail offer stops without pressing Back or another plus", async () => {
  const env = fixture();
  env.onClick = () => env.setRoute(DETAIL + "FIGG:other");
  const result = await env.helper().start();
  assert.equal(result.outcome, "needs attention");
  assert.equal(result.confirmed, 0);
  assert.equal(env.backs, 0);
  assert.equal(env.clicks.length, 1);
});

test("hidden tab prevents activation", async () => {
  const env = fixture();
  env.visibility = "hidden";
  const result = await env.helper().start();
  assert.equal(result.attempted, 0);
  assert.match(result.message, /no longer active/);
});
