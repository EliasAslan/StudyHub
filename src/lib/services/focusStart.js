/**
 * Start a focus round for a homework, exam or planned session from anywhere
 * (Heute, the phone's command centre, the desktop companion). One engine,
 * one link format: { kind, id }.
 */

import { focusTask } from '../stores/viewPrefs.js';
import { getPomodoro, startPomodoro, setPomodoroLink, resumePomodoro, STATUS, PHASE } from './pomodoroEngine.js';

/** Map a "Jetzt" candidate (or any {kind, id}) to the timer's link. */
export function linkFor(candidate) {
  if (!candidate?.id) return null;
  if (candidate.kind === 'homework' || candidate.kind === 'exam' || candidate.kind === 'session') {
    return { kind: candidate.kind, id: candidate.id };
  }
  return null;
}

/**
 * Starts a round linked to the task. A paused round is resumed and re-linked;
 * a running round only gets the new link. Returns what happened.
 */
export function startFocusOn(candidate, { minutes } = {}) {
  const link = linkFor(candidate);
  focusTask.set(link);
  const current = getPomodoro();
  if (current?.phase === PHASE.work && current.status === STATUS.running) {
    setPomodoroLink(link);
    return 'relinked';
  }
  if (current?.phase === PHASE.work && current.status === STATUS.paused) {
    setPomodoroLink(link);
    resumePomodoro();
    return 'resumed';
  }
  const result = startPomodoro({ link, ...(minutes ? { minutes } : {}) });
  return result.ok ? 'started' : 'busy';
}
