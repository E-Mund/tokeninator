import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, buildParts } from '../src/engine/promptEngine';

const bare = (prompt: string, extra = {}) => buildPrompt({ context: '', format: '', prompt, ...extra });

test('drops leading greetings', () => {
  assert.equal(bare('Hi there! Fix the bug.').formatted, 'Fix the bug.');
  assert.equal(bare('Hello, add a test.').formatted, 'Add a test.');
});

test('removes contentless filler sentences entirely', () => {
  const r = bare('I was wondering if you could help me out here. Rename the variable.');
  assert.equal(r.formatted, 'Rename the variable.');
});

test('greeting + filler sentence + sign-off all removed together', () => {
  const r = bare(
    'Hi there! I was wondering if you could possibly help me with something. Sort the list. Thanks so much!'
  );
  assert.equal(r.formatted, 'Sort the list.');
});

test('rewrites verbose phrases', () => {
  assert.equal(bare('Refactor this in order to reduce duplication.').formatted, 'Refactor this to reduce duplication.');
  assert.equal(bare('It fails due to the fact that x is null.').formatted, 'It fails because x is null.');
  assert.equal(bare('Check whether or not it compiles.').formatted, 'Check whether it compiles.');
  assert.equal(bare('Is it possible to memoize this?').formatted, 'Memoize this?');
});

test('concise flag appends the style directive', () => {
  const r = bare('Do the thing.', { concise: true });
  assert.ok(r.formatted.includes('Style: concise'));
  const p = buildParts({ context: 'ctx', format: '', prompt: 'Do the thing.', concise: true });
  assert.ok(p.system.includes('Style: concise'), 'directive belongs to the cached system scaffold');
  assert.ok(!p.userPrompt.includes('Style: concise'));
  assert.equal(`${p.system}\n\n${p.userPrompt}`, p.formatted);
});

test('stripComments removes full-line comments inside fences only', () => {
  const code = '```py\n#!/usr/bin/env python\n# setup step\nx = 1  # keep inline\n// gone\ny = 2\n```';
  const r = buildPrompt({
    context: '',
    format: '',
    prompt: `# this heading survives (outside fence)\n\n${code}`,
    stripComments: true,
  });
  assert.ok(r.formatted.includes('#!/usr/bin/env python'), 'shebang survives');
  assert.ok(!r.formatted.includes('# setup step'), 'full-line # comment removed');
  assert.ok(!r.formatted.includes('// gone'), 'full-line // comment removed');
  assert.ok(r.formatted.includes('x = 1  # keep inline'), 'inline comments untouched');
  assert.ok(r.formatted.includes('# this heading survives'), 'text outside fences untouched');
});

test('caveman mode drops articles outside code', () => {
  const r = bare('Restart the server and check the logs for an error.', { caveman: true });
  assert.equal(r.formatted, 'Restart server and check logs for error.');
});

test('caveman recapitalizes when a leading article falls', () => {
  const r = bare('The server crashed. A restart fixed it.', { caveman: true });
  assert.equal(r.formatted, 'Server crashed. Restart fixed it.');
});

test('caveman never touches code — fences, inline spans, or bare variables', () => {
  const code = '```ts\nconst a = the_thing;\n```';
  const r = bare(`Fix \`the temp\` variable where a = 5.\n\n${code}`, { caveman: true });
  assert.ok(r.formatted.includes('`the temp`'), 'inline code span survives');
  assert.ok(r.formatted.includes('a = 5'), 'article-lookalike before non-letter survives');
  assert.ok(r.formatted.includes(code), 'fence byte-identical');
});

test('caveman off by default', () => {
  assert.ok(bare('Check the logs.').formatted.includes('the logs'));
});

test('comments kept by default', () => {
  const code = '```ts\n// important note\nconst x = 1;\n```';
  const r = bare(`Fix:\n\n${code}`);
  assert.ok(r.formatted.includes('// important note'));
});
