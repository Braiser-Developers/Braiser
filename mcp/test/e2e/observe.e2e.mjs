// End-to-end check of observe/act in a real Chromium with the built extension (D-0015).
// Not part of `npm test`: run `npm run test:e2e` after `npx playwright-core install chromium`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { BraiserDaemon } from '../../dist/daemon-server.js';
import { ExtensionBridge } from '../../dist/websocket.js';

const localToken = 'L'.repeat(43), remoteToken = 'R'.repeat(43);
const longText = 'This paragraph is deliberately long so that the old 120 character limit would cut it. '.repeat(4) + 'It ends with ANSWER-42 and a';

const pages = {
  '/form.html': `<!doctype html><html><head><title>Form test</title></head><body>
    <h1>Create API token</h1>
    <p>${longText} <a href="/docs">documentation link</a> right here.</p>
    <form>
      <label for="name">Token name</label><input id="name" value="initial">
      <label><input id="agree" type="checkbox"> Read access</label>
      <label for="ttl">Expiration</label>
      <select id="ttl"><option value="7">7 days</option><option value="30">30 days</option></select>
      <textarea aria-label="Note">original note</textarea>
      <input type="file" id="upload" style="display:none">
      <button type="button" id="open">Open dialog</button>
    </form>
    <div id="dialog" role="dialog" aria-label="Confirm" hidden><button>Confirm</button><button>Cancel</button></div>
    <my-card></my-card>
    <iframe src="/frame.html" title="Embedded" width="300" height="120"></iframe>
    <a href="/next.html">Go next</a>
    <script>
      document.getElementById('name').value = 'changed by script';
      document.getElementById('agree').checked = true;
      document.getElementById('ttl').value = '30';
      document.querySelector('textarea').value = 'edited note';
      document.getElementById('open').onclick = () => { document.getElementById('dialog').hidden = false; };
      customElements.define('my-card', class extends HTMLElement {
        constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<p>Shadow text SHADOW-42</p><button>Shadow button</button>'; }
      });
    </script>
  </body></html>`,
  '/frame.html': `<!doctype html><html><body><p>Frame text FRAME-42</p>
    <button onclick="this.textContent='Frame clicked'">Frame button</button></body></html>`,
  '/next.html': '<!doctype html><html><head><title>Next page</title></head><body><h1>Next</h1></body></html>',
  '/docs': '<!doctype html><html><body>docs</body></html>',
  '/cards.html': `<!doctype html><html><head><title>Cards</title></head><body>
    <div id="card" style="cursor:pointer;width:200px;height:80px" onclick="window.open('/next.html', '_blank')">Product card CARD-42</div>
    <div id="twice" style="cursor:pointer;width:200px;height:40px" onclick="window.open('/next.html?first'); window.open('/next.html?second')">Two popups TWICE-42</div>
    <div id="later" style="cursor:pointer;width:200px;height:40px" onclick="setTimeout(() => window.open('next.html?later'), 100)">Delayed popup LATER-42</div>
    <a href="/docs" target="_blank">Open docs in a new tab</a>
  </body></html>`,
  '/icons.html': `<!doctype html><html><head><title>Icons</title></head><body>
    <button id="udassspx0469wulwmq" class="_addCart_9y3st_23" style="width:20px;height:20px"></button>
    <div id="add-to-cart" class="newcomer-add-cart" style="cursor:pointer"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="20" height="20"></div>
    <button style="width:20px;height:20px"><i class="iconfont icon-close"></i></button>
    <button class="btn-primary">Buy now</button>
  </body></html>`,
  '/pieces.html': `<!doctype html><html><head><meta charset="utf-8"><title>Pieces</title></head><body>
    <div style="display:flex"><span>¥</span><span style="font-size:24px">13</span><span>.</span><span>55</span></div>
    <div style="display:flex;gap:12px"><span>史铁生 著</span><span>|人民文学出版社</span><span>|2011-04</span></div>
    <div style="display:flex;flex-direction:column"><span>First line</span><span>Second line</span></div>
  </body></html>`,
  // D-0030: like JD's item pages, which set the real title, or move to another page, right after loading.
  '/late-title.html': `<!doctype html><html><head><title>Generic shop title</title></head><body>
    <script>addEventListener('load', () => setTimeout(() => { document.title = 'Real product title'; }, 30));</script></body></html>`,
  '/late-redirect.html': `<!doctype html><html><head><title>Redirecting</title></head><body>
    <script>addEventListener('load', () => setTimeout(() => location.replace('/next.html'), 100));</script></body></html>`,
  '/slow.html': '<!doctype html><html><head><title>Slow page</title></head><body><p>Loaded late SLOW-42</p></body></html>',
  '/login.html': `<!doctype html><html><head><title>Login</title></head><body>
    <label for="user">Account</label><input id="user" value="alice">
    <label for="pw">Password</label><input id="pw" type="password">
    <label for="shown">Shown password</label><input id="shown" type="text" autocomplete="current-password">
    <label for="preset">Preset</label><input id="preset" type="password" value="PRESET-SECRET-42">
    <p>LOGIN-42</p>
  </body></html>`
};
// D-0022: answered after a delay, so a caller that does not wait still sees the previous page.
const slowPaths = new Set(['/slow.html']);

