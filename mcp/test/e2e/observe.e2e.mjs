// End-to-end check of observe/act in a real Chromium with the built extension (D-0015).
// Not part of `npm test`: run `npm run test:e2e` after `npx playwright-core install chromium`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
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
  </body></html>`,
  // D-0033: like SPAs that render only in an animation frame; a hidden tab never gets one.
  '/frames.html': `<!doctype html><html><head><title>Frames</title></head><body><p id="out">WAITING-42</p>
    <button onclick="this.textContent='Frames clicked'">Frames button</button>
    <script>requestAnimationFrame(() => {
      document.getElementById('out').textContent = 'PAINTED-42 ' + document.visibilityState + ' focus=' + document.hasFocus();
    });</script></body></html>`,
  // Starts a navigation after create_tab has returned, so reads land while it is still pending.
  '/delayed-nav.html': `<!doctype html><html><head><title>Delayed navigation</title></head><body><p>OLD-42</p>
    <script>setTimeout(() => { location.href = '/slow.html'; }, 500);</script></body></html>`,
  // events/2026-12-14-colab-menu-click: Closure menus act on mousedown/mouseup, not click alone.
  '/menu.html': `<!doctype html><html><head><title>Menu</title></head><body>
    <div id="item" role="menuitem" tabindex="0" style="cursor:pointer;padding:8px">Change runtime type</div>
    <div id="out">before</div>
    <script>document.getElementById('item').addEventListener('mousedown', () => {
      document.getElementById('out').textContent = 'MENU-42';
    });</script></body></html>`,
  '/csp.html': `<!doctype html><html><head>
    <meta http-equiv="Content-Security-Policy" content="script-src 'self'; require-trusted-types-for 'script'">
    <title>CSP page</title></head><body><p>CSP-42</p></body></html>`,
  // D-0037: check that activate_page grants activation with F13 and waits for it to expire.
  '/activation.html': `<!doctype html><html><head><title>Activation</title></head><body>
    <input id="pw" type="password" autocomplete="current-password">
    <div id="out">ACTIVATION-42</div>
    <script>
      document.getElementById('pw').focus();
      window.__keys = [];
      document.addEventListener('keydown', event => {
        window.__keys.push({ key: event.key, code: event.code, trusted: event.isTrusted });
      });
    </script></body></html>`,
  '/sandbox.html': `<!doctype html><html><head><title>Sandbox page</title></head><body>
    <p>MAIN-42</p><iframe sandbox="allow-scripts" src="/frame-sandbox.html" title="Sandboxed frame"></iframe></body></html>`,
  '/frame-sandbox.html': `<!doctype html><html><head><title>Sandboxed frame</title></head><body>
    <p>SANDBOX-IFRAME-42</p><p>Code block text CODE-42</p></body></html>`,
  // events/2026-12-20-tencent-docs-feedback: any visible canvas gets a note; hidden canvases do not count.
  '/canvas.html': `<!doctype html><html><head><title>Canvas page</title></head><body>
    <p>Some visible DOM text TEXT-42</p>
    <canvas width="300" height="150" aria-label="Document body" style="width:300px;height:150px"></canvas>
    <canvas width="16" height="16" style="width:16px;height:16px"></canvas>
    <canvas width="500" height="500" style="display:none"></canvas>
    <script>document.querySelector('canvas').getContext('2d').fillRect(0, 0, 10, 10);</script></body></html>`,
  '/keys.html': `<!doctype html><html><head><title>Keys</title></head><body>
    <div id="out">NONE-42</div>
    <script>
      window.__keys = [];
      addEventListener('keydown', event => {
        window.__keys.push({ type: 'keydown', key: event.key, code: event.code, ctrl: event.ctrlKey, trusted: event.isTrusted });
        if (event.ctrlKey && event.key === String.fromCharCode(96)) document.getElementById('out').textContent = 'SHORTCUT-42';
      });
      addEventListener('keyup', event => {
        window.__keys.push({ type: 'keyup', key: event.key, code: event.code, ctrl: event.ctrlKey, trusted: event.isTrusted });
      });
    </script></body></html>`,
  '/checkbox.html': `<!doctype html><html><head><title>Checkbox</title></head><body>
    <label><input id="cb" type="checkbox" checked> Newsletters</label>
    <div id="out">CHECKED-42</div>
    <script>
      const cb = document.getElementById('cb');
      cb.addEventListener('click', () => {
        document.getElementById('out').textContent = cb.checked ? 'CHECKED-42' : 'UNCHECKED-42';
      });
    </script></body></html>`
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
  // Another site on the same server, for navigations that change the renderer process.
  const otherOrigin = `http://localhost:${server.address().port}`;

  const daemon = new BraiserDaemon({ extensionPort: 0, clientPort: 0, localToken, remoteToken });
  await daemon.ready;
  t.after(() => daemon.close());

  // The extension hard-codes the bridge port; test against a copy pointed at this daemon.
  const dir = await mkdtemp(path.join(tmpdir(), 'braiser-e2e-'));
  const extension = path.join(dir, 'extension');
  await cp(path.resolve('extension'), extension, { recursive: true, filter: source => !source.includes(`${path.sep}src`) && !source.includes(`${path.sep}test`) });
  for (const file of ['dist/background.js', 'manifest.json']) {
    const target = path.join(extension, file);
    await writeFile(target, (await readFile(target, 'utf8')).replaceAll('127.0.0.1:17832', `127.0.0.1:${daemon.ports.extension}`));
  }

  // D-0033: started by hand and attached with noDefaults, because Playwright's own launch emulates focus
  // on every page, which keeps background tabs rendering. Here, as in the author's Chrome, a background
  // tab is hidden unless Braiser keeps it live. D-0024: the popup blocker stays on, as in the author's Chrome.
  const browserProcess = spawn(chromium.executablePath(), [
    '--headless', `--user-data-dir=${path.join(dir, 'profile')}`, '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
    `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  // Chrome keeps writing to its profile until it exits, so remove the directory afterwards.
  t.after(async () => {
    if (browserProcess.exitCode === null) { browserProcess.kill(); await once(browserProcess, 'exit'); }
    await rm(dir, { recursive: true, force: true });
  });
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    browserProcess.stderr.on('data', chunk => {
      if (output.length > 100000) return;
      output += chunk;
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
      if (match) resolve(match[1]);
    });
    browserProcess.once('exit', code => reject(new Error(`Chrome exited with ${code}:\n${output}`)));
  });
  const browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
  t.after(() => browser.close());
  const context = browser.contexts()[0];
  // Chrome's own component extensions have service workers too.
  const isBraiser = worker => worker.url().endsWith('/dist/background.js');
  const worker = context.serviceWorkers().find(isBraiser) ?? await context.waitForEvent('serviceworker', { predicate: isBraiser });
  const bridge = new ExtensionBridge(`ws://127.0.0.1:${daemon.ports.client}`, localToken, 60000);
  t.after(() => bridge.close());
  // D-0035: the extension background connects by itself; wait for it and its build report.
  // events/2026-11-30-e2e-extension-version: the extension reports its build a moment after it connects.
  for (let i = 0; i < 100; i++) {
    const status = await bridge.status();
    if (status.extensionConnected && status.versions?.extension) break;
    await new Promise(r => setTimeout(r, 100));
  }
  return { bridge, daemon, origin, otherOrigin, worker };
}

// D-0033: tabs stay in the background; the result carries the tabId for later reads.
async function openAndObserve(bridge, url, expected) {
  const { tabId } = await bridge.request('browser.create_tab', { url });
  let last;
  for (let i = 0; i < 50; i++) {
    try {
      const snapshot = await bridge.request('browser.observe', { tabId });
      if (snapshot.text.includes(expected)) return { ...snapshot, tabId };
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
  const { tabId } = snapshot;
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

  snapshot = await bridge.request('browser.observe', { tabId });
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

test('creating the Braised group keeps a background tab in the background (event 2026-11-14-background-tab-first-group)', async t => {
  const { bridge, origin } = await setup(t);
  const created = await bridge.request('browser.create_tab', { url: `${origin}/next.html`, active: false });
  assert.equal(created.active, false);
  const list = await bridge.request('browser.list_tabs');
  assert.deepEqual(list.tabs.map(tab => tab.tabId), [created.tabId]);

  // D-0020: without the parameter, tabs also stay in the background.
  const second = await bridge.request('browser.create_tab', { url: `${origin}/docs` });
  assert.equal(second.active, false);
  // D-0033: showing a tab to the author is the only thing that brings it to the front.
  const shown = await bridge.request('browser.show_tab', { tabId: created.tabId });
  assert.equal(shown.active, true);
});

test('open_tab and create_tab return after the new page has loaded, so the next read sees it (D-0022)', async t => {
  const { bridge, origin } = await setup(t);
  const first = await bridge.request('browser.create_tab', { url: `${origin}/next.html` });
  assert.equal(first.loading, false);
  assert.equal(first.title, 'Next page');

  const opened = await bridge.request('browser.open_tab', { tabId: first.tabId, url: `${origin}/slow.html` });
  assert.equal(opened.tabId, first.tabId);
  assert.equal(opened.url, `${origin}/slow.html`);
  assert.equal(opened.loading, false);
  assert.equal(opened.title, 'Slow page');
  const page = await bridge.request('page.extract_readable_text', { tabId: first.tabId });
  assert.equal(page.url, `${origin}/slow.html`);
  assert.ok(page.text.includes('SLOW-42'), `read the previous page instead:\n${page.text}`);

  const created = await bridge.request('browser.create_tab', { url: `${origin}/slow.html?again` });
  assert.equal(created.loading, false);
  const snapshot = await bridge.request('browser.observe', { tabId: created.tabId });
  assert.ok(snapshot.text.includes('SLOW-42'), snapshot.text);
});

test('what a click opens goes to a background tab, one popup per click, and nothing comes to the front (D-0026)', async t => {
  const { bridge, origin, worker } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/cards.html`, active: false });
  const snapshot = await bridge.request('browser.observe', { tabId });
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

test('open_tab without a tabId opens a new Braised tab, also when there is none yet (D-0025, D-0033)', async t => {
  const { bridge, origin } = await setup(t);
  const opened = await bridge.request('browser.open_tab', { url: `${origin}/next.html` });
  assert.equal(opened.title, 'Next page');
  assert.equal(opened.active, false, 'stays in the background like create_tab');
  const again = await bridge.request('browser.open_tab', { url: `${origin}/docs` });
  assert.notEqual(again.tabId, opened.tabId);
  const list = await bridge.request('browser.list_tabs');
  assert.deepEqual(list.tabs.map(tab => tab.tabId).sort(), [opened.tabId, again.tabId].sort());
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

  const { tabId } = snapshot;
  snapshot = await bridge.request('browser.observe', { tabId });
  t.diagnostic(`\n${snapshot.text}`);
  for (const secret of secrets) assert.ok(!snapshot.text.includes(secret), `${secret} leaked into observe`);
  assert.match(snapshot.text, /textbox "Password" \[E\d+\]: \[MASKED\]/);
  assert.match(snapshot.text, /textbox "Shown password"[^\n]*\[E\d+\]: \[MASKED\]/);
  assert.match(snapshot.text, /textbox "Account" \[E\d+\]: alice/);

  const page = await bridge.request('page.extract_readable_text', { tabId });
  for (const secret of secrets) assert.ok(!JSON.stringify(page).includes(secret), `${secret} leaked into Markdown input`);
});

test('every Braised tab is live: it renders in the background, and tabs are used side by side (D-0033)', async t => {
  const { bridge, origin, otherOrigin, worker } = await setup(t);
  // Playwright attaches to every page itself, so whether Braiser's session is there shows in the page.
  const tabInfo = id => worker.evaluate(async tabId => {
    const tab = await chrome.tabs.get(tabId);
    const [{ result: visibility }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => document.visibilityState });
    return { active: tab.active, muted: tab.mutedInfo.muted, visibility };
  }, id);

  // A page that renders only in an animation frame shows its content although it stays in the background.
  const frames = await bridge.request('browser.create_tab', { url: `${origin}/frames.html` });
  assert.equal(frames.active, false);
  assert.equal(frames.live, true);
  const framesText = (await bridge.request('browser.observe', { tabId: frames.tabId })).text;
  t.diagnostic(`\n${framesText}`);
  assert.match(framesText, /PAINTED-42 visible focus=true/);
  assert.deepEqual(await tabInfo(frames.tabId), { active: false, muted: true, visibility: 'visible' });

  // The tab stays live across a navigation to another site (a new renderer process).
  const moved = await bridge.request('browser.open_tab', { tabId: frames.tabId, url: `${otherOrigin}/frames.html?moved` });
  assert.equal(moved.live, true);
  assert.match((await bridge.request('page.extract_readable_text', { tabId: frames.tabId })).text, /PAINTED-42 visible focus=true/);

  // Two tabs observed at once; the first snapshot still works after the second tab was observed.
  const form = await bridge.request('browser.create_tab', { url: `${origin}/form.html` });
  const [framesSnapshot, formSnapshot] = await Promise.all([
    bridge.request('browser.observe', { tabId: frames.tabId }),
    bridge.request('browser.observe', { tabId: form.tabId })
  ]);
  assert.notEqual(framesSnapshot.snapshotId, formSnapshot.snapshotId);
  const [framesClick, formClick] = await Promise.all([
    bridge.request('browser.act', { snapshotId: framesSnapshot.snapshotId, elementId: idOf(framesSnapshot.text, /button "Frames button" \[(E\d+)\]/), action: 'click' }),
    bridge.request('browser.act', { snapshotId: formSnapshot.snapshotId, elementId: idOf(formSnapshot.text, /button "Open dialog" \[(E\d+)\]/), action: 'click' })
  ]);
  assert.deepEqual(framesClick.changes.added, ['button "Frames clicked"']);
  assert.deepEqual(formClick.changes.added.sort(), ['button "Cancel"', 'button "Confirm"']);

  // Reads name their tab; there is no default.
  await assert.rejects(bridge.request('browser.observe', {}), /requires an integer tabId/);
  const listed = await bridge.request('browser.list_tabs');
  assert.ok(listed.tabs.every(tab => tab.live && !tab.active), JSON.stringify(listed));
  assert.equal(listed.livePaused, undefined);

  // A tab the author drags out of the group is theirs again: no debugger, no mute.
  await worker.evaluate(tabId => chrome.tabs.ungroup(tabId), form.tabId);
  await bridge.request('browser.list_tabs');
  assert.deepEqual(await tabInfo(form.tabId), { active: false, muted: false, visibility: 'hidden' });

  // Showing a tab to the author unmutes it.
  await bridge.request('browser.show_tab', { tabId: frames.tabId });
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(await tabInfo(frames.tabId), { active: true, muted: false, visibility: 'visible' });
});

test('a pending navigation is visible in list_tabs and reads wait for the new document', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/delayed-nav.html` });
  // The page starts a slow navigation shortly after create_tab returns; read while it is pending.
  await new Promise(resolve => setTimeout(resolve, 650));
  const listed = await bridge.request('browser.list_tabs');
  const tab = listed.tabs.find(candidate => candidate.tabId === tabId);
  assert.ok(tab, JSON.stringify(listed));
  assert.equal(tab.loading, true, JSON.stringify(tab));
  assert.equal(tab.pendingUrl, `${origin}/slow.html`);

  const snapshot = await bridge.request('browser.observe', { tabId });
  assert.match(snapshot.text, /Loaded late SLOW-42/);
  assert.match(snapshot.text, /- page "Slow page"/);

  const after = await bridge.request('browser.list_tabs');
  const settled = after.tabs.find(candidate => candidate.tabId === tabId);
  assert.equal(settled.pendingUrl, undefined);
});


test('the extension reconnects by itself after the daemon drops its socket', async t => {
  const { bridge, daemon } = await setup(t);
  assert.equal((await bridge.status()).extensionConnected, true);

  for (const client of daemon.extensionServer.clients) client.terminate();
  let connected = false;
  for (let i = 0; i < 100; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    if ((await bridge.status()).extensionConnected) { connected = true; break; }
  }
  assert.equal(connected, true, 'extension did not reconnect after its socket was dropped');
});


test('a click sends mousedown and mouseup first, so Closure-style menus respond', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/menu.html` });
  const snapshot = await bridge.request('browser.observe', { tabId });
  const elementId = idOf(snapshot.text, /menuitem "Change runtime type" \[(E\d+)\]/);
  const result = await bridge.request('browser.act', { snapshotId: snapshot.snapshotId, elementId, action: 'click' });
  assert.equal(result.ok, true, JSON.stringify(result));
  const after = await bridge.request('browser.observe', { tabId });
  assert.match(after.text, /MENU-42/);
});


test('debug.inject_js reports an error when the page blocks MAIN-world script evaluation', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/csp.html` });
  const result = await bridge.request('debug.inject_js', { tabId, script: 'return document.title;' });
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.match(result.error, /Content Security Policy|unsafe-eval|could not run|failed/);
});


