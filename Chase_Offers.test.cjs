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
const DETAIL = "/dashboard/merchantOffers/offer-activated/";
const GRID = '[data-testid="grid-items-container"]';
const TILE = 'a[role="button"][data-testid="commerce-tile"]';
const PLUS = '[data-testid="commerce-tile-button"]';
const ADDED = '[data-testid="offer-tile-alert-container-success"]';
const rect = { left: 100, top: 100, width: 32, height: 32 };

function fixture(specs = [{ id: "FIGG:1" }], options = {}) {
  const env = {
    now: 0, cards: [], clicks: [], backs: 0, panels: [], timers: new Set(),
    logs: [], scrolled: null, visibility: "visible", ...options
  };
  env.location = {
    protocol: "https:", hostname: "secure.chase.com", pathname: "/web/auth/dashboard",
    hash: `#${HUB}?accountId=test-account`
  };
  env.setRoute = (route, account = "test-account") => {
    env.location.hash = `#${route}?accountId=${account}`;
  };
  env.isHub = () => env.location.hash.startsWith(`#${HUB}?`);

  function element() {
    return {
      textContent: "", disabled: false, style: {}, isConnected: true,
      listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; },
      getBoundingClientRect() { return rect; }
    };
  }

  env.makeCard = function makeCard(spec) {
    const card = {
      ...element(), tagName: "A", id: spec.id, added: !!spec.added,
      merchant: spec.merchant || "Test Merchant", covered: !!spec.covered,
      plusCount: spec.plusCount, disabledAncestor: !!spec.disabledAncestor,
      getAttribute(name) {
        if (name !== "aria-label") return null;
        const ordinal = spec.ordinal || env.cards.indexOf(card) + 1;
        return `${ordinal} of ${env.expected || env.cards.length} ${card.merchant} 10% cash back ${card.added ? "Success Added" : ""}`;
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
      assert.equal(selector, TILE);
      return env.cards;
    }
  };
  const back = {
    ...element(),
    click() { env.backs++; env.setRoute(HUB); env.onBack?.(); }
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
      if (selector === GRID) return env.isHub() ? [grid] : [];
      if (selector === "h2") return [{ textContent: "Freedom Flex (...1234)" }];
      throw new Error(`Unexpected document querySelectorAll: ${selector}`);
    },
    querySelector(selector) {
      if (selector === GRID) return env.isHub() ? grid : null;
      if (selector === '[data-testid="backNavigation"]') return env.isHub() ? null : nav;
      throw new Error(`Unexpected document querySelector: ${selector}`);
    },
    elementFromPoint() {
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
  env.evaluate();
  env.helper = () => window.chaseOffersHelper;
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
  assert.equal(result.attempted, 0);
  assert.equal(result.outcome, "needs attention");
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
