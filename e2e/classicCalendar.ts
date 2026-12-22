import type { Page } from '@playwright/test';

/**
 * These specs describe the classic calendar («Bisheriger Kalender»), which stays
 * available next to the workspace calendar. A spec for the workspace calendar
 * is in v2-16-workspace-interactions.test.ts and workspace-calendar.test.ts.
 */
export async function useClassicCalendar(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('studyhub_calendar_experience')) {
      localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: 'classic', migrated: true }));
    }
  });
}
