/**
 * The assistant's tool loop. Provider-neutral: `chat` is any adapter's chat
 * bound to a key and model. Reads run at once; writes are planned against the
 * current state, shown to the user when they are significant, and executed
 * through the app store. Every dependency is injected so tests can drive it.
 */

import { AI_TOOLS, needsConfirmation, planWrite, runReadTool, toolByName } from '../../data/aiTools.js';

export const MAX_STEPS = 8;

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
 * @param {() => object} opts.getState
 * @param {(actions: object[]) => object[]} opts.execute
 * @param {(actions: object[]) => Promise<boolean>} opts.confirm
 * @param {(event: object) => void} [opts.onEvent]
 * @returns {Promise<{text: string, messages: object[], changed: boolean}>}
 */
export async function runAgent({
  chat,
  messages,
  getState,
  execute,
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
    const reply = await chat(conversation, AI_TOOLS);
    const calls = reply.toolCalls || [];
    if (!calls.length) {
      return { text: reply.content || '', messages: conversation, changed };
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
    for (const call of calls) {
      const tool = toolByName(call.name);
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
        answers.set(call.id, runReadTool(getState(), call.name, call.args, now()));
        continue;
      }
      const plan = planWrite(getState(), call.name, call.args);
      if (plan.error) answers.set(call.id, { error: plan.error });
      else planned.push({ call, action: plan.action });
    }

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
        const results = execute(actions);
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
    { knownTools: AI_TOOLS },
  );
  return { text: last.content || '', messages: conversation, changed };
}
