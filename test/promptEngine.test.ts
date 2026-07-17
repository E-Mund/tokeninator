import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, buildParts } from '../src/engine/promptEngine';

test('strips politeness and filler', () => {
  const r = buildPrompt({ context: '', format: '', prompt: 'Could you please fix this bug' });
  assert.equal(r.formatted, 'Fix this bug');
});

test('strips hedging and re-capitalizes sentence starts', () => {
  const r = buildPrompt({
    context: '',
    format: '',
    prompt: 'I think the parser is basically broken. maybe you can rewrite it.',
  });
  assert.equal(r.formatted, 'The parser is broken. Rewrite it.');
});

test('dedupes consecutive identical lines', () => {
  const r = buildPrompt({
    context: 'It uses JWT tokens.\nIt uses JWT tokens.\nIt uses Postgres.',
    format: '',
    prompt: 'x',
  });
  assert.equal((r.formatted.match(/JWT/g) ?? []).length, 1);
  assert.ok(r.formatted.includes('Postgres'));
});

test('collapses runs of blank lines and spaces', () => {
  const r = buildPrompt({ context: '', format: '', prompt: 'line one\n\n\n\n\nline    two' });
  assert.equal(r.formatted, 'Line one\n\nline two');
});

test('never touches fenced code blocks', () => {
  const code = '```ts\n// please   keep  this\nconst x = 1;\n\n\n\nconst y = 2;\n```';
  const r = buildPrompt({ context: '', format: '', prompt: `Fix this:\n\n${code}` });
  assert.ok(r.formatted.includes(code), 'code block must pass through byte-identical');
});

test('format field is a literal spec — never reworded', () => {
  const r = buildPrompt({ context: 'ctx', format: 'fn(): title / small desc', prompt: 'x' });
  assert.ok(r.formatted.includes('fn(): title / small desc'));
});

test('savings are non-negative and counts consistent', () => {
  const r = buildPrompt({
    context: 'So basically I am working on a REST API.',
    format: '',
    prompt: 'Could you please add an endpoint? Thanks in advance!',
  });
  assert.ok(r.saved > 0, 'filler-laden prompt must shrink');
  assert.equal(r.saved, r.tokensBefore - r.tokensAfter);
});

test('empty sections are omitted from the template', () => {
  const r = buildPrompt({ context: '', format: '', prompt: 'Just do it' });
  assert.ok(!r.formatted.includes('Task:'));
  assert.ok(!r.formatted.includes('Output format:'));
});

test('buildParts splits scaffold from ask', () => {
  const p = buildParts({
    context: 'Building a CLI tool.',
    format: 'fn(): title',
    prompt: 'Could you please add a --verbose flag',
  });
  assert.ok(p.system.startsWith('Task: Building a CLI tool.'));
  assert.ok(p.system.includes('Output format: fn(): title'));
  assert.equal(p.userPrompt, 'Add a --verbose flag');
  assert.ok(!p.userPrompt.includes('Task:'));
  // Invariant: system + userPrompt reassemble the preview text
  assert.equal(`${p.system}\n\n${p.userPrompt}`, p.formatted);
});

test('buildParts with no scaffold yields empty system', () => {
  const p = buildParts({ context: '', format: '', prompt: 'Hello there' });
  assert.equal(p.system, '');
  assert.equal(p.userPrompt, 'Hello there');
});
