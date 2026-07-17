/**
 * The live presentation demo: a fixed sequence of steps shared by both
 * surfaces (`@tok /demo` in chat, `/demo` in the REPL). Each step is a
 * realistic messy prompt that runs through the REAL pipeline — optimizer,
 * model call (or offline fallback), metrics — so the status bar climbs
 * live during the talk. Invoke repeatedly to advance; `/demo reset` restarts.
 *
 * No vscode imports — plain node, so it's also unit-testable.
 */
import { buildParts, PromptParts } from './engine/promptEngine';

export interface DemoStep {
  title: string;
  prompt: string;
  stripComments?: boolean;
  caveman?: boolean;
}

/** A deliberately messy project context — the demo uses this instead of the
 *  user's settings so the walkthrough looks right on any machine. */
export const DEMO_SCAFFOLD = {
  context: `So basically I'm working on a Node.js Express REST API for a task manager app.    It really uses Prisma with PostgreSQL for the database layer.
It uses JWT tokens for auth, and refresh tokens are stored in Redis.
It uses JWT tokens for auth, and refresh tokens are stored in Redis.

I think the codebase is sort of organized in a routes/controllers/services pattern, and I would like you to keep that structure.`,
  format: 'fn(): title / small desc',
};

export const DEMO_STEPS: DemoStep[] = [
  {
    title: 'Filler',
    prompt: `Hi there! I was wondering if you could possibly help me with something. Could you please write an endpoint that just lets a user update the status of one of their tasks? It should basically check that the task actually belongs to the requesting user first, and maybe you can return a 403 if it does not. Also please make sure the status is really one of: todo, in_progress, done. Thanks in advance!`,
  },
  {
    title: 'Verbose phrases',
    prompt: `I think you should also basically add a really simple audit log entry in order to record the change, due to the fact that we need traceability. Actually, at this point in time we don't really have an audit table, so could you please add the Prisma model for it too? Thank you so much!`,
  },
  {
    title: 'Code passes through untouched',
    prompt: `Hi again! Could you please tell me why this middleware really doesn't work? It basically never calls next() when the header is missing.

\`\`\`ts
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header) {
    (req as any).user = jwt.verify(header.replace('Bearer ', ''), process.env.JWT_SECRET!);
    next();
  }
  // TODO: handle the missing-header case
}
\`\`\`

I guess the request just sort of hangs forever? Thanks in advance!`,
  },
  {
    title: 'Comment stripping (opt-in)',
    prompt: `Could you please refactor this in order to remove the duplication? I think the two branches are basically the same.

\`\`\`ts
// helper for list endpoints
// applies the pagination
function paginate(q: Query) {
  // default page size
  const size = q.size ?? 20;
  // clamp the page number
  const page = Math.max(1, q.page ?? 1);
  return { skip: (page - 1) * size, take: size };
}
\`\`\``,
    stripComments: true,
  },
  {
    title: 'Caveman mode (opt-in)',
    prompt: `Could you please make sure that the endpoint checks the permissions of the user before it updates the status of the task? The idea is that the server should reject the request when the user does not own the task, and the response should include the reason for the rejection.`,
    caveman: true,
  },
];

export function optimizeStep(step: DemoStep): PromptParts {
  return buildParts({
    context: DEMO_SCAFFOLD.context,
    format: DEMO_SCAFFOLD.format,
    prompt: step.prompt,
    stripComments: step.stripComments,
    caveman: step.caveman,
  });
}

/** Suffix for the step label, e.g. " · comments stripped". */
export function stepModeLabel(step: DemoStep): string {
  if (step.stripComments) return ' · comments stripped';
  if (step.caveman) return ' · caveman';
  return '';
}

/** True when the pasted fence survived optimization byte-identical. */
export function fenceIntact(step: DemoStep, parts: PromptParts): boolean | undefined {
  if (!step.prompt.includes('```') || step.stripComments) return undefined;
  const fence = step.prompt.slice(step.prompt.indexOf('```'), step.prompt.lastIndexOf('```') + 3);
  return parts.userPrompt.includes(fence);
}
