import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_STEPS, fenceIntact, optimizeStep } from '../src/demoScript';

test('every demo step actually saves tokens', () => {
  for (const step of DEMO_STEPS) {
    const parts = optimizeStep(step);
    assert.ok(parts.saved > 0, `"${step.title}" saved ${parts.saved} — a demo step must show a cut`);
    assert.ok(
      parts.saved / parts.tokensBefore >= 0.1,
      `"${step.title}" cuts under 10% — too weak for the stage`
    );
  }
});

test('the code step keeps its fence byte-identical', () => {
  const step = DEMO_STEPS.find((s) => s.title.startsWith('Code'));
  assert.ok(step, 'step exists');
  assert.equal(fenceIntact(step!, optimizeStep(step!)), true);
});

test('the comment-stripping step removes full-line comments', () => {
  const step = DEMO_STEPS.find((s) => s.stripComments);
  assert.ok(step, 'step exists');
  const parts = optimizeStep(step!);
  assert.ok(!parts.userPrompt.includes('// default page size'));
  assert.ok(parts.userPrompt.includes('const size = q.size ?? 20;'));
});

test('the caveman step drops articles', () => {
  const step = DEMO_STEPS.find((s) => s.caveman);
  assert.ok(step, 'step exists');
  const parts = optimizeStep(step!);
  assert.ok(!/\bthe\b/i.test(parts.userPrompt), `articles survive: ${parts.userPrompt}`);
});
