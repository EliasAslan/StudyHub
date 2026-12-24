/**
 * The assistant's tool loop. Provider-neutral: `chat` is any adapter's chat
 * bound to a key and model. Reads run at once; writes are planned against the
 * current state, shown to the user when they are significant, and executed
 * through the app store. Every dependency is injected so tests can drive it.
 */

import { AI_TOOLS, needsConfirmation, planWrite, runReadTool } from '../../data/aiTools.js';

export const MAX_STEPS = 12;
/** Longer waits are better told to the user than sat out. */
const MAX_WAIT_SECONDS = 20;
const PAUSES_SECONDS = [2, 6];

function wait(seconds, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal?.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });
}

/**
 * Free services often refuse one request and take the next. Try again twice
 * on a short rate limit or an overloaded server, never on anything else.
 */
export async function withRetry(request, { signal, pause = wait, onWait = () => {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      const seconds = error?.retryAfter ?? PAUSES_SECONDS[attempt];
      const worthIt = (error?.code === 'rate-limit' || error?.code === 'server') && attempt < PAUSES_SECONDS.length && seconds <= MAX_WAIT_SECONDS;
      if (!worthIt || signal?.aborted) throw error;
      onWait(seconds);
      await pause(seconds, signal);
      if (signal?.aborted) throw error;
    }
  }
}

/** Some open models write their thinking into the answer. It is not for the user. */
export function cleanReply(text) {
  return String(text || '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/^[\s\S]*?<\/think(?:ing)?>/i, '')
    .trim();
}

function json(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '{"error":"Ergebnis nicht lesbar"}';
  }
}

/**
 * @param {object} opts
 * @param {(messages: object[], tools: object[], opts?: {knownTools: object[]}) => Promise<{content:string, toolCalls:object[]}>} opts.chat
 * @param {object[]} opts.messages  neutral conversation: system, history, user
 * @param {object[]} [opts.tools]  the tools offered to the model
 * @param {(name?: string, args?: object) => object | Promise<object>} opts.getState  the state for one tool call
 * @param {(actions: object[], state: object) => object[] | Promise<object[]>} opts.execute
 * @param {(name: string, args: object) => object | Promise<object>} [opts.runApp]  runs tools with access 'app'
 * @param {(actions: object[]) => Promise<boolean>} opts.confirm
 * @param {(event: object) => void} [opts.onEvent]
 * @returns {Promise<{text: string, messages: object[], changed: boolean}>}
 */
export async function runAgent({
  chat,
  messages,
  tools = AI_TOOLS,
  getState,
  execute,
  runApp,
  confirm,
  confirmAll = false,
  onEvent = () => {},
  now = () => new Date(),
  maxSteps = MAX_STEPS,
  signal,
}) {
  const conversation = [...messages];
  let changed = false;

  for (let step = 0; step < maxSteps; step++) {
    if (signal?.aborted) break;
    const reply = await chat(conversation, tools);
    if (signal?.aborted) break;
    const calls = reply.toolCalls || [];
    if (!calls.length) {
      return { text: cleanReply(reply.content), messages: conversation, changed };
    }
    conversation.push({
      role: 'assistant',
      content: reply.content || '',
      toolCalls: calls,
      // The provider's own blocks, for those that need them back unchanged.
      ...(reply.raw ? { raw: reply.raw } : {}),
    });

    const answers = new Map();
    const planned = [];
    let planState = null;
    for (const call of calls) {
      const tool = tools.find((t) => t.name === call.name);
      if (!tool) {
        answers.set(call.id, { error: `Unbekanntes Werkzeug "${call.name}".` });
        continue;
      }
      if (call.args?.__invalid !== undefined) {
        answers.set(call.id, { error: 'Die Argumente waren kein gültiges JSON. Sende sie erneut.' });
        continue;
      }
      if (tool.access === 'read') {
        onEvent({ type: 'read', tool: call.name, args: call.args });
        answers.set(call.id, runReadTool(await getState(call.name, call.args), call.name, call.args, now()));
        continue;
      }
      if (tool.access === 'app') {
        const result = await runApp(call.name, call.args);
        onEvent({ type: 'app', tool: call.name, args: call.args, ok: result.ok });
        answers.set(call.id, result);
        continue;
      }
      planState = await getState(call.name, call.args);
      const plan = planWrite(planState, call.name, call.args);
      if (plan.error) answers.set(call.id, { error: plan.error });
      else planned.push({ call, action: plan.action });
    }

    if (signal?.aborted) break;
    if (planned.length) {
      const actions = planned.map((p) => p.action);
      const ask = needsConfirmation(actions, { confirmAll });
      const approved = ask ? await confirm(actions) : true;
      if (signal?.aborted) break;
      if (!approved) {
        onEvent({ type: 'declined', actions });
        for (const p of planned) {
          answers.set(p.call.id, { ok: false, declined: true, note: 'Der Nutzer hat diese Änderung abgelehnt. Nicht wiederholen.' });
        }
      } else {
        const results = await execute(actions, planState);
        changed = changed || results.some((r) => r.ok);
        onEvent({ type: 'applied', results, confirmed: ask });
        results.forEach((result, i) => {
          answers.set(
            planned[i].call.id,
            result.ok ? { ok: true, id: result.id, item: result.item ?? undefined } : { ok: false, error: result.error },
          );
        });
      }
    }

    for (const call of calls) {
      conversation.push({ role: 'tool', toolCallId: call.id, name: call.name, content: json(answers.get(call.id) ?? { error: 'Kein Ergebnis.' }) });
    }
  }

  if (signal?.aborted) return { text: '', messages: conversation, changed, aborted: true };
  // Out of steps: ask for a summary without tools.
  const last = await chat(
    [...conversation, { role: 'user', content: 'Fasse kurz zusammen, was du getan hast. Rufe keine Werkzeuge mehr auf.' }],
    [],
    { knownTools: tools },
  );
  return { text: cleanReply(last.content), messages: conversation, changed };
}
