(async () => {
  const ACTUALLY_CLICK = true; // Change to true after dry run
  const DELAY_MS = 2600;
  const MAX_OFFERS = 200;
  const MAX_IDLE_ROUNDS = 20;

  if (!location.hostname.includes("chase.com")) {
    throw new Error("Run this only on chase.com while logged into Chase.");
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;

    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);

    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.opacity !== "0"
    );
  }

  function textOf(el) {
    return (el?.innerText || el?.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function bodyText() {
    return textOf(document.body);
  }

  function isDetailPage() {
    const text = bodyText().toLowerCase();

    return (
      text.includes("about this deal") ||
      (text.includes("offer details") && text.includes("go to website")) ||
      (text.includes("added to card") && text.includes("offer details"))
    );
  }

  function looksLikeOfferText(text) {
    return /cash back|% cash back|% back|up to\s+\d+%|statement credit/i.test(text);
  }

  function isInfoOrHowToCard(text) {
    const lower = text.toLowerCase();

    return (
      /learn more about chase offers/.test(lower) ||
      /how simple it is to earn/.test(lower) ||
      /how chase offers work/.test(lower) ||
      /about chase offers/.test(lower) ||
      /total amount saved/.test(lower) ||
      /added offers/.test(lower) ||
      /expiring offers/.test(lower) ||
      /private client/.test(lower) ||
      /accounts pay & transfer/.test(lower) ||
      /benefits & travel/.test(lower) ||
      /go to website/.test(lower) ||
      /offer details/.test(lower)
    );
  }

  function isAlreadyAdded(text) {
    return /added to card|offer added|activated|already added/i.test(text);
  }

  function stableOfferKey(text) {
    let s = text
      .replace(/\s+/g, " ")
      .trim();

    s = s
      .replace(/added to card/gi, "")
      .replace(/offer added/gi, "")
      .replace(/activated/gi, "")
      .replace(/expires on.*$/i, "")
      .replace(/pay with.*$/i, "")
      .replace(/use at.*$/i, "")
      .replace(/use online.*$/i, "")
      .replace(/terms.*$/i, "")
      .trim();

    const offerMatch = s.match(
      /(up to\s+\$?[\d.]+|[\d.]+%\s*(?:cash\s*)?back|\$[\d.]+\s*cash\s*back)/i
    );

    const offerPart = offerMatch ? offerMatch[0].toLowerCase() : "";

    let merchantPart = s
      .split(/\s+up to\s+|\s+get\s+|\s+earn\s+|\s+save\s+|[\d.]+%\s*/i)[0]
      .trim();

    if (!merchantPart || merchantPart.length < 2) {
      merchantPart = s.slice(0, 60);
    }

    return `${merchantPart}|${offerPart}`
      .toLowerCase()
      .replace(/[^a-z0-9%$|.]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function findOfferCardFromElement(el) {
    let node = el;

    for (let i = 0; i < 15 && node; i++) {
      if (!node.getBoundingClientRect) {
        node = node.parentElement;
        continue;
      }

      const rect = node.getBoundingClientRect();
      const text = textOf(node);

      const cardSized =
        rect.width >= 180 &&
        rect.width <= 470 &&
        rect.height >= 120 &&
        rect.height <= 520;

      if (
        cardSized &&
        looksLikeOfferText(text) &&
        !isInfoOrHowToCard(text)
      ) {
        return node;
      }

      node = node.parentElement;
    }

    return null;
  }

  function getVisibleOfferCards() {
    if (isDetailPage()) return [];

    const elements = Array.from(
      document.querySelectorAll("div, section, article, li, span, p")
    );

    const cards = [];

    for (const el of elements) {
      if (!isVisible(el)) continue;

      const text = textOf(el);

      if (!looksLikeOfferText(text)) continue;
      if (isInfoOrHowToCard(text)) continue;

      const card = findOfferCardFromElement(el);

      if (!card) continue;

      const cardText = textOf(card);

      if (isInfoOrHowToCard(cardText)) continue;

      if (!cards.some((existing) => existing === card || existing.contains(card))) {
        cards.push(card);
      }
    }

    return cards.sort((a, b) => {
      const ar = a.getBoundingClientRect();
      const br = b.getBoundingClientRect();

      if (Math.abs(ar.top - br.top) > 10) return ar.top - br.top;
      return ar.left - br.left;
    });
  }

  function getCardSummary(card) {
    return textOf(card)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
  }

  function getClickTargetForCard(card) {
    const rect = card.getBoundingClientRect();

    const points = [
      [rect.right - 42, rect.bottom - 32],
      [rect.right - 35, rect.bottom - 35],
      [rect.right - 50, rect.bottom - 38],
      [rect.left + rect.width * 0.88, rect.top + rect.height * 0.88],
      [rect.left + rect.width * 0.91, rect.top + rect.height * 0.91]
    ];

    for (const [x, y] of points) {
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
        continue;
      }

      const el = document.elementFromPoint(x, y);

      if (!el || !card.contains(el)) continue;

      let node = el;

      for (let i = 0; i < 10 && node; i++) {
        if (node === card) break;

        const tag = node.tagName ? node.tagName.toLowerCase() : "";
        const role = node.getAttribute ? node.getAttribute("role") : "";
        const aria = node.getAttribute ? node.getAttribute("aria-label") || "" : "";
        const style = getComputedStyle(node);

        const badTarget =
          /details|terms|learn|website|back|close|menu/i.test(aria);

        const clickable =
          !badTarget &&
          (
            tag === "button" ||
            tag === "a" ||
            role === "button" ||
            node.onclick ||
            style.cursor === "pointer" ||
            /add|plus|offer/i.test(aria)
          );

        if (clickable && card.contains(node)) {
          return { el: node, x, y };
        }

        node = node.parentElement;
      }

      return { el, x, y };
    }

    return null;
  }

  /*
    One click only.
    This avoids pointerdown/mouseup/click combinations that Chase may treat as duplicate actions.
  */
  function clickOnce(target) {
    const { el, x, y } = target;

    if (typeof el.click === "function") {
      el.click();
      return;
    }

    el.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: x,
        clientY: y
      })
    );
  }

  function clickElementOnce(el) {
    const rect = el.getBoundingClientRect();

    clickOnce({
      el,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    });
  }

  function findBackButton() {
    const elements = Array.from(
      document.querySelectorAll("button, a, [role='button'], [aria-label]")
    );

    for (const el of elements) {
      if (!isVisible(el)) continue;

      const label = [
        textOf(el),
        el.getAttribute?.("aria-label"),
        el.getAttribute?.("title")
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const rect = el.getBoundingClientRect();

      const likelyTopLeftBack =
        /\bback\b/.test(label) &&
        rect.left < window.innerWidth * 0.35 &&
        rect.top < 260;

      if (likelyTopLeftBack) return el;
    }

    return null;
  }

  async function waitForDetailPage(timeoutMs = 12000) {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      if (isDetailPage()) return true;
      await sleep(500);
    }

    return false;
  }

  async function waitForOfferGrid(timeoutMs = 22000) {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      const cards = getVisibleOfferCards();

      if (!isDetailPage() && cards.length >= 2) {
        return true;
      }

      await sleep(700);
    }

    return false;
  }

  async function returnToOfferGrid() {
    console.log("Returning to Chase Offers grid...");

    const backButton = findBackButton();

    if (backButton) {
      console.log("Clicking Chase Back button...");
      clickElementOnce(backButton);
    } else {
      console.log("Chase Back button not found. Using history.back()...");
      history.back();
    }

    let returned = await waitForOfferGrid();

    if (!returned && isDetailPage()) {
      console.warn("Still on detail page after Chase Back. Trying browser history.back()...");
      history.back();
      returned = await waitForOfferGrid();
    }

    if (!returned) {
      throw new Error(
        "Could not return to the offer grid. Stopping to avoid clicking the wrong thing."
      );
    }

    console.log("Back on offer grid.");
    await sleep(1800);
    return true;
  }

  const processedKeys = new Set();

  let count = 0;
  let idleRounds = 0;

  console.log("Scanning Chase Offers cards...");

  while (count < MAX_OFFERS && idleRounds < MAX_IDLE_ROUNDS) {
    if (isDetailPage()) {
      await returnToOfferGrid();
      continue;
    }

    const cards = getVisibleOfferCards();

    console.log(`Visible merchant offer cards found: ${cards.length}`);

    let didWork = false;

    for (const card of cards) {
      const summary = getCardSummary(card);
      const key = stableOfferKey(summary);

      if (!summary || !key) continue;

      if (processedKeys.has(key)) {
        console.log("Skipping already processed offer:", key);
        continue;
      }

      if (isInfoOrHowToCard(summary)) {
        console.log("Skipping info/how-to card:", summary);
        processedKeys.add(key);
        continue;
      }

      if (isAlreadyAdded(summary)) {
        console.log("Skipping already-added offer:", summary);
        processedKeys.add(key);
        continue;
      }

      card.scrollIntoView({
        block: "center",
        behavior: "smooth"
      });

      await sleep(1100);

      if (isDetailPage()) {
        await returnToOfferGrid();
        didWork = true;
        break;
      }

      const target = getClickTargetForCard(card);

      if (!target) {
        console.warn("No plus target found for:", summary);
        processedKeys.add(key);
        continue;
      }

      if (!ACTUALLY_CLICK) {
        card.style.outline = "3px solid orange";
        card.style.borderRadius = "12px";

        target.el.style.outline = "4px solid red";
        target.el.style.borderRadius = "999px";

        console.log(`[DRY RUN] Would click once for key="${key}" summary="${summary}"`, target.el);

        processedKeys.add(key);
        count++;
        didWork = true;

        await sleep(700);
        continue;
      }

      /*
        Mark it processed BEFORE clicking.
        This prevents the same offer from being clicked again if Chase redraws the card
        with slightly different text after returning from the detail page.
      */
      processedKeys.add(key);

      console.log(`[${count + 1}] Clicking once for key="${key}" summary="${summary}"`);

      clickOnce(target);

      const openedDetails = await waitForDetailPage();

      if (openedDetails) {
        console.log("Offer detail page detected. Waiting briefly, then returning...");
        await sleep(2600);
        await returnToOfferGrid();
      } else {
        console.log("No detail page detected. Continuing...");
      }

      count++;
      didWork = true;

      await sleep(DELAY_MS);

      break;
    }

    if (!didWork) {
      idleRounds++;
      console.log(`No new merchant cards found. Scrolling... ${idleRounds}/${MAX_IDLE_ROUNDS}`);
      window.scrollBy(0, Math.floor(window.innerHeight * 0.85));
      await sleep(DELAY_MS);
    } else {
      idleRounds = 0;
      window.scrollBy(0, Math.floor(window.innerHeight * 0.65));
      await sleep(1400);
    }
  }

  console.log(
    ACTUALLY_CLICK
      ? `Done. Attempted to add ${count} Chase offer(s).`
      : `Dry run done. Highlighted ${count} merchant offer card(s). If the red outline is on the + button area, refresh, set ACTUALLY_CLICK=true, and run again.`
  );
})();