async function setup(t) {
  const server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://x').pathname;
    const body = pages[pathname];
    const respond = () => {
      response.writeHead(body ? 200 : 404, { 'content-type': 'text/html' });
      response.end(body ?? '');
    };
    if (slowPaths.has(pathname)) setTimeout(respond, 1500);
    else respond();
  });
  server.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;

  const daemon = new BraiserDaemon({ extensionPort: 0, clientPort: 0, localToken, remoteToken });
  await daemon.ready;
  t.after(() => daemon.close());

  // The extension hard-codes the bridge port; test against a copy pointed at this daemon.
  const dir = await mkdtemp(path.join(tmpdir(), 'braiser-e2e-'));
  const extension = path.join(dir, 'extension');
  await cp(path.resolve('extension'), extension, { recursive: true, filter: source => !source.includes(`${path.sep}src`) && !source.includes(`${path.sep}test`) });
  for (const file of ['dist/debug.js', 'dist/background.js', 'manifest.json']) {
    const target = path.join(extension, file);
    await writeFile(target, (await readFile(target, 'utf8')).replaceAll('127.0.0.1:17832', `127.0.0.1:${daemon.ports.extension}`));
  }

  const context = await chromium.launchPersistentContext(path.join(dir, 'profile'), {
    channel: 'chromium', headless: true,
    // D-0024: Playwright turns the popup blocker off by default; keep it on, as in the author's Chrome.
    ignoreDefaultArgs: ['--disable-popup-blocking'],
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  // Chrome keeps writing to its profile until it exits, so remove the directory afterwards.
  t.after(async () => { await context.close(); await rm(dir, { recursive: true, force: true }); });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const bridgePage = await context.newPage();
  await bridgePage.goto(`chrome-extension://${new URL(worker.url()).host}/debug.html`);

  const bridge = new ExtensionBridge(`ws://127.0.0.1:${daemon.ports.client}`, localToken, 60000);
  t.after(() => bridge.close());
  // D-0023: the extension reports its build a moment after it connects; wait for both.
  for (let i = 0; i < 50; i++) {
    const status = await bridge.status();
    if (status.extensionConnected && status.versions?.extension) break;
    await new Promise(r => setTimeout(r, 100));
  }
  return { bridge, origin, worker };
}

async function openAndObserve(bridge, url, expected) {
  await bridge.request('browser.create_tab', { url, active: true });
  let last;
  for (let i = 0; i < 50; i++) {
    try {
      const snapshot = await bridge.request('browser.observe');
      if (snapshot.text.includes(expected)) return snapshot;
      last = snapshot.text;
    } catch (error) {
      last = String(error);
    }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`page never showed ${expected}; last result:\n${last}`);
}

const idOf = (text, pattern) => {
  const match = text.match(pattern);
  assert.ok(match, `no element matching ${pattern} in:\n${text}`);
  return match[1];
};

test('observe shows current form state, shadow DOM, iframes and full text; act reports coarse changes', async t => {
  const { bridge, origin } = await setup(t);
  // D-0021: the loaded extension reports the build that is on disk, so there is nothing to warn about.
  const { versions } = await bridge.status();
  assert.deepEqual(versions.extension, versions.latest.extension);

  let snapshot = await openAndObserve(bridge, `${origin}/form.html`, 'FRAME-42');
  let text = snapshot.text;
  t.diagnostic(`\n${text}`);

  assert.match(text, /textbox "Token name" \[E\d+\]: changed by script/);
  assert.match(text, /checkbox "Read access" \[checked\] \[E\d+\]/);
  assert.match(text, /option "30 days" \[selected\]/);
  assert.match(text, /textbox "Note" \[E\d+\]: edited note/);
  assert.ok(text.includes('ANSWER-42'), 'long paragraph is not truncated');
  assert.match(text, /\[documentation link\]\(E\d+ \/docs\)/);
  assert.ok(text.includes('SHADOW-42'));
  assert.match(text, /button "Shadow button" \[E\d+\]/);
  assert.match(text, /iframe "Embedded":\n(?:\s+- generic:\n)?\s+- paragraph: Frame text FRAME-42/);
  assert.match(text, /button "Frame button" \[F\d+E\d+\]/);
  assert.match(text, /hidden file inputs:\n\s+- file input \[E\d+\]/);
  assert.equal(snapshot.meta.frameCount, 2);

  const act = (elementId, action, extra = {}) => bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId, action, ...extra });

  const opened = await act(idOf(text, /button "Open dialog" \[(E\d+)\]/), 'click');
  assert.equal(opened.ok, true);
  assert.equal(opened.snapshotValid, true);
  assert.equal(opened.changes.navigated, undefined);
  assert.deepEqual(opened.changes.added.sort(), ['button "Cancel"', 'button "Confirm"']);
  t.diagnostic(`click result: ${JSON.stringify(opened)}`);

  const typed = await act(idOf(text, /textbox "Token name" \[(E\d+)\]/), 'input-text', { text: 'my token' });
  assert.equal(typed.ok, true);
  assert.deepEqual(typed.changes, {}, 'typing changes no actionable element');
  const selected = await act(idOf(text, /combobox "Expiration" \[(E\d+)\]/), 'select-option', { value: '7 days' });
  assert.equal(selected.ok, true);
  const frameClick = await act(idOf(text, /button "Frame button" \[(F\d+E\d+)\]/), 'click');
  assert.equal(frameClick.ok, true);
  assert.deepEqual(frameClick.changes.added, ['button "Frame clicked"']);

  snapshot = await bridge.request('browser.observe');
  text = snapshot.text;
  assert.match(text, /textbox "Token name"(?: \[active\])? \[E\d+\]: my token/);
  assert.match(text, /option "7 days" \[selected\]/);
  assert.match(text, /dialog "Confirm":/);

  const upload = await bridge.request('browser.upload', {
    snapshotId: snapshot.snapshotId, elementId: idOf(text, /file input \[(E\d+)\]/), files: [path.resolve('package.json')]
  });
  assert.equal(upload.ok, true, JSON.stringify(upload));

  const next = await bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId: idOf(text, /link "Go next" \[(E\d+)\]/), action: 'click' });
  t.diagnostic(`navigation result: ${JSON.stringify(next)}`);
  assert.equal(next.ok, true);
  assert.equal(next.changes.navigated, true);
  assert.equal(next.changes.url, `${origin}/next.html`);
  assert.equal(next.changes.title, 'Next page');
  assert.equal(next.snapshotValid, false);
  assert.equal(next.changes.removed, undefined, 'a new document is reported as navigation, not as removed elements');
  const stale = await bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId: 'E1', action: 'click' });
  assert.equal(stale.ok, false);
});

