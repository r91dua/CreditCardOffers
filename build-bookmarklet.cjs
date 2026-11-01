// Regenerate the self-contained bookmarklet and its local installation page.
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'Chase_Offers.js'), 'utf8');
const bookmarklet = 'javascript:' + encodeURIComponent(source);
const escapeHTML = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const sourceJSON = JSON.stringify(source).replace(/</g, '\\u003c');
fs.writeFileSync(path.join(__dirname, 'Chase_Offers.bookmarklet.txt'), bookmarklet + '\n');
fs.writeFileSync(path.join(__dirname, 'Install_Chase_Offers.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Install Chase Offers helper</title><style>
body{margin:0;background:#edf2f7;color:#172b41;font:17px/1.6 system-ui,sans-serif}main{max-width:740px;margin:64px auto;padding:40px;background:white;border:1px solid #d7e1ea;border-radius:20px;box-shadow:0 12px 40px #1a345310}h1{font-size:34px;line-height:1.2;margin:0 0 18px}h2{font-size:21px;margin-top:30px}p{margin:14px 0}.tag{font-size:13px;color:#52677f;text-transform:uppercase;letter-spacing:.12em}.bookmark,button{display:inline-block;padding:12px 20px;border-radius:9px;background:#005eb8;color:white;border:0;text-decoration:none;font:600 16px/1.4 system-ui;cursor:pointer}.bookmark{margin:10px 0}button.secondary{background:#eaf1f8;color:#163a60}code{background:#f0f4f8;padding:3px 6px;border-radius:5px}li{margin:10px 0}aside{padding:14px 18px;background:#f5f8fc;border-left:4px solid #005eb8;font-size:15px}textarea{width:100%;height:120px;box-sizing:border-box;font:12px/1.5 monospace;padding:12px}small,#copy-status{font-size:14px;color:#52677f}@media(max-width:800px){main{margin:20px;padding:26px}}
</style></head><body><main>
<div class="tag">One-time setup · Chrome</div>
<h1>Chase Offers, with a preview.</h1>
<p>Save this helper as a bookmark. On Chase, it opens a small panel showing the offers available for your selected account.</p>
<h2>1. Save the bookmark</h2>
<p>Show Chrome's bookmarks bar with <code>⌘ Shift B</code>, then drag this button onto the bar:</p>
<a class="bookmark" draggable="true" href="${escapeHTML(bookmarklet)}">Chase Offers</a>
<small>Drag the button; it runs only on the secure Chase Offers page.</small>
<h2>2. Open your chosen account in Chase</h2>
<p>Go to Chase Offers → <strong>All offers</strong>. Choose the card or account you want, then click the saved <strong>Chase Offers</strong> bookmark.</p>
<h2>3. Preview, then add</h2>
<p>The panel shows saved and available offers. Start with <strong>Add 1 test offer</strong>, then choose <strong>Add available offers</strong>. The buttons refresh automatically after a successful run. Use <strong>Stop</strong> to end a run.</p>
<aside><strong>Selected account only.</strong> The helper never switches accounts. Select another account and click the bookmark again to run there. Keep Chase visible while it runs. If a result is uncertain, it stops for you to check.</aside>
<p><small>Refresh Chase once before first use to stop any older console script. This bookmark contains the complete helper; it does not download code or send account data to GitHub. Install a fresh bookmark when the helper is updated.</small></p>
<details><summary>Use the console or create the bookmark manually</summary>
<p>On the Chase Offers page, open the console with <code>⌘ Option J</code>, paste the script, then press Return. It opens the same preview panel.</p>
<button id="copy-script" class="secondary">Copy console script</button>
<button id="copy-bookmark" class="secondary">Copy bookmark URL</button>
<p id="copy-status" role="status"></p>
<p>To create the bookmark manually, add a bookmark called <strong>Chase Offers</strong> and paste the bookmark URL into its URL field.</p>
<textarea id="source" readonly aria-label="Console script"></textarea>
</details></main><script>
const source = ${sourceJSON};
const bookmarklet = 'javascript:' + encodeURIComponent(source);
document.getElementById('source').value = source;
async function copy(value, message) {
  try { await navigator.clipboard.writeText(value); }
  catch { const t=document.getElementById('source'); t.value=value; t.select(); if(!document.execCommand('copy')) { document.getElementById('copy-status').textContent='Select the text and copy it manually.'; return; } }
  document.getElementById('copy-status').textContent = message;
}
document.getElementById('copy-script').onclick=()=>copy(source,'Console script copied. Paste it into the Chase console.');
document.getElementById('copy-bookmark').onclick=()=>copy(bookmarklet,'Bookmark URL copied. Paste it into the bookmark URL field.');
</script></body></html>`);
console.log(`Built bookmarklet (${bookmarklet.length} characters) and installation page.`);
