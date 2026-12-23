<script>
  /**
   * Settings › Daten: what protects the data and how to get it back.
   * Storage use, the safety copy, restore points, local files and a sync
   * check. Everything here reads; changes need a click.
   */
  import { onMount } from 'svelte';
  import { appState, restoreFromPoint } from '../stores/app.js';
  import { listRestorePoints, loadRestorePoint, deleteRestorePoint, RESTORE_REASONS } from '../services/restorePoints.js';
  import { readMirror, localDataBytes, LOCAL_LIMIT_BYTES } from '../services/mirror.js';
  import { attachmentOverview } from '../services/backup.js';
  import { deleteAttachment, getAttachment, formatBytes, isSafeInlineAttachmentType } from '../services/attachments.js';
  import { getSyncStatus, describeSyncStatus } from '../services/syncStatus.js';
  import { notePath, modulePath } from '../router.js';
  import { toast } from '../stores/toast.js';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  /** Loaded lazily so the cloud chunk stays out of the first paint. */
  let cloudModule = null;
  let cloudState = null;

  let estimate = null;
  let persisted = null;
  let mirror = null;
  let points = [];
  let files = [];
  let filesOpen = false;
  let confirmPoint = null;
  let checking = false;

  const fmtTime = (ms) => (ms ? new Intl.DateTimeFormat('de-CH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms)) : '—');

  $: localBytes = $appState && localDataBytes();
  $: localShare = localBytes / LOCAL_LIMIT_BYTES;
  $: counts = {
    Module: ($appState.modules || []).length,
    Notizen: ($appState.notes || []).length,
    Hausaufgaben: ($appState.homework || []).length,
    Prüfungen: ($appState.exams || []).length,
    Lernzeiten: ($appState.sessions || []).length,
    Lektionen: ($appState.lessons || []).length,
  };
  $: filesBytes = files.reduce((s, f) => s + (f.size || 0), 0);
  $: unused = files.filter((f) => !f.owner);
  $: syncStatus = cloudState ? getSyncStatus() : null;

  async function refresh() {
    try {
      estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
    } catch {
      estimate = null;
    }
    mirror = await readMirror();
    points = await listRestorePoints();
    files = await attachmentOverview();
  }

  onMount(() => {
    refresh();
    let unsub = () => {};
    import('../stores/cloud.js')
      .then((m) => {
        cloudModule = m;
        unsub = m.cloud.subscribe((c) => (cloudState = c));
      })
      .catch(() => {});
    return () => unsub();
  });

  async function askPersist() {
    try {
      persisted = await navigator.storage.persist();
      toast(persisted ? 'Der Browser behält die Daten jetzt dauerhaft.' : 'Der Browser hat das abgelehnt (oft erst nach häufiger Nutzung oder als installierte App möglich).');
    } catch {
      toast('Nicht möglich in diesem Browser.');
    }
  }

  async function restore(point) {
    try {
      const data = point.id === 'mirror' ? mirror.state : await loadRestorePoint(point.id);
      restoreFromPoint(data);
      toast('Wiederhergestellt. Der Stand davor ist ebenfalls gesichert.');
      confirmPoint = null;
      refresh();
    } catch (e) {
      toast(e?.message || 'Wiederherstellen fehlgeschlagen.');
    }
  }

  async function removePoint(point) {
    await deleteRestorePoint(point.id).catch(() => {});
    refresh();
  }

  async function openFile(f) {
    const record = await getAttachment(f.id);
    if (!record?.blob) return toast('Datei nicht gefunden.');
    const type = record.type || record.blob.type || '';
    const url = URL.createObjectURL(record.blob);
    if (isSafeInlineAttachmentType(type)) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = record.name || f.name || 'datei';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function removeUnused() {
    for (const f of unused) await deleteAttachment(f.id).catch(() => {});
    toast(`${unused.length} nicht verwendete ${unused.length === 1 ? 'Datei' : 'Dateien'} entfernt`);
    refresh();
  }

  async function checkSync() {
    if (!cloudModule) return;
    checking = true;
    try {
      await cloudModule.runSync({ reason: 'manual' });
      toast('Abgleich vollständig und geprüft.');
    } catch (e) {
      toast(e?.message || 'Abgleich fehlgeschlagen.');
    } finally {
      checking = false;
      refresh();
    }
  }

  function ownerHref(owner) {
    if (!owner) return null;
    return owner.kind === 'note' ? `#${notePath(owner.id)}` : `#${modulePath(owner.id)}`;
  }
</script>

<section class="card section" id="settings-safety" aria-labelledby="safety-title">
  <div class="section-title">
    <h2 id="safety-title">Datensicherheit</h2>
    <button class="btn btn-sm btn-ghost" type="button" on:click={refresh}><Icon name="refresh" size={14} /> Aktualisieren</button>
  </div>

  <div class="rows">
    <div class="row">
      <div class="text">
        <strong>Speicher in diesem Browser</strong>
        <p>
          Daten {formatBytes(localBytes)} von etwa {formatBytes(LOCAL_LIMIT_BYTES)}
          {#if estimate?.usage}· insgesamt {formatBytes(estimate.usage)} belegt{/if}
        </p>
        {#if localShare > 0.7}<p class="warn">Der Datenspeicher wird knapp. Sichere ein Backup mit Dateien und lösche, was du nicht mehr brauchst.</p>{/if}
      </div>
      {#if persisted === true}
        <span class="badge ok">dauerhaft</span>
      {:else if persisted === false}
        <button class="btn btn-sm" type="button" on:click={askPersist}>Dauerhaft speichern</button>
      {/if}
    </div>

    <div class="row">
      <div class="text">
        <strong>Sicherungskopie</strong>
        <p>Nach jedem Speichern legt Study Hub eine Kopie in einem zweiten Speicher des Browsers ab. {#if mirror}Zuletzt: {fmtTime(mirror.at)}.{:else}Noch keine.{/if}</p>
      </div>
      {#if mirror}<button class="btn btn-sm" type="button" on:click={() => (confirmPoint = { id: 'mirror', createdAt: mirror.at, reason: 'mirror' })}>Wiederherstellen</button>{/if}
    </div>

    <div class="row column">
      <div class="text">
        <strong>Wiederherstellungspunkte</strong>
        <p>Entstehen automatisch, bevor die Cloud, ein Import oder ein Zurücksetzen Daten auf diesem Gerät ersetzt. Die letzten fünf bleiben.</p>
      </div>
      {#if points.length}
        <ul class="points">
          {#each points as p (p.id)}
            <li>
              <span class="p-when">{fmtTime(p.createdAt)}</span>
              <span class="p-why">{RESTORE_REASONS[p.reason] || p.reason}</span>
              <span class="p-counts muted">{p.counts?.notes ?? 0} Notizen · {p.counts?.homework ?? 0} Hausaufgaben · {p.counts?.exams ?? 0} Prüfungen</span>
              <span class="p-actions">
                <button class="btn btn-xs" type="button" on:click={() => (confirmPoint = p)}>Wiederherstellen</button>
                <button class="icon-btn" type="button" aria-label="Punkt löschen" on:click={() => removePoint(p)}><Icon name="trash" size={13} /></button>
              </span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted small">Noch keine.</p>
      {/if}
    </div>

    <div class="row column">
      <div class="text">
        <strong>Dateien auf diesem Gerät</strong>
        <p>{files.length} {files.length === 1 ? 'Datei' : 'Dateien'}, {formatBytes(filesBytes)}. Nur im Backup «Mit Dateien» enthalten, nicht in der Cloud.</p>
      </div>
      <div class="btn-row">
        {#if files.length}<button class="btn btn-sm" type="button" aria-expanded={filesOpen} on:click={() => (filesOpen = !filesOpen)}>{filesOpen ? 'Liste schliessen' : 'Alle anzeigen'}</button>{/if}
        {#if unused.length}<button class="btn btn-sm btn-ghost" type="button" on:click={removeUnused}>{unused.length} nicht verwendete entfernen</button>{/if}
      </div>
      {#if filesOpen}
        <ul class="files">
          {#each files as f (f.id)}
            <li>
              <Icon name={f.type === 'application/pdf' ? 'file' : 'photo'} size={15} />
              <button class="link-like" type="button" on:click={() => openFile(f)}>{f.name}</button>
              <span class="muted small">{formatBytes(f.size)}</span>
              {#if f.owner}
                <a class="small" href={ownerHref(f.owner)}>{f.owner.kind === 'note' ? 'Notiz' : 'Modul'}: {f.owner.title}</a>
              {:else}
                <span class="small warn">nicht mehr verwendet</span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <div class="row column">
      <div class="text">
        <strong>Sync-Diagnose</strong>
        {#if !cloudState?.configured}
          <p>Cloud-Sync ist nicht eingerichtet. Alles bleibt auf diesem Gerät.</p>
        {:else if !cloudState.session}
          <p>Nicht angemeldet. Alles bleibt auf diesem Gerät.</p>
        {:else}
          <p>{describeSyncStatus(syncStatus).find((l) => l.startsWith('Letzter Versuch')) || describeSyncStatus(syncStatus).find((l) => l.startsWith('Noch nie synchronisiert')) || (cloudState.syncing ? 'Gleicht gerade ab …' : 'Angemeldet und abgeglichen.')}</p>
        {/if}
      </div>
      {#if cloudState?.session}
        <dl class="diag">
          <dt>Konto</dt><dd>{cloudState.email || '—'}</dd>
          <dt>Verbindung</dt><dd>{cloudState.online ? 'online' : 'offline'}{cloudState.syncPending ? ' · Abgleich ausstehend' : ''}</dd>
          <dt>Letzter Upload</dt><dd>{fmtTime(syncStatus?.lastUploadAt)}</dd>
          <dt>Letzter Download</dt><dd>{fmtTime(syncStatus?.lastDownloadAt)}</dd>
          <dt>Ungesicherte Änderungen</dt><dd>{$appState.settings?.changeCount || 0}</dd>
          {#if cloudState.lastMerge}
            <dt>Letzter Abgleich</dt>
            <dd>
              {fmtTime(cloudState.lastMerge.at)}{cloudState.lastMerge.overwritten ? ` · ${cloudState.lastMerge.overwritten} Einträge kamen neuer aus der Cloud` : ''}
            </dd>
            <dt>Cloud-Schema</dt>
            <dd>{cloudState.lastMerge.level >= 3 ? 'aktuell' : cloudState.lastMerge.level === 2 ? 'fast aktuell: Stundenplan-Zeiträume und Lehrpersonen bleiben auf diesem Gerät, bis die Migration eingespielt ist' : 'älter: Lernzeiten, neue Felder und der Live-Timer bleiben auf diesem Gerät, bis die Migration eingespielt ist'}</dd>
          {/if}
          {#if cloudState.lastError}<dt>Fehler</dt><dd class="warn">{cloudState.lastError.message}{cloudState.lastError.action ? ` ${cloudState.lastError.action}` : ''}</dd>{/if}
        </dl>
        <div class="btn-row"><button class="btn btn-sm" type="button" disabled={checking || cloudState.syncing} on:click={checkSync}><Icon name="refresh" size={14} /> {checking ? 'Prüft …' : 'Jetzt abgleichen und prüfen'}</button></div>
      {/if}
      <p class="muted small">Auf diesem Gerät: {Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(' · ')}</p>
    </div>
  </div>
</section>

<Modal open={!!confirmPoint} title="Wiederherstellen?" on:close={() => (confirmPoint = null)}>
  {#if confirmPoint}
    <p>Die Daten auf diesem Gerät werden durch den Stand vom <strong>{fmtTime(confirmPoint.createdAt)}</strong> ersetzt. Der jetzige Stand wird vorher als Wiederherstellungspunkt gesichert. Dateien (PDFs, Fotos) bleiben unverändert.</p>
  {/if}
  <svelte:fragment slot="footer">
    <button class="btn btn-ghost" type="button" on:click={() => (confirmPoint = null)}>Abbrechen</button>
    <button class="btn btn-primary" type="button" on:click={() => restore(confirmPoint)}>Wiederherstellen</button>
  </svelte:fragment>
</Modal>

<style>
  /* Same card layout as the other settings sections (Settings' styles are scoped). */
  .section {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(17px, 2.8vw, 26px);
    scroll-margin-top: 110px;
  }
  .section-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
    margin-bottom: 2px;
  }
  .section-title h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--ink);
  }
  /* The refresh button sits flush right and does not make the title row taller. */
  .section-title .btn {
    margin: -6px -12px -6px 0;
  }
  .muted.small {
    margin: 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .rows {
    display: flex;
    flex-direction: column;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding: 12px 0;
    border-top: 1px solid var(--rule);
  }
  .row:first-child {
    border-top: 0;
    padding-top: 0;
  }
  .row:last-child {
    padding-bottom: 0;
  }
  .row.column {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
  }
  .text strong {
    font-size: var(--text-sm);
  }
  .text p {
    margin: 2px 0 0;
    color: var(--ink-3);
    font-size: var(--text-xs);
  }
  .warn,
  .text p.warn {
    color: var(--warn);
  }
  .badge {
    padding: 2px 10px;
    border-radius: 999px;
    font-size: var(--text-xs);
  }
  .badge.ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .points,
  .files {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .points li {
    display: grid;
    grid-template-columns: 150px 1fr auto;
    grid-template-areas: 'when why actions' 'when counts actions';
    gap: 0 var(--space-3);
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid var(--rule);
    font-size: var(--text-sm);
  }
  .p-when {
    grid-area: when;
    font-size: var(--text-xs);
    color: var(--ink-2);
  }
  .p-why {
    grid-area: why;
  }
  .p-counts {
    grid-area: counts;
    font-size: var(--text-xs);
  }
  .p-actions {
    grid-area: actions;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .files li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    padding: 6px 0;
    border-bottom: 1px solid var(--rule);
  }
  .link-like {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
    text-align: left;
  }
  .btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .diag {
    display: grid;
    grid-template-columns: 180px 1fr;
    gap: 4px 12px;
    margin: 0;
    font-size: var(--text-xs);
  }
  .diag dt {
    color: var(--ink-3);
  }
  .diag dd {
    margin: 0;
  }
  .icon-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: var(--radius-1);
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
  }
  .icon-btn:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }
  @media (max-width: 560px) {
    .points li {
      grid-template-columns: 1fr auto;
      grid-template-areas: 'when actions' 'why actions' 'counts actions';
    }
    .diag {
      grid-template-columns: 1fr;
    }
  }
</style>
