<script>
  import { route, navigate, replacePath } from './lib/router.js';
  import { appState, widgetSnapshotSignature } from './lib/stores/app.js';
  import { startWidgetAutoSave, scheduleWidgetAutoSave, stopWidgetAutoSave } from './lib/services/widgetSnapshot.js';
  import { applyWidgetActions } from './lib/services/widgetActions.js';
  import Shell from './lib/components/Shell.svelte';
  import EmptyState from './lib/components/EmptyState.svelte';
  import { loadView, hasPendingUpdate } from './lib/services/appUpdate.js';

  // Automatic widget snapshot saving (M2): re-save when the snapshot-relevant
  // slices of the state change, or once a day so day-shifted deadlines refresh.
  $: if ($appState.settings?.widgetAutoSave) startWidgetAutoSave();
  $: if ($appState.settings?.widgetAutoSave) scheduleWidgetAutoSave($widgetSnapshotSignature);
  $: if (!$appState.settings?.widgetAutoSave) stopWidgetAutoSave();

  // Ticks sent back from the desktop widget: apply them, then drop the link
  // so a reload does not apply them again.
  $: if ($route.query?.['widget-check']) {
    applyWidgetActions($route.query['widget-check']);
    replacePath($route.path);
  }

  // One chunk per route keeps the first load small; the browser caches each
  // chunk after its first visit.
  const loaders = {
    today: () => import('./lib/views/Today.svelte'),
    homework: () => import('./lib/views/Homework.svelte'),
    modules: () => import('./lib/views/Modules.svelte'),
    module: () => import('./lib/views/ModuleDetail.svelte'),
    // Both routes share the split view; the view itself handles list vs. detail.
    notes: () => import('./lib/views/Notes.svelte'),
    note: () => import('./lib/views/Notes.svelte'),
    exams: () => import('./lib/views/Exams.svelte'),
    calendar: () => import('./lib/views/Calendar.svelte'),
    links: () => import('./lib/views/Links.svelte'),
    focus: () => import('./lib/views/Focus.svelte'),
    settings: () => import('./lib/views/Settings.svelte'),
    widget: () => import('./lib/views/DesktopWidget.svelte'),
    desktop: () => import('./lib/views/DesktopApp.svelte'),
    assistant: () => import('./lib/views/Assistant.svelte'),
    // Temporary token gallery: development only, never shipped to production.
    ...(import.meta.env.DEV ? { tokens: () => import('./lib/views/Tokens.svelte') } : {}),
  };

  let currentKey = null;
  let currentComponent = null;
  let loadError = false;
  let loadSeq = 0;

  // Preload Calendar and Today chunks quietly after first paint so workspace
  // switching is 0ms instant with zero blank loading frames.
  if (typeof window !== 'undefined') {
    const preload = () => {
      loaders.calendar?.().catch(() => {});
      loaders.today?.().catch(() => {});
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(preload, { timeout: 2000 });
    else setTimeout(preload, 800);
  }

  $: key = $route.name;
  $: if (key === 'tokens' && !import.meta.env.DEV) {
    currentComponent = null;
    navigate('/');
  } else if (key !== currentKey) {
    if (currentKey !== null && hasPendingUpdate()) {
      // A new version took over while this tab was open: load it on this page
      // switch, so we never ask for chunks of the old version.
      location.reload();
    } else {
      currentKey = key;
      loadError = false;
      const loader = loaders[key];
      if (!loader) {
        currentComponent = null;
      } else {
        const seq = ++loadSeq;
        loadView(loader)
          .then((mod) => {
            if (seq === loadSeq) currentComponent = mod.default;
          })
          .catch(() => {
            if (seq === loadSeq) {
              currentComponent = null;
              loadError = true;
            }
          });
      }
    }
  }
</script>

<Shell>
  {#if loadError}
    <EmptyState
      title="Ansicht nicht geladen"
      text="Prüfe deine Internetverbindung und lade die Seite neu."
      actionLabel="Neu laden"
      action={() => location.reload()}
    />
  {:else if currentComponent}
    <div class="view-enter">
      <svelte:component this={currentComponent} />
    </div>
  {:else if loaders[key]}
    <div class="route-loading" role="status" aria-live="polite" aria-busy="true">
      <span class="sr-only">Ansicht wird geladen</span>
    </div>
  {:else}
    <EmptyState
      title="Seite nicht gefunden"
      text="Dieser Ort existiert nicht."
      actionLabel="Zu Heute"
      action={() => navigate('/')}
    />
  {/if}
</Shell>

<style>
  .route-loading {
    min-height: 40vh;
  }
  .view-enter:has(:global(.cal-page)) {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }
</style>