test('activate_page grants transient user activation with F13 and waits for it to expire', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/activation.html` });
  const before = await bridge.request('debug.inject_js', { tabId, script: 'return { active: document.getElementById("pw") === document.activeElement, hasBeenActive: navigator.userActivation.hasBeenActive };' });
  assert.deepEqual(before, { ok: true, result: { active: true, hasBeenActive: false } });

  const activated = await bridge.request('browser.activate_page', { tabId });
  assert.equal(activated.ok, true, JSON.stringify(activated));
  assert.ok(activated.waitedMs >= 3000, JSON.stringify(activated));

  const after = await bridge.request('debug.inject_js', { tabId, script: 'return { active: document.getElementById("pw") === document.activeElement, scrollY, isActive: navigator.userActivation.isActive, hasBeenActive: navigator.userActivation.hasBeenActive, keys: window.__keys };' });
  assert.equal(after.ok, true, JSON.stringify(after));
  assert.equal(after.result.active, true);
  assert.equal(after.result.scrollY, 0);
  assert.equal(after.result.isActive, false);
  assert.equal(after.result.hasBeenActive, true);
  assert.ok(after.result.keys.some(key => key.key === 'F13' && key.code === 'F13' && key.trusted === true), JSON.stringify(after.result.keys));
});


test('page.extract_readable_text includes iframe content that observe can read', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/sandbox.html` });
  const snapshot = await bridge.request('browser.observe', { tabId });
  assert.match(snapshot.text, /SANDBOX-IFRAME-42/);

  const page = await bridge.request('page.extract_readable_text', { tabId });
  assert.ok(page.html.includes('SANDBOX-IFRAME-42'), page.html);
  assert.ok(page.text.includes('SANDBOX-IFRAME-42'), page.text);
  assert.ok(page.html.includes('CODE-42'), page.html);
});


