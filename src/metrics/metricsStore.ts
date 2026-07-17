import * as vscode from 'vscode';

export interface MetricRecord {
  ts: string;
  surface: 'native-chat' | 'cli';
  model: string;
  tokensBefore: number;
  tokensAfter: number;
  saved: number;
  tokensOut: number;
}

export interface Totals {
  prompts: number;
  tokensBefore: number;
  tokensAfter: number;
  saved: number;
  tokensOut: number;
}

const TOTALS_KEY = 'tokeninator.totals';
const EMPTY: Totals = { prompts: 0, tokensBefore: 0, tokensAfter: 0, saved: 0, tokensOut: 0 };

/**
 * JSONL file is the source of truth (queryable, appendable);
 * globalState holds running totals for the status bar;
 * SAVINGS.md is a rendered export, never the store.
 */
export class MetricsStore {
  private logUri: vscode.Uri;
  private emitter = new vscode.EventEmitter<Totals>();
  /** Fires after every recorded prompt — drives the status bar counter. */
  readonly onDidRecord = this.emitter.event;

  constructor(private ctx: vscode.ExtensionContext) {
    this.logUri = vscode.Uri.joinPath(ctx.globalStorageUri, 'metrics.jsonl');
  }

  totals(): Totals {
    return { ...EMPTY, ...this.ctx.globalState.get<Partial<Totals>>(TOTALS_KEY, {}) };
  }

  async record(rec: MetricRecord): Promise<Totals> {
    await vscode.workspace.fs.createDirectory(this.ctx.globalStorageUri);
    let existing = '';
    try {
      existing = Buffer.from(await vscode.workspace.fs.readFile(this.logUri)).toString('utf8');
    } catch {
      /* first write */
    }
    await vscode.workspace.fs.writeFile(
      this.logUri,
      Buffer.from(existing + JSON.stringify(rec) + '\n')
    );

    const t = this.totals();
    const next: Totals = {
      prompts: t.prompts + 1,
      tokensBefore: t.tokensBefore + rec.tokensBefore,
      tokensAfter: t.tokensAfter + rec.tokensAfter,
      saved: t.saved + rec.saved,
      tokensOut: t.tokensOut + rec.tokensOut,
    };
    await this.ctx.globalState.update(TOTALS_KEY, next);
    this.emitter.fire(next);
    return next;
  }

  async readAll(): Promise<MetricRecord[]> {
    try {
      const buf = await vscode.workspace.fs.readFile(this.logUri);
      const records: MetricRecord[] = [];
      for (const line of Buffer.from(buf).toString('utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
          records.push(JSON.parse(line) as MetricRecord);
        } catch {
          /* skip a corrupt line instead of losing the whole log */
        }
      }
      return records;
    } catch {
      return [];
    }
  }

  async reset(): Promise<void> {
    await this.ctx.globalState.update(TOTALS_KEY, EMPTY);
    try {
      await vscode.workspace.fs.delete(this.logUri);
    } catch {
      /* nothing logged yet */
    }
  }

  /** Render SAVINGS.md from the JSONL log into the workspace root. */
  async exportMarkdown(): Promise<vscode.Uri | undefined> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      vscode.window.showWarningMessage('Tokeninator: open a folder to export SAVINGS.md');
      return undefined;
    }
    const records = await this.readAll();
    const t = this.totals();
    const pct = t.tokensBefore > 0 ? ((t.saved / t.tokensBefore) * 100).toFixed(1) : '0';

    const lines: string[] = [
      '# Tokeninator — Savings Report',
      '',
      `Generated: ${new Date().toISOString()}`,
      '',
      '## Totals',
      '',
      `| Prompts | Input before | Input after | Saved | Reduction | Output tokens |`,
      `|---:|---:|---:|---:|---:|---:|`,
      `| ${t.prompts} | ${t.tokensBefore} | ${t.tokensAfter} | **${t.saved}** | **${pct}%** | ${t.tokensOut} |`,
      '',
      '## Per-prompt log',
      '',
      '| Time | Surface | Model | Before | After | Saved | Out |',
      '|---|---|---|---:|---:|---:|---:|',
      ...records.map(
        (r) =>
          `| ${r.ts} | ${r.surface} | ${r.model} | ${r.tokensBefore} | ${r.tokensAfter} | ${r.saved} | ${r.tokensOut} |`
      ),
      '',
      '_Input counts are tokenizer estimates; output counts come from the model tokenizer where available._',
      '',
    ];

    const uri = vscode.Uri.joinPath(folder.uri, 'SAVINGS.md');
    await vscode.workspace.fs.writeFile(uri, Buffer.from(lines.join('\n')));
    return uri;
  }
}
