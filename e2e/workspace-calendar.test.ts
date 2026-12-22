import { test, expect } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function seedApp(page, extra = {}) {
  const key = todayKey();
  const state = {
    version: 3,
    programs: [{ id: 'p1', name: 'EMVs', code: 'EMVs', accent: '#1d5fd6' }],
    modules: [{ id: 'm1', programId: 'p1', code: 'MAT', title: 'Mathematik', accent: '#1d5fd6', order: 0 }],
    homework: [
      { id: 'hw1', moduleId: 'm1', title: 'Analysis Blatt 4', dueDate: key, done: false, estimateMinutes: 45 },
    ],
    exams: [
      { id: 'ex1', moduleId: 'm1', title: 'Mathe Prüfung', date: key, time: '10:00', durationMinutes: 60 },
    ],
    sessions: [
      { id: 'se1', moduleId: 'm1', title: 'Lernblock Analysis', date: key, start: '14:00', minutes: 60, status: 'planned' },
    ],
    lessons: [
      { id: 'l1', moduleId: 'm1', dayOfWeek: new Date().getDay() || 7, start: '08:15', end: '09:45', room: 'B204' },
    ],
    notes: [],
    links: [],
    checklist: [],
    settings: { theme: 'light', accent: 'blue', currentProgramId: 'p1', dayStartsAt: '08:00', dayEndsAt: '18:00' },
    ...extra,
  };
  await page.addInitScript((serialized) => {
    localStorage.setItem('studyhub_v1', serialized);
  }, JSON.stringify(state));
}

