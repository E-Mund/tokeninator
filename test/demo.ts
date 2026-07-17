/**
 * Terminal demo: runs the same steps as the /demo command through the real
 * optimizer, with replies from the offline model. No keys, no network.
 *
 *   npm run demo
 */
import { DEMO_SCAFFOLD, DEMO_STEPS, fenceIntact, optimizeStep, stepModeLabel } from '../src/demoScript';
import { buildParts } from '../src/engine/promptEngine';
import { countTokens } from '../src/engine/tokenizer';
import { offlineReply } from '../src/offlineModel';

const BOLD = (s: string) => `\x1b[1m${s}\x1b[0m`;
const DIM = (s: string) => `\x1b[2m${s}\x1b[0m`;
const GREEN = (s: string) => `\x1b[32m${s}\x1b[0m`;
const RED = (s: string) => `\x1b[31m${s}\x1b[0m`;

const indent = (s: string, pad: string) => s.split('\n').join(`\n${pad}`);

console.log(BOLD('\nTokeninator demo') + DIM(' — offline model, no keys required\n'));

// Scaffold: what tokeninator.context / .format produce as the system prompt.
console.log(BOLD('scaffold'));
const scaffoldParts = buildParts({ ...DEMO_SCAFFOLD, prompt: 'x' });
console.log(DIM('  as configured:'));
console.log(DIM('    ' + indent(DEMO_SCAFFOLD.context, '    ')));
console.log(DIM('  sent as system prompt:'));
console.log('    ' + indent(scaffoldParts.system, '    '));
console.log(
  `  ${RED(String(countTokens(DEMO_SCAFFOLD.context)))} → ` +
    `${GREEN(String(countTokens(scaffoldParts.system)))} tokens\n`
);

const totals = { before: 0, after: 0, saved: 0, out: 0 };

DEMO_STEPS.forEach((step, i) => {
  const parts = optimizeStep(step);
  const reply = offlineReply(parts.userPrompt);
  totals.before += parts.tokensBefore;
  totals.after += parts.tokensAfter;
  totals.saved += parts.saved;
  totals.out += countTokens(reply);
  const pct = ((parts.saved / parts.tokensBefore) * 100).toFixed(0);

  console.log(BOLD(`step ${i + 1}/${DEMO_STEPS.length} — ${step.title}`));
  console.log(`  as typed:\n    ${indent(step.prompt, '    ')}`);
  console.log(DIM(`  sent instead${stepModeLabel(step)}:`));
  console.log(DIM(`    ${indent(parts.userPrompt, '    ')}`));
  console.log(
    `  ${RED(String(parts.tokensBefore))} → ${GREEN(String(parts.tokensAfter))} tokens ` +
      `(${GREEN('−' + parts.saved)}, ${pct}%)` +
      DIM(`  applied: ${parts.applied.join(', ')}`)
  );
  const intact = fenceIntact(step, parts);
  if (intact !== undefined) {
    console.log('  ' + (intact ? GREEN('code fence unchanged') : RED('code fence altered (bug)')));
  }
  console.log(DIM(`  reply: ${indent(reply, '  ')}`));
  console.log();
});

const pct = ((totals.saved / totals.before) * 100).toFixed(1);
console.log(
  BOLD('totals  ') +
    `${totals.before} → ${totals.after} tokens sent (−${totals.saved}, ${pct}%) · ${totals.out} out\n`
);