test('creating the Braised group keeps a background tab in the background (D-0019)', async t => {
  const { bridge, origin } = await setup(t);
  const created = await bridge.request('browser.create_tab', { url: `${origin}/next.html`, active: false });
  assert.equal(created.active, false);
  const list = await bridge.request('browser.list_tabs');
  assert.equal(list.tabs.length, 1);
  assert.equal(list.focusedTabId, created.tabId);

  // D-0020: without the parameter, tabs also stay in the background; only the agent focus moves.
  const second = await bridge.request('browser.create_tab', { url: `${origin}/docs` });
  assert.equal(second.active, false);
  const switched = await bridge.request('browser.switch_tab', { tabId: created.tabId });
  assert.equal(switched.active, false);
  assert.equal((await bridge.request('browser.list_tabs')).focusedTabId, created.tabId);
});

test('open_tab and create_tab return after the new page has loaded, so the next read sees it (D-0022)', async t => {
  const { bridge, origin } = await setup(t);
  const first = await bridge.request('browser.create_tab', { url: `${origin}/next.html` });
  assert.equal(first.loading, false);
  assert.equal(first.title, 'Next page');

  const opened = await bridge.request('browser.open_tab', { url: `${origin}/slow.html` });
  assert.equal(opened.url, `${origin}/slow.html`);
  assert.equal(opened.loading, false);
  assert.equal(opened.title, 'Slow page');
  const page = await bridge.request('page.extract_readable_text');
  assert.equal(page.url, `${origin}/slow.html`);
  assert.ok(page.text.includes('SLOW-42'), `read the previous page instead:\n${page.text}`);

  const created = await bridge.request('browser.create_tab', { url: `${origin}/slow.html?again` });
  assert.equal(created.loading, false);
  const snapshot = await bridge.request('browser.observe');
  assert.ok(snapshot.text.includes('SLOW-42'), snapshot.text);
});

