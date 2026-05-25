(async () => {
  const ACTUALLY_CLICK = true; // change to true after confirming it highlights the right buttons
  const INCLUDE_PLUS_ONLY_BUTTONS = true;
  const DELAY_MS = 1200;
  const MAX_CLICKS = 300;
  const MAX_ROUNDS_WITH_NO_BUTTONS = 10;

  if (!location.hostname.includes("americanexpress.com")) {
    throw new Error("Run this only on the American Express offers page.");
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const isVisible = (el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      style.opacity !== "0"
    );
  };

  const getAttrs = (el) => {
    return [
      el.innerText,
      el.textContent,
      el.title,
      el.ariaLabel,
      el.getAttribute("aria-label"),
      el.getAttribute("data-testid"),
      el.getAttribute("data-test-id"),
      el.getAttribute("data-test")
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  };

  const getNearbyText = (el) => {
    let node = el;
    for (let i = 0; i < 5 && node; i++) {
      const txt = node.innerText || node.textContent || "";
      if (
        /expires|offer|terms|statement credit|spend|get|back|membership rewards|reward dollars/i.test(
          txt
        )
      ) {
        return txt.replace(/\s+/g, " ").slice(0, 300);
      }
      node = node.parentElement;
    }
    return "";
  };

  const looksLikeOfferArea = (el) => {
    const nearby = getNearbyText(el);
    return /expires|offer|terms|statement credit|spend|get|back|membership rewards|reward dollars/i.test(
      nearby
    );
  };

  const isBadButton = (el) => {
    const text = getAttrs(el).toLowerCase();
    return /filter|sort|menu|close|learn more|details|terms|search|remove|added|enrolled/.test(
      text
    );
  };

  const isAddButton = (el) => {
    const text = getAttrs(el);
    const lower = text.toLowerCase();
    const visibleText = (el.innerText || el.textContent || "").trim();

    if (isBadButton(el)) return false;

    if (lower.includes("merchantofferlistaddbutton")) return true;
    if (/add to card|add offer|add to list|activate offer/i.test(text)) return true;

    // Newer Amex UI may show only a "+" button.
    if (
      INCLUDE_PLUS_ONLY_BUTTONS &&
      (visibleText === "+" || visibleText === "＋") &&
      looksLikeOfferArea(el)
    ) {
      return true;
    }

    return false;
  };

  const findButtons = () => {
    return Array.from(document.querySelectorAll("button, [role='button']"))
      .filter((el) => !el.disabled)
      .filter((el) => el.getAttribute("aria-disabled") !== "true")
      .filter(isVisible)
      .filter(isAddButton);
  };

  let clicked = 0;
  let emptyRounds = 0;

  console.log("Scanning Amex Offers page...");

  while (clicked < MAX_CLICKS && emptyRounds < MAX_ROUNDS_WITH_NO_BUTTONS) {
    const buttons = findButtons();

    if (!buttons.length) {
      emptyRounds++;
      console.log(`No candidate buttons found. Scrolling ${emptyRounds}/${MAX_ROUNDS_WITH_NO_BUTTONS}...`);
      window.scrollBy(0, Math.floor(window.innerHeight * 0.85));
      await sleep(DELAY_MS);
      continue;
    }

    emptyRounds = 0;

    const button = buttons[0];
    const label = getAttrs(button) || getNearbyText(button) || "Unknown offer button";

    button.scrollIntoView({ block: "center", behavior: "smooth" });
    await sleep(400);

    if (!ACTUALLY_CLICK) {
      button.style.outline = "4px solid red";
      button.style.borderRadius = "8px";
      console.log(`[DRY RUN] Found candidate:`, label, button);
      clicked++;
      window.scrollBy(0, Math.floor(window.innerHeight * 0.35));
      await sleep(500);
      continue;
    }

    console.log(`[${clicked + 1}] Clicking:`, label);
    button.click();
    clicked++;

    await sleep(DELAY_MS);
  }

  console.log(
    ACTUALLY_CLICK
      ? `Done. Clicked ${clicked} candidate button(s).`
      : `Dry run done. Highlighted/logged ${clicked} candidate button(s). If they looked correct, set ACTUALLY_CLICK = true and run again.`
  );
})();
