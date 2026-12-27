/**
 * The settings categories: one page each, reached from the settings sidebar.
 * Pure data, shared by the router, the sidebar and the search index.
 *
 * `sections` lists the element ids a category holds, so old links like
 * `#/settings?section=settings-schedule` still land in the right place.
 */
export const SETTINGS_CATEGORIES = [
  { id: 'overview', group: 'Allgemein', label: 'Übersicht', icon: 'overview', hint: 'Status auf einen Blick', sections: ['settings-overview'] },
  { id: 'appearance', group: 'Allgemein', label: 'Darstellung', icon: 'palette', hint: 'Look, Farben, Textgrösse & Layout', sections: ['settings-theme', 'settings-subject-colors', 'settings-layout', 'settings-phone', 'settings-design-reset'] },
  { id: 'calendar', group: 'Kalender & Planung', label: 'Kalender', icon: 'calendar', hint: 'Ansicht, Verhalten, Google & Outlook', sections: ['settings-calendar-experience', 'settings-calendars'] },
  { id: 'schedule', group: 'Kalender & Planung', label: 'Stundenplan', icon: 'clock', hint: 'Quartale, Wochenplan, Lernzeiten & Ferien', sections: ['settings-schedule', 'settings-planning', 'settings-freedays'] },
  { id: 'study', group: 'Lernen & Werkzeuge', label: 'Lernen', icon: 'focus', hint: 'Programme & Fokus-Timer', sections: ['settings-programs', 'settings-focus'] },
  { id: 'ai', group: 'Lernen & Werkzeuge', label: 'KI-Assistent', icon: 'sparkle', hint: 'Anbieter, Schlüssel, Claude & ChatGPT', sections: ['settings-ai', 'settings-connector'] },
  { id: 'notifications', group: 'Lernen & Werkzeuge', label: 'Benachrichtigungen', icon: 'bell', hint: 'Erinnerungen per E-Mail', sections: ['settings-email'] },
  { id: 'account', group: 'System', label: 'Konto', icon: 'user', hint: 'Name, E-Mail, Passwort & Löschen', sections: ['settings-account', 'settings-password', 'settings-devices', 'settings-account-delete'] },
  { id: 'data', group: 'System', label: 'Daten & Cloud', icon: 'database', hint: 'Cloud, Backup & Datensicherheit', sections: ['settings-cloud', 'settings-data', 'settings-safety', 'settings-reset'] },
  { id: 'widget', group: 'System', label: 'Desktop-App', icon: 'monitor', hint: 'Download für Windows', sections: ['settings-desktop-widgets'], href: '#/desktop' },
  { id: 'changelog', group: 'System', label: 'Was ist neu', icon: 'star', hint: 'Versionen von Webseite & Desktop-App', sections: ['settings-changelog'] },
];

export const SETTINGS_CATEGORY_IDS = SETTINGS_CATEGORIES.map((c) => c.id);

/** The category that holds an element id, e.g. "settings-schedule" -> "schedule". */
export function categoryForSection(sectionId) {
  return SETTINGS_CATEGORIES.find((c) => c.sections.includes(sectionId))?.id || null;
}

export function categoryHref(id) {
  const category = SETTINGS_CATEGORIES.find((c) => c.id === id);
  if (!category) return '#/settings';
  return category.href || (id === 'overview' ? '#/settings' : `#/settings/${id}`);
}
