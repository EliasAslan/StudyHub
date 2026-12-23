/**
 * The settings categories: one page each, reached from the settings sidebar.
 * Pure data, shared by the router, the sidebar and the search index.
 *
 * `sections` lists the element ids a category holds, so old links like
 * `#/settings?section=settings-schedule` still land in the right place.
 */
export const SETTINGS_CATEGORIES = [
  { id: 'overview', label: 'Übersicht', icon: 'overview', hint: 'Status auf einen Blick', sections: ['settings-overview'] },
  { id: 'appearance', label: 'Darstellung', icon: 'palette', hint: 'Look, Thema, Farbe, Layout', sections: ['settings-theme', 'settings-layout', 'settings-phone', 'settings-design-reset'] },
  { id: 'study', label: 'Lernen', icon: 'focus', hint: 'Programme, Fokus, Pomodoro', sections: ['settings-programs', 'settings-focus'] },
  { id: 'schedule', label: 'Stundenplan & Kalender', icon: 'calendar', hint: 'Ansicht, Lektionen, Ferien, andere Kalender', sections: ['settings-calendar-experience', 'settings-schedule', 'settings-planning', 'settings-freedays', 'settings-calendars'] },
  { id: 'notifications', label: 'Benachrichtigungen', icon: 'bell', hint: 'Erinnerungen per E-Mail', sections: ['settings-email'] },
  { id: 'widget', label: 'Desktop-App', icon: 'monitor', hint: 'Download für Windows', sections: ['settings-desktop-widgets'], href: '#/desktop' },
  { id: 'ai', label: 'KI-Assistent', icon: 'sparkle', hint: 'Anbieter, Modell, Schlüssel', sections: ['settings-ai'] },
  { id: 'data', label: 'Daten & Konto', icon: 'database', hint: 'Cloud, Backup, Zurücksetzen', sections: ['settings-cloud', 'settings-data', 'settings-safety', 'settings-reset'] },
  { id: 'changelog', label: 'Was ist neu', icon: 'star', hint: 'Versionen von Webseite und Desktop-App', sections: ['settings-changelog'] },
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