test('canvas content hint appears in observe and page.extract_readable_text', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/canvas.html` });
  const snapshot = await bridge.request('browser.observe', { tabId });
  t.diagnostic(`\n${snapshot.text}`);
  assert.match(snapshot.text, /- note: 2 visible canvases; largest 300×150 \(about \d+% of the viewport; aria-label "Document body"\)\./);
  assert.match(snapshot.text, /Text drawn on a canvas is not included in this snapshot\./);
  assert.match(snapshot.text, /Visible DOM text: about \d+ characters\./);

  const page = await bridge.request('page.extract_readable_text', { tabId });
  assert.equal(page.canvas?.count, 2);
  assert.equal(page.canvas?.largest?.width, 300);
  assert.equal(page.canvas?.largest?.height, 150);
  assert.equal(page.canvas?.largest?.label, 'Document body');
  assert.ok(page.canvas?.domTextLength > 0);
});


test('browser.press_key sends a trusted key with modifiers to the page', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/keys.html` });
  const result = await bridge.request('browser.press_key', { tabId, key: '`', code: 'Backquote', modifiers: ['Control'] });
  assert.deepEqual(result, { ok: true });
  const keys = await bridge.request('debug.inject_js', { tabId, script: 'return window.__keys;' });
  assert.equal(keys.ok, true, JSON.stringify(keys));
  const seen = keys.result;
  assert.ok(seen.some(key => key.type === 'keydown' && key.key === '`' && key.code === 'Backquote' && key.ctrl === true && key.trusted === true), JSON.stringify(seen));
  assert.ok(seen.some(key => key.type === 'keyup' && key.key === '`' && key.code === 'Backquote' && key.ctrl === true && key.trusted === true), JSON.stringify(seen));
  const snapshot = await bridge.request('browser.observe', { tabId });
  assert.match(snapshot.text, /SHORTCUT-42/);
});


test('act toggle clicks checkboxes so page click handlers run and update the page', async t => {
  const { bridge, origin } = await setup(t);
  const { tabId } = await bridge.request('browser.create_tab', { url: `${origin}/checkbox.html` });
  const before = await bridge.request('browser.observe', { tabId });
  const elementId = idOf(before.text, /checkbox "Newsletters" \[checked\] \[(E\d+)\]/);
  const result = await bridge.request('browser.act', { snapshotId: before.snapshotId, elementId, action: 'toggle' });
  assert.equal(result.ok, true, JSON.stringify(result));
  const after = await bridge.request('browser.observe', { tabId });
  assert.ok(!after.text.includes('[checked]'), after.text);
  assert.match(after.text, /UNCHECKED-42/);
});
