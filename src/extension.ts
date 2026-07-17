import * as vscode from 'vscode';
import { MetricsStore } from './metrics/metricsStore';
import { registerChatParticipant } from './surfaces/chatParticipant';
import { ReplManager } from './surfaces/replTerminal';

export function activate(context: vscode.ExtensionContext): void {
  const metrics = new MetricsStore(context);

  // Primary surface: @tok in the native chat panel
  registerChatParticipant(context, metrics);

  // Secondary surface: the REPL terminal
  const repl = new ReplManager(metrics);

  // Ambient scoreboard
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  const renderStatusBar = () => {
    const t = metrics.totals();
    statusBar.text = `$(zap) ${t.saved.toLocaleString()}`;
    statusBar.tooltip = new vscode.MarkdownString(
      `**Tokeninator** — ${t.saved.toLocaleString()} tokens saved across ${t.prompts} prompts\n\n_Click for the full report._`
    );
    statusBar.command = 'tokeninator.exportSavings';
    statusBar.show();
  };
  renderStatusBar();

  context.subscriptions.push(
    statusBar,
    metrics.onDidRecord(renderStatusBar),
    vscode.commands.registerCommand('tokeninator.openRepl', () => repl.open()),
    vscode.commands.registerCommand('tokeninator.exportSavings', async () => {
      const uri = await metrics.exportMarkdown();
      if (uri) {
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: true });
      }
    }),
    vscode.commands.registerCommand('tokeninator.resetMetrics', async () => {
      const pick = await vscode.window.showWarningMessage(
        'Reset all Tokeninator metrics?',
        { modal: true },
        'Reset'
      );
      if (pick === 'Reset') {
        await metrics.reset();
        renderStatusBar();
        vscode.window.showInformationMessage('Tokeninator: metrics reset.');
      }
    })
  );
}

export function deactivate(): void {}