test('what a click opens goes to a background tab, one popup per click, and nothing comes to the front (D-0026)', async t => {
  const { bridge, origin, worker } = await setup(t);
  await bridge.request('browser.create_tab', { url: `${origin}/cards.html`, active: false });
  const snapshot = await bridge.request('browser.observe');
  const text = snapshot.text;
  assert.ok(text.includes('CARD-42'), text);
  // Chrome activating a tab it opened is what pulls the author to the browser's window.
  await worker.evaluate(() => {
    globalThis.e2eActivated = [];
    chrome.tabs.onActivated.addListener(info => globalThis.e2eActivated.push(info.tabId));
  });
  const click = async pattern => {
    const result = await bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId: idOf(text, pattern), action: 'click' });
    t.diagnostic(`${pattern}: ${JSON.stringify(result)}`);
    assert.equal(result.ok, true);
    return (result.changes.newTabs ?? []).map(tab => tab.url);
  };

  assert.deepEqual(await click(/\[(E\d+)\]: Product card CARD-42/), [`${origin}/next.html`], 'window.open from the click handler');
  assert.deepEqual(await click(/\[(E\d+)\]: Two popups TWICE-42/), [`${origin}/next.html?first`], 'the second popup is blocked, as for a real click');
  assert.deepEqual(await click(/\[(E\d+)\]: Delayed popup LATER-42/), [`${origin}/next.html?later`], 'window.open shortly after the click');
  assert.deepEqual(await click(/(?:link "Open docs in a new tab" \[|\[Open docs in a new tab\]\()(E\d+)/), [`${origin}/docs`], 'a target=_blank link');

  const tabs = (await bridge.request('browser.list_tabs')).tabs;
  assert.equal(tabs.length, 5, 'the new tabs are in the Braised group');
  assert.deepEqual(tabs.filter(tab => tab.active), [], 'no Braised tab is in front');
  assert.deepEqual(await worker.evaluate(() => globalThis.e2eActivated), [], 'no tab was ever brought to the front');
});

