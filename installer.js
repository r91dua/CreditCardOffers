(() => {
  "use strict";

  const HELPERS = [
    { bank: "chase", label: "Chase Offers", file: "./Chase_Offers.js", controller: "chaseOffersHelper" },
    { bank: "amex", label: "Amex Offers", file: "./AMEX_Offers.js", controller: "amexOffersHelper" },
    { bank: "citi", label: "Citi Merchant Offers", file: "./Citi_Offers.js", controller: "citiOffersHelper" }
  ];
  const byId = (id) => document.getElementById(id);
  const dialog = byId("copy-dialog");
  const copyText = byId("copy-text");
  const selectText = () => { copyText.focus(); copyText.select(); copyText.setSelectionRange(0, copyText.value.length); };
  byId("select-copy-text").addEventListener("click", selectText);

  function manualCopy(value, title) {
    byId("copy-dialog-title").textContent = title;
    copyText.value = value;
    if (!dialog.open) dialog.showModal();
    selectText();
  }

  async function copy(value, title, status) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      status.textContent = `${title} copied.`;
    } catch {
      manualCopy(value, title);
      status.textContent = "Select and copy the text in the dialog.";
    }
  }

  async function loadHelper(helper) {
    const bookmark = byId(`${helper.bank}-bookmark`);
    const bookmarkButton = byId(`${helper.bank}-copy-bookmark`);
    const sourceButton = byId(`${helper.bank}-copy-source`);
    const status = byId(`${helper.bank}-status`);
    const versionLabel = byId(`${helper.bank}-version`);
    const guide = () => {
      status.textContent = bookmark.getAttribute("aria-disabled") === "true"
        ? "The helper is not loaded yet. Try reloading this setup page."
        : "Drag this button to your bookmarks bar, or use Copy bookmark URL.";
    };
    // A bookmarklet belongs on the bank page. Clicking its installer link gives setup guidance.
    bookmark.addEventListener("click", (event) => { event.preventDefault(); guide(); });
    bookmark.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); guide(); }
    });
    bookmark.addEventListener("auxclick", (event) => event.preventDefault());

    if (location.protocol === "file:") {
      status.textContent = "Open the hosted setup page using the link above.";
      status.classList.add("error");
      versionLabel.textContent = "Source loading unavailable";
      return;
    }

    try {
      const sourceURL = new URL(helper.file, location.href);
      if (sourceURL.origin !== location.origin) throw new Error("Unexpected source location");
      const response = await fetch(sourceURL, { credentials: "omit", cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
      const source = (await response.text()).replace(/^\uFEFF/, "");
      const version = source.match(/\bconst\s+VERSION\s*=\s*["']([^"']+)["']/)?.[1];
      if (source.length > 300000 || !version || !source.includes(`window.${helper.controller}`) || /<!doctype|<html\b/i.test(source.slice(0, 300))) {
        throw new Error("Source file could not be verified");
      }
      // Code is embedded at setup time: the saved bookmark never loads scripts from this site.
      // void prevents the javascript: URL from replacing the bank document with a return value.
      const url = `javascript:${encodeURIComponent(`void(()=>{\n${source}\n})()` )}`;
      bookmark.href = url;
      bookmark.draggable = true;
      bookmark.removeAttribute("aria-disabled");
      bookmarkButton.disabled = sourceButton.disabled = false;
      bookmarkButton.addEventListener("click", () => { void copy(url, `${helper.label} bookmark URL`, status); });
      sourceButton.addEventListener("click", () => { void copy(source, `${helper.label} console script`, status); });
      versionLabel.textContent = `Version ${version}`;
      status.textContent = "Ready to save. Nothing is added until you choose Add in the bank’s preview panel.";
    } catch (error) {
      bookmark.removeAttribute("href");
      bookmark.draggable = false;
      bookmark.setAttribute("aria-disabled", "true");
      bookmarkButton.disabled = sourceButton.disabled = true;
      status.classList.add("error");
      status.textContent = `Helper could not load. Reload this page, or check the source link. ${error.message}.`;
      versionLabel.textContent = "Source unavailable";
    }
  }

  if (location.protocol === "file:") byId("local-notice").hidden = false;
  for (const helper of HELPERS) void loadHelper(helper);
})();
