# CreditCardOffers

Preview and add merchant offers in Chase, American Express, or Citi. Each helper opens a small panel with **Refresh preview**, **Add 1 test offer**, **Add available offers** (**Add loaded offers** in Citi), and **Stop**. Opening a helper does not add anything. Check the card and scope in the preview before starting.

## Install once from GitHub Pages

**[Open the setup page](https://r91dua.github.io/CreditCardOffers/)**

1. Open the setup page in desktop Chrome.
2. Show the bookmarks bar with **⌘ Shift B** on Mac or **Ctrl Shift B** on Windows/Linux.
3. Drag **Chase Offers helper**, **Amex Offers helper**, or **Citi Offers helper** onto the bar for each bank you use. Each bank has a separate bookmark.

If dragging is inconvenient, choose **Copy bookmark URL**, create a new bookmark, and paste it into the bookmark's URL field. Keep the `javascript:` prefix.

You save each bookmark once. After refreshing or revisiting your bank, click the saved bookmark to reopen the panel. After a helper update, return to the setup page and replace that bookmark to get the displayed version.

## Use a helper

1. Sign in to your bank normally and select the intended card.
2. For Chase, open **Chase Offers**; on its redesigned Home page, the helper opens **All deals** before previewing. You can also open **All** yourself first. For Amex, open the available **Amex Offers** page in **list view**. For Citi, open [Merchant Offers](https://online.citi.com/US/nga/products-offers/merchantoffers) and select **All**.
3. Click the bank's saved bookmark and check the preview.
4. Start with **Add 1 test offer**. After a verified success, the Add buttons become available again automatically. Continue with **Add available offers**, or **Add loaded offers** in Citi.
5. Keep the bank tab visible while the run completes. **Stop** prevents further clicks; an activation already in flight may still finish.

Each run is bound to the account/card selected when the helper opens. None of the helpers switches accounts. To use another card, select it in the bank and click its bookmark again. Chase keeps the initial **All deals** filters and sort unchanged. Citi also keeps the **All** tab and the initial merchant search and category filters unchanged throughout a run.

Chase's redesigned Home page shows a featured carousel and a partial virtual list. The helper uses the complete **All deals** grid instead, so carousel copies are not added twice. Opening All deals is read-only; enrollment still requires an Add action in the preview. A missing or incomplete grid stops the helper.

Citi loads offers as you scroll. Its preview counts **unique loaded offers**, merging copies of the same offer shown under different categories. Use **Load more offers** to load additional rows without enrolling in anything. The loader runs for at most 45 seconds or 50 scroll checks; it shows category progress and can be run again if more remain. Completion requires the displayed category totals to be loaded and the end of the offer list to stay stable. **Add loaded offers** handles the currently loaded offers, up to 300 per run; it does not claim that a partial list contains every available offer.

Close any existing Citi dialog before opening the helper. During enrollment, the helper closes only a verified success dialog matching the pending offer, reward, and selected card, after the same offer's saved marker appears in the grid. Other dialogs require manual review.

If no eligible offers are found, the preview shows zero and the Add buttons remain disabled. Use **Refresh preview** when new offers are available. If a result is uncertain, the helper stops and requires a fresh preview before the buttons can be used again; check the last offer first. Disappearance of a button alone is not treated as a confirmed addition.

Refresh the bank page before first use if an older console script may still be running. These helpers deliberately stop when the bank changes its markup or the page becomes ambiguous. They operate on recognized merchant offers, not general product promotions or account enrollments.

## Console alternative

The setup page also provides **Copy console script**. On the appropriate bank's Offers page, open Chrome DevTools → Console with **⌘ Option J** on Mac or **Ctrl Shift J** on Windows/Linux, paste the script, and press Return. It opens the same preview panel.

Optional controls:

```js
chaseOffersHelper.preview(); // Read-only scan
chaseOffersHelper.start(1);  // Add at most one offer
chaseOffersHelper.start();   // Add available offers, up to the run limit
chaseOffersHelper.stop();
chaseOffersHelper.report;    // Last preview or run

amexOffersHelper.preview();
amexOffersHelper.start(1);
amexOffersHelper.start();
amexOffersHelper.stop();
amexOffersHelper.report;

citiOffersHelper.preview();
citiOffersHelper.loadMore(); // Read-only loading of more merchant offers
citiOffersHelper.start(1);
citiOffersHelper.start();
citiOffersHelper.stop();
citiOffersHelper.report;
```

## How setup and updates work

The GitHub Pages installer reads `Chase_Offers.js`, `AMEX_Offers.js`, and `Citi_Offers.js` from this repository's published site and embeds the complete code into each bookmark. The saved bookmark does not fetch remote code while it runs on a bank page. The installer has no analytics or external assets, does not ask for credentials, and does not receive account data from the helpers.

Bookmarklets run only when clicked. Browser or bank content-security rules may block them; the console option is available when permitted. This project is an independent personal tool.

## Verification

Chase: the redesigned Home → All deals preview and one enrollment with its same-offer saved marker were verified live on December 3, 2026. Automated tests cover batch behavior, the detail → Home → All return path, replaced/reordered tiles, account and filter changes, cancellation, duplicate runs, and unconfirmed results. Replace your saved Chase bookmark from the setup page to use version `2026-12-03.1`.

Amex: the current `/offers?account_key=…` page, available-offer preview, and one live addition with the same-offer saved state were verified on November 21, 2026. The legacy `/offers/eligible` route is also supported. Runs remain bound to the initial route, selected card, and both recognized account parameters. Automated tests cover both layouts, account changes, cancellation, and unconfirmed results. After updating, replace your saved Amex bookmark from the setup page to use version `2026-11-21.1`.

Citi: one enrollment through the native grid control and its saved state were confirmed live on November 1, 2026. The helper's read-only preview and loading through the displayed category totals were also verified live. It uses the observed merchant-specific saved marker and matching success dialog; automatic batch behavior is checked with simulations. Start with the one-offer test before adding a batch.

## Development and hosting

No dependencies or build step are required. With Node.js 22 or later:

```sh
node --test Chase_Offers.test.cjs AMEX_Offers.test.cjs Citi_Offers.test.cjs
```

To preview the installer locally, serve the repository over HTTP rather than opening `index.html` as a file:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/`. The page fetches the helper files at setup time, so it needs an HTTP server.

GitHub Pages publishes **`main` → `/(root)`**. `index.html`, `installer.css`, `installer.js`, and `favicon.svg` make up the installer; `.nojekyll` keeps it a plain static site. Changes pushed to `main` are published by GitHub Pages. The previous separate Chase installer and generated bookmark files have been replaced by the shared setup page.