test('open_tab without any Braised tab creates one instead of failing (D-0025)', async t => {
  const { bridge, origin } = await setup(t);
  const opened = await bridge.request('browser.open_tab', { url: `${origin}/next.html` });
  assert.equal(opened.title, 'Next page');
  assert.equal(opened.active, false, 'stays in the background like create_tab');
  const list = await bridge.request('browser.list_tabs');
  assert.equal(list.tabs.length, 1);
  assert.equal(list.focusedTabId, opened.tabId);
});

test('unnamed buttons get a hint from their own and inner id and class names (D-0027)', async t => {
  const { bridge, origin } = await setup(t);
  const { text } = await openAndObserve(bridge, `${origin}/icons.html`, 'Buy now');
  t.diagnostic(`\n${text}`);
  assert.match(text, /button \[E\d+\] hint="addCart"/);
  assert.match(text, /generic \[E\d+\] hint="add-to-cart newcomer-add-cart"/);
  assert.match(text, /button \[E\d+\] hint="iconfont icon-close"/);
  assert.match(text, /button "Buy now" \[E\d+\]$/m, 'named elements get no hint');
});

test('text pieces on one line of the page are written as one line, by their real layout (D-0028)', async t => {
  const { bridge, origin } = await setup(t);
  const { text } = await openAndObserve(bridge, `${origin}/pieces.html`, 'First line');
  t.diagnostic(`\n${text}`);
  assert.match(text, /- generic: ¥13\.55$/m, 'touching boxes are joined directly');
  assert.match(text, /- generic: 史铁生 著 \|人民文学出版社 \|2011-04$/m, 'boxes with a gap are joined with a space');
  assert.match(text, /- generic:\n\s+- generic: First line\n\s+- generic: Second line/, 'a column stays separate');
});

test('open_tab and create_tab return the title and URL a page settles on right after loading (D-0030)', async t => {
  const { bridge, origin } = await setup(t);
  const created = await bridge.request('browser.create_tab', { url: `${origin}/late-title.html` });
  assert.equal(created.title, 'Real product title');
  const opened = await bridge.request('browser.open_tab', { url: `${origin}/late-redirect.html` });
  assert.equal(opened.url, `${origin}/next.html`);
  assert.equal(opened.title, 'Next page');
  assert.equal(opened.loading, false);
});

test('what is in a password box never shows up in observe, act results or Markdown (D-0032)', async t => {
  const { bridge, origin } = await setup(t);
  let snapshot = await openAndObserve(bridge, `${origin}/login.html`, 'LOGIN-42');
  const secrets = ['TYPED-SECRET-42', 'SHOWN-SECRET-42', 'PRESET-SECRET-42'];
  const act = (elementId, text) => bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId, action: 'input-text', text });

  const typed = await act(idOf(snapshot.text, /textbox "Password" \[(E\d+)\]/), secrets[0]);
  assert.equal(typed.ok, true);
  const shown = await act(idOf(snapshot.text, /textbox "Shown password" \[(E\d+)\]/), secrets[1]);
  assert.equal(shown.ok, true);
  for (const result of [typed, shown]) assert.ok(!secrets.some(secret => JSON.stringify(result).includes(secret)));

  snapshot = await bridge.request('browser.observe');
  t.diagnostic(`\n${snapshot.text}`);
  for (const secret of secrets) assert.ok(!snapshot.text.includes(secret), `${secret} leaked into observe`);
  assert.match(snapshot.text, /textbox "Password" \[E\d+\]: \[MASKED\]/);
  assert.match(snapshot.text, /textbox "Shown password"[^\n]*\[E\d+\]: \[MASKED\]/);
  assert.match(snapshot.text, /textbox "Account" \[E\d+\]: alice/);

  const page = await bridge.request('page.extract_readable_text');
  for (const secret of secrets) assert.ok(!JSON.stringify(page).includes(secret), `${secret} leaked into Markdown input`);
});
