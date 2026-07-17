import * as vscode from 'vscode';
import { DEMO_STEPS, fenceIntact, optimizeStep, stepModeLabel } from '../demoScript';
import { buildParts } from '../engine/promptEngine';
import { ChatMessage, getScaffold, streamLm } from '../lm';
import { MetricsStore } from '../metrics/metricsStore';

const PROMPT = '\x1b[1;36mtokeninator>\x1b[0m ';
const DIM = (s: string) => `\x1b[2m${s}\x1b[0m`;

/** Model output is untrusted: strip ESC and other control chars (keeping
 *  tab + newline) so a reply can't inject terminal escape sequences. */
const sanitize = (s: string) =>
  s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\n/g, '\r\n');

/** Native cli experience: an extension-owned REPL terminal over vscode.lm. */
export class ReplManager {
  private terminal?: vscode.Terminal;
  private pty?: ReplPty;

  constructor(private metrics: MetricsStore) {}

  open(): void {
    if (!this.terminal || this.terminal.exitStatus) {
      this.pty = new ReplPty(this.metrics, () => {
        this.terminal = undefined;
        this.pty = undefined;
      });
      this.terminal = vscode.window.createTerminal({ name: 'Tokeninator REPL', pty: this.pty });
    }
    this.terminal.show();
  }
}

class ReplPty implements vscode.Pseudoterminal {
  private writeEmitter = new vscode.EventEmitter<string>();
  onDidWrite = this.writeEmitter.event;
  private closeEmitter = new vscode.EventEmitter<number | void>();
  onDidClose = this.closeEmitter.event;

  private line = '';
  private busy = false;
  private history: ChatMessage[] = [];
  private demoIndex = 0;

  constructor(private metrics: MetricsStore, private onClosed: () => void) {}

  open(): void {
    this.write(DIM('Tokeninator REPL — prompts are optimized before they hit the model.\r\n'));
    this.write(DIM('Context/format come from settings (tokeninator.context / .format).\r\n'));
    this.write(DIM('/demo steps through the live presentation · /clear resets history.\r\n\r\n'));
    this.write(PROMPT);
  }

  close(): void {
    this.onClosed();
  }

  handleInput(data: string): void {
    if (this.busy) return;
    for (const ch of data) {
      if (ch === '\r') {
        void this.submit();
      } else if (ch === '\x7f') {
        if (this.line.length > 0) {
          this.line = this.line.slice(0, -1);
          this.write('\b \b');
        }
      } else if (ch === '\x03') {
        this.line = '';
        this.write('^C\r\n' + PROMPT);
      } else if (ch >= ' ') {
        this.line += ch;
        this.write(ch);
      }
    }
  }

  private write(s: string): void {
    this.writeEmitter.fire(s);
  }

  private async submit(): Promise<void> {
    const input = this.line.trim();
    this.line = '';
    this.write('\r\n');
    if (!input) {
      this.write(PROMPT);
      return;
    }
    if (input === '/clear') {
      this.history = [];
      this.write(DIM('history cleared\r\n') + PROMPT);
      return;
    }
    if (input === '/demo reset') {
      this.demoIndex = 0;
      this.write(DIM('demo reset — /demo starts from step 1\r\n') + PROMPT);
      return;
    }
    if (input === '/demo') {
      this.busy = true;
      await this.runDemoStep();
      this.busy = false;
      this.write(PROMPT);
      return;
    }

    this.busy = true;
    const scaffold = getScaffold();
    try {
      const parts = buildParts({
        context: scaffold.context,
        format: scaffold.format,
        prompt: input,
        concise: scaffold.concise,
        stripComments: scaffold.stripComments,
        caveman: scaffold.caveman,
      });

      // Sliding history window — old turns re-bill input tokens every send
      const windowSize = Math.max(
        0,
        vscode.workspace.getConfiguration('tokeninator').get<number>('historyTurns', 8)
      );
      const messages: ChatMessage[] = [
        ...this.history.slice(-windowSize),
        { role: 'user', content: parts.userPrompt },
      ];

      const result = await streamLm(messages, parts.system || undefined, (delta) =>
        this.write(sanitize(delta))
      );
      this.history.push(
        { role: 'user', content: parts.userPrompt },
        { role: 'assistant', content: result.text }
      );

      const totals = await this.metrics.record({
        ts: new Date().toISOString(),
        surface: 'cli',
        model: result.model,
        tokensBefore: parts.tokensBefore,
        tokensAfter: parts.tokensAfter,
        saved: parts.saved,
        tokensOut: result.outputTokens,
      });

      this.write(
        '\r\n' +
          DIM(
            `— ${parts.tokensBefore}→${parts.tokensAfter} in (−${parts.saved}) · ` +
              `${result.outputTokens} out · ${(result.latencyMs / 1000).toFixed(1)}s · ` +
              `total saved ${totals.saved.toLocaleString()} tok\r\n`
          )
      );
    } catch (e) {
      this.write(`\x1b[31m${sanitize(e instanceof Error ? e.message : String(e))}\x1b[0m\r\n`);
    }
    this.busy = false;
    this.write(PROMPT);
  }

  /** One live presentation step: type the messy prompt on screen, then run
   *  it through the real pipeline. Repeat /demo to advance. */
  private async runDemoStep(): Promise<void> {
    const step = DEMO_STEPS[this.demoIndex];
    const n = this.demoIndex + 1;
    this.demoIndex = (this.demoIndex + 1) % DEMO_STEPS.length;

    this.write(DIM(`— demo ${n}/${DEMO_STEPS.length}: ${step.title} —\r\n\r\n`));

    // Simulated live typing of the messy prompt
    this.write(PROMPT);
    for (const ch of step.prompt.replace(/\n/g, '\r\n')) {
      this.write(ch);
      await new Promise((r) => setTimeout(r, 6));
    }
    this.write('\r\n\r\n');

    const parts = optimizeStep(step);
    const pct = ((parts.saved / parts.tokensBefore) * 100).toFixed(0);
    this.write(
      DIM(
        `(optimized${stepModeLabel(step).replace(' · ', ', ')}) ` +
          parts.userPrompt.replace(/\n/g, '\r\n') +
          '\r\n'
      )
    );
    const intact = fenceIntact(step, parts);
    if (intact !== undefined) {
      this.write(intact ? '\x1b[32m✓ code fence byte-identical\x1b[0m\r\n' : '\x1b[31m✗ fence altered\x1b[0m\r\n');
    }
    this.write('\r\n');

    try {
      const result = await streamLm(
        [{ role: 'user', content: parts.userPrompt }],
        parts.system || undefined,
        (delta) => this.write(sanitize(delta))
      );
      const totals = await this.metrics.record({
        ts: new Date().toISOString(),
        surface: 'cli',
        model: result.model,
        tokensBefore: parts.tokensBefore,
        tokensAfter: parts.tokensAfter,
        saved: parts.saved,
        tokensOut: result.outputTokens,
      });
      this.write(
        '\r\n' +
          DIM(
            `— ${parts.tokensBefore}→${parts.tokensAfter} in (−${parts.saved}, ${pct}%) · ` +
              `${result.outputTokens} out · ⚡ ${totals.saved.toLocaleString()} all-time · ` +
              (n < DEMO_STEPS.length ? `/demo → step ${n + 1}\r\n` : 'last step — /demo restarts\r\n')
          )
      );
    } catch (e) {
      this.write(`\x1b[31m${sanitize(e instanceof Error ? e.message : String(e))}\x1b[0m\r\n`);
    }
  }
}