test.describe('Workspace Transformation & Spatial Calendar', () => {
  test.use({ viewport: { width: 1366, height: 860 } });

  test('switches between Study and Calendar workspaces while preserving route & dedicated sidebars', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await seedApp(page);

    await page.goto(`${BASE_URL}/#/homework`);
    await expect(page.locator('#app-sidebar')).toHaveAttribute('aria-label', 'Hauptnavigation');

    // Switch to Calendar workspace via Workspace Switcher
    await page.getByRole('navigation', { name: 'Workspace wechseln' }).getByRole('link', { name: 'Kalender' }).click();
    await expect(page).toHaveURL(/#\/calendar$/);

    // Dedicated Calendar workspace sidebar replaces Study sidebar (clean: Mini Calendar, Categories, Upcoming)
    const calSidebar = page.getByRole('complementary', { name: 'Kalender-Workspace-Navigation' });
    await expect(calSidebar).toBeVisible();
    await expect(calSidebar.getByRole('switch', { name: 'Prüfungen' })).toBeVisible();

    // Scale switcher lives cleanly in the top bar
    const scaleGroup = page.getByRole('group', { name: 'Kalender-Skala' });
    await expect(scaleGroup.getByRole('button', { name: 'Jahr' })).toBeVisible();
    await expect(scaleGroup.getByRole('button', { name: 'Monat' })).toBeVisible();
    await expect(scaleGroup.getByRole('button', { name: 'Woche' })).toBeVisible();
    await expect(scaleGroup.getByRole('button', { name: 'Tag' })).toBeVisible();

    // Switch back to Study via Alt+1 -> returns to remembered /homework route!
    await page.keyboard.press('Alt+1');
    await expect(page).toHaveURL(/#\/homework$/);
    await expect(page.locator('#app-sidebar')).toHaveAttribute('aria-label', 'Hauptnavigation');
    expect(errors).toEqual([]);
  });

  test('navigates all four spatial scales (Jahr -> Monat -> Woche -> Tag) and preserves vertical scroll', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await seedApp(page);

    await page.goto(`${BASE_URL}/#/calendar`);
    const calSidebar = page.getByRole('complementary', { name: 'Kalender-Workspace-Navigation' });
    const scaleGroup = page.getByRole('group', { name: 'Kalender-Skala' });

    // Week view default: verify 60px/hr timeline is vertically scrollable and shows seeded session & exam
    await expect(page.locator('.tl-scroll')).toBeVisible();
    await expect(page.locator('.ev-block', { hasText: 'Lernblock Analysis' })).toBeVisible();
    await expect(page.locator('.ev-block', { hasText: 'Mathe Prüfung' })).toBeVisible();

    // The short study day fits the window; the whole day is long enough to scroll
    await page.getByRole('button', { name: /^24 h/ }).click();
    await expect(page.locator('.hour-label')).toHaveCount(25);
    await page.waitForTimeout(100);

    // Verify normal vertical scroll scrolls the timeline rather than shifting periods
    const beforePeriod = await page.locator('.period-title').innerText();
    const scrollBefore = await page.locator('.tl-scroll').evaluate((el) => el.scrollTop);
    await page.locator('.tl-scroll').hover();
    await page.mouse.wheel(0, 180);
    await page.waitForTimeout(120);
    const scrollAfter = await page.locator('.tl-scroll').evaluate((el) => el.scrollTop);
    const afterPeriod = await page.locator('.period-title').innerText();
    expect(scrollAfter).toBeGreaterThan(scrollBefore);
    expect(afterPeriod).toBe(beforePeriod);

    // Switch to Year view -> verify 12 month cards render
    await scaleGroup.getByRole('button', { name: 'Jahr' }).click();
    await expect(page.locator('.stage-layer.active .year-grid .month-card')).toHaveCount(12);

    // Click current month header -> transitions to Month view
    await page.locator('.stage-layer.active .year-grid .month-card').nth(new Date().getMonth()).locator('.month-head').click();
    await expect(page.locator('.stage-layer.active .sp-month-grid')).toBeVisible();

    // Click first visible week number rail -> expands to Week view
    await page.locator('.stage-layer.active .sp-month-grid .week-row:not(.buffer-row) .wk-num').first().click();
    await expect(page.locator('.stage-layer.active .tl-scroll')).toBeVisible();

    // Jump back to Today and switch to Day view -> verify companion day panel and homework checklist
    await page.locator('.ws-bar .today-btn').click();
    await scaleGroup.getByRole('button', { name: 'Tag' }).click();
    await expect(page.locator('.stage-layer.active .day-companion')).toBeVisible();
    await expect(page.locator('.stage-layer.active .day-companion', { hasText: 'Analysis Blatt 4' })).toBeVisible();

    // Category filter toggle hides exams live
    await calSidebar.getByRole('switch', { name: 'Prüfungen' }).click();
    await expect(page.locator('.ev-block.exam')).toHaveCount(0);
    await calSidebar.getByRole('switch', { name: 'Prüfungen' }).click();
    await expect(page.locator('.ev-block.exam')).toHaveCount(1);

    // Click an empty afternoon slot in Day timeline -> QuickAdd opens right beside the click (NOT shifted +264px!)
    const scrollBox = await page.locator('.stage-layer.active .tl-scroll').boundingBox();
    expect(scrollBox).not.toBeNull();
    const clickX = Math.round(scrollBox!.x + 120);
    const clickY = Math.round(scrollBox!.y + Math.min(360, scrollBox!.height - 60));
    await page.mouse.click(clickX, clickY);
    const quickDialog = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await expect(quickDialog).toBeVisible();
    const qBox = await quickDialog.boundingBox();
    expect(qBox).not.toBeNull();
    // Must appear right next to clickX (either to the right at clickX+14 or flipped left), never shifted +264px
    const distFromClick = Math.min(Math.abs(qBox!.x - (clickX + 14)), Math.abs(qBox!.x + qBox!.width - (clickX - 14)));
    expect(distFromClick).toBeLessThan(30);
    // Clicking empty calendar space outside QuickAdd must cleanly dismiss it (NOT spawn a new QuickAdd!)
    await page.mouse.click(Math.round(scrollBox!.x + 70), Math.round(scrollBox!.y + 80));
    await expect(quickDialog).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('Calendar experience setting toggles cleanly between Workspace and Classic without data loss', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await seedApp(page);

    await page.goto(`${BASE_URL}/#/settings/schedule`);
    const expSection = page.locator('#settings-calendar-experience');
    await expect(expSection).toBeVisible();
    await expect(expSection.getByRole('button', { name: /Workspace/ })).toHaveAttribute('aria-pressed', 'true');

    // Switch to Classic
    await expSection.getByRole('button', { name: /Klassisch/ }).click();
    await expect(expSection.getByRole('button', { name: /Klassisch/ })).toHaveAttribute('aria-pressed', 'true');

    // Visit Calendar -> renders Classic calendar with Study sidebar and same seeded data
    await page.goto(`${BASE_URL}/#/calendar`);
    await expect(page.locator('#app-sidebar')).toHaveAttribute('aria-label', 'Hauptnavigation');
    await expect(page.locator('.planner')).toBeVisible();
    await expect(page.locator('.planner', { hasText: 'Lernblock Analysis' })).toBeVisible();

    // Switch back to Workspace -> same seeded data still intact
    await page.goto(`${BASE_URL}/#/settings/schedule`);
    await page.locator('#settings-calendar-experience').getByRole('button', { name: /Workspace/ }).click();
    await page.goto(`${BASE_URL}/#/calendar`);
    await expect(page.getByRole('complementary', { name: 'Kalender-Workspace-Navigation' })).toBeVisible();
    await expect(page.locator('.ev-block', { hasText: 'Lernblock Analysis' })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
