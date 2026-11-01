# CreditCardOffers

Chase and American Express offer helpers.

## Chase Offers

The Chase helper opens a preview panel. It does not activate anything until you press an Add button. It operates only on the account selected when you open the helper and stops if that account changes.

### Bookmarklet

1. Download or clone this repository and open `Install_Chase_Offers.html` in Chrome.
2. Drag the **Chase Offers** button onto Chrome's bookmarks bar.
3. In Chase, select the desired account and open **Chase Offers → All offers**. Refresh once if an older console script may still be running.
4. Click the saved bookmark. Check the preview, then use **Add 1 test offer** or **Add available offers**. Keep the Chase tab visible while it runs.

To use another account, select it in Chase and click the bookmark again. **Stop** prevents further clicks; an in-flight activation may still finish. If an offer's result cannot be confirmed, the helper stops for you to check it before refreshing the preview.

The bookmarklet contains the complete script and does not fetch remote code. Reinstall the bookmark after updating the helper. `Chase_Offers.bookmarklet.txt` contains the URL for manual bookmark creation.

### Console

On the Chase Offers grid, open Chrome DevTools with **⌘ Option J** on Mac or **Ctrl Shift J** on Windows/Linux. Paste the contents of `Chase_Offers.js` and press Return. The same preview panel opens.

Optional console controls:

```js
chaseOffersHelper.preview(); // Read-only scan
chaseOffersHelper.start(1);  // Activate at most one available offer
chaseOffersHelper.start();   // Activate up to 200 available offers
chaseOffersHelper.stop();    // Stop further actions
chaseOffersHelper.report;    // Inspect the last preview or run
```

The helper targets the current Chase grid's offer IDs and plus controls, recognizes saved markers, and confirms each activation after returning from the detail page. It refuses incomplete grids or unfamiliar markup. If necessary, scroll through All offers and refresh the preview.

### Development and verification

No dependencies are required. With Node.js 22 or later:

```sh
node --test Chase_Offers.test.cjs
node build-bookmarklet.cjs
```

The tests simulate DOM replacement, reordered cards, shadow-DOM Back navigation, account changes, cancellation, duplicate runs, and unconfirmed activations. They do not contact Chase. One live activation was verified on November 1, 2026; the full batch flow is covered by simulations. Chase can change its interface, so use the one-offer test after a site update.

## American Express

`AMEX_Offers.js` is the existing console helper. Its behavior was not reviewed as part of the Chase update.
