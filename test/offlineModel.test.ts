import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offlineReply } from '../src/offlineModel';

test('deterministic — same prompt, same reply', () => {
  assert.equal(offlineReply('Write an endpoint'), offlineReply('Write an endpoint'));
});

test('build-ish prompts get the code stub', () => {
  assert.ok(offlineReply('Refactor this helper').includes('```ts'));
  assert.ok(offlineReply('add an audit log').includes('```ts'));
});

test('diagnosis prompts get the diagnosis', () => {
  assert.ok(offlineReply('why does my schema reject this?').includes('contract mismatch'));
});

test('everything is clearly labeled as offline', () => {
  for (const p of ['write x', 'why broken', 'summarize the plan']) {
    assert.match(offlineReply(p), /offline demo model/);
  }
});
