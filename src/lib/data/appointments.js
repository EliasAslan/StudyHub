/**
 * Plain appointments ("Termin"): a dentist visit, training, a birthday. They
 * are kept as entries of `sessions` marked in `external`, so moving, resizing,
 * undo and the cloud sync work without a table of their own. They are no
 * study time: nothing here is ticked off, focused on or counted as planned.
 */

/** Longest appointment in minutes (a whole day); study sessions stop at 600. */
export const MAX_APPOINTMENT_MINUTES = 24 * 60;

export function isAppointment(session) {
  return session?.external?.type === 'appointment';
}

/** The `external` value that marks a session as an appointment. */
export function appointmentExternal({ location = '', description = '' } = {}) {
  return {
    type: 'appointment',
    location: String(location || '').trim().slice(0, 300),
    description: String(description || '').trim().slice(0, 5000),
  };
}

/** "Termin" or "Lernzeit". */
export function sessionKind(session) {
  return isAppointment(session) ? 'Termin' : 'Lernzeit';
}

export function sessionName(session) {
  return session?.title || sessionKind(session);
}

export function sessionIcon(session) {
  return isAppointment(session) ? 'calendar' : 'plan';
}

/** Colour when the entry has no subject. */
export function sessionColor(session) {
  return isAppointment(session) ? 'var(--ev-event)' : 'var(--ev-session)';
}

/** The calendar filter ("Lernzeiten" or "Termine") an entry belongs to. */
export function sessionCategory(session) {
  return isAppointment(session) ? 'events' : 'sessions';
}
