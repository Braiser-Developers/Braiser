import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: [path.resolve('extension/src/observe/secrets.ts')],
  bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent'
});
const secrets = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const node = (role, name, children = []) => ({ role, name, children, props: {} });
const input = (attributes, id = '') => ({
  tagName: 'INPUT', id,
  getAttribute: name => attributes[name] ?? null
});

test('password boxes are secret, also after a show-password toggle (D-0032)', () => {
  assert.equal(secrets.isSecretInput(input({ type: 'password' })), true);
  assert.equal(secrets.isSecretInput(input({ type: 'PASSWORD' })), true);
  assert.equal(secrets.isSecretInput(input({ type: 'text', autocomplete: 'current-password' })), true);
  assert.equal(secrets.isSecretInput(input({ type: 'text', autocomplete: 'one-time-code' })), true);
  assert.equal(secrets.isSecretInput(input({ type: 'text', name: 'user_password' })), true);
  assert.equal(secrets.isSecretInput(input({ type: 'text' }, 'pwd')), true);
  assert.equal(secrets.isSecretInput(input({ type: 'text', name: 'passport_no' })), false);
  assert.equal(secrets.isSecretInput(input({ type: 'text', name: 'username' })), false);
  assert.equal(secrets.isSecretInput({ tagName: 'TEXTAREA', id: 'password', getAttribute: () => null }), false);
});

test('the value of a secret box is masked, by node and by value; empty boxes stay empty (D-0032)', () => {
  const password = node('textbox', 'Password', ['hunter2-secret']);
  const empty = node('textbox', 'PIN', []);
  const echo = node('paragraph', '', ['hunter2-secret']);
  const other = node('textbox', 'Username', ['alice']);
  const root = node('fragment', '', [node('generic', '', [password, empty, other]), echo]);

  secrets.maskSecrets(root, n => n === password || n === empty, new Set(['hunter2-secret']));

  assert.deepEqual(password.children, [secrets.SECRET_MASK]);
  assert.deepEqual(empty.children, []);
  assert.deepEqual(echo.children, [secrets.SECRET_MASK], 'a node without a ref cannot carry the value either');
  assert.deepEqual(other.children, ['alice']);
});
