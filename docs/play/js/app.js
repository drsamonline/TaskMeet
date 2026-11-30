(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const modal = $('#modal');
  const panel = $('#modalPanel');
  // Renamed from 'daydoc-preview-v2' when this became TaskMeet. The old key is still
  // read on first load and still written, so a tab running the previous build (or a
  // bookmark of it) never loses the vault.
  const STORAGE_KEY = 'taskmeet-vault-v1';
  const STAGING_KEY = 'taskmeet-vault-staging';
  const LEGACY_STORAGE_KEY = 'daydoc-preview-v2';
  let toastTimer;
  let reminderTimer;
  let previousFocus = null;
  let searchIndex = null;
  let dragTaskId = null;
  // Encryption state: the passphrase-derived key lives in memory for this tab only.
  let vaultKey = null;          // the passphrase, held in memory while unlocked
  let vaultLocked = false;      // true until an encrypted vault is opened
  let undo = null;
  // The lock screen is the only thing on the page while an encrypted vault is closed.
  function showLockScreen() {
    vaultLocked = true;
    document.body.classList.add('vault-locked');
    const panel = $('#lockScreen');
    if (panel) panel.hidden = false;
    const field = $('#lockPassphrase');
    field?.focus();
    $('#unlockVault')?.addEventListener('click', async () => {
      const passphrase = $('#lockPassphrase').value;
      const message = $('#lockMessage');
      if (!passphrase) {
        if (message) message.textContent = 'Enter the passphrase.';
        return;
      }
      const button = $('#unlockVault');
      if (button) { button.disabled = true; button.textContent = 'Opening…'; }
      try {
        const plaintext = await window.TaskMeetCrypto.decrypt(encryptedText, passphrase);
        const unsealed = window.TaskMeetVault.unseal(plaintext);
        if (!unsealed.vault) throw new Error('The vault opened but could not be read.');
        vaultKey = passphrase;
        vaultLocked = false;
        state = { ...initialState, ...unsealed.vault };
        document.body.classList.remove('vault-locked');
        if (panel) panel.hidden = true;
        lastSavedPayload = null;
        save();
        applyPersonalization();
        paintIcons();
        renderStats();
        renderDecisionList();
        renderWaitingBoard();
        renderTasks();
        renderRadar();
        renderNotificationBadge();
        notify('Vault unlocked for this tab.');
      } catch (error) {
        if (message) message.textContent = error.name === 'WrongPassphrase' ? 'That passphrase does not open this vault.' : (error.message || 'Could not open the vault.');
        if (button) { button.disabled = false; button.textContent = 'Unlock'; }
      }
    });
    $('#lockPassphrase')?.addEventListener('keydown', event => {
      if (event.key === 'Enter') $('#unlockVault')?.click();
    });
  }

  let storageErrorShown = false;
  // What this tab last wrote, to tell ours from theirs. Seeded from the loaded state so
  // an untouched tab counts as clean rather than as having unsaved changes.
  let lastSavedPayload = null;
  // Blobs whose metadata was removed but whose record is still undoable.
  const pendingBlobDeletes = new Map();
  const storyObjectUrls = new Set();

  const initialState = {
    decisions: [
      ['DR-0018', 'Use Okta for SSO', 'Accepted', 'Mar 10, 2026', 'Product sync', 'Meets security review and gives us room to scale.'],
      ['DR-0017', 'Keep the weekly release cadence', 'Accepted', 'Mar 6, 2026', 'Team retro', 'Ship smaller changes every Thursday; reserve Friday for feedback and fixes.'],
      ['DR-0016', 'Move onboarding to a guided checklist', 'Proposed', 'Mar 5, 2026', 'Onboarding review', 'Pilot a lighter first-run checklist with five new accounts.'],
      ['DR-0015', 'Retire the legacy status page', 'Superseded', 'Feb 28, 2026', 'Platform meeting', 'Replace the legacy status page with the hosted incident page.']
    ],
    tasks: [
      { id: 'sample-task-1', text: 'Send security review notes to Maya', context: 'Product sync · due today', done: false },
      { id: 'sample-task-2', text: 'Confirm trial cohort with customer success', context: 'Onboarding experiment · tomorrow', done: false },
      { id: 'sample-task-3', text: 'Review the support handoff draft', context: 'Support process · Friday', done: false }
    ],
    inbox: [],
    reminders: [],
    meetingTemplates: [
      { name: 'Weekly sync', body: '## Updates\n\n## Decisions\n\n## Action items\n- Owner:  · Due: \n\n## Open questions\n' },
      { name: 'Project check-in', body: '## Progress\n\n## Risks or blockers\n\n## Decisions needed\n\n## Next steps\n- Owner:  · Due: \n' }
    ],
    plan: '',
    notificationsEnabled: false
  };
  // Which key the vault came from is a data-safety decision, so it lives in
  // js/vault.js where it has tests, not inline here.
  const vaultRead = window.TaskMeetVault
    ? window.TaskMeetVault.read(localStorage, STORAGE_KEY, LEGACY_STORAGE_KEY)
    : { raw: {}, fromLegacy: false };
  // An encrypted payload is detected before the vault is parsed: there is nothing to
  // read until the passphrase is given.
  let encryptedText = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (window.TaskMeetCrypto?.isEnvelope(raw)) encryptedText = raw;
  } catch (_) { /* An unreadable store is handled by the vault reader. */ }

  let state;
  let migration = { changed: false, from: null, to: null, ahead: false };
  let vaultDamage = '';
  try {
    const merged = { ...initialState, ...vaultRead.raw };
    if (window.TaskMeetVault?.migrate) {
      const result = window.TaskMeetVault.migrate(merged);
      state = result.vault;
      migration = result;
    } else {
      state = merged;
    }
  } catch (_) {
    state = { ...initialState };
  }

  state.decisions = Array.isArray(state.decisions) ? state.decisions.filter(item => Array.isArray(item) && item.length >= 6) : [...initialState.decisions];
  state.inbox = (Array.isArray(state.inbox) ? state.inbox : []).filter(item => item && typeof item === 'object').map((item, index) => ({ ...item, id: item.id || `note-${Date.now()}-${index}` }));
  state.tasks = (Array.isArray(state.tasks) ? state.tasks : []).filter(task => task && typeof task === 'object').map((task, index) => ({ ...task, id: task.id || `task-${Date.now()}-${index}` }));
  state.reminders = Array.isArray(state.reminders) ? state.reminders.filter(item => item && typeof item === 'object') : [];
  state.meetingTemplates = Array.isArray(state.meetingTemplates) ? state.meetingTemplates.filter(item => item && typeof item.name === 'string' && typeof item.body === 'string') : [...initialState.meetingTemplates];
  state.storyMedia = (Array.isArray(state.storyMedia) ? state.storyMedia : [])
    .filter(item => item && typeof item === 'object' && item.id != null)
    .map(item => ({
      ...item,
      id: String(item.id),
      name: typeof item.name === 'string' ? item.name : 'Attachment',
      size: Number.isFinite(Number(item.size)) ? Math.max(0, Number(item.size)) : 0,
      originalSize: Number.isFinite(Number(item.originalSize)) ? Math.max(0, Number(item.originalSize)) : 0
    }));
  state.profileName = typeof state.profileName === 'string' ? state.profileName : 'Alex Lee';
  // Use a fresh onboarding flag so older saved previews still get the welcome tour.
  state.welcomeGuideSeen = state.welcomeGuideSeen === true;
  // A concise set of genuinely different looks; older saved choices map to the closest style.
  // The theme set lives in js/themes.js: six themes, with every retired id mapped to
  // the survivor that reads closest.
  const THEME_CATALOG = window.TaskMeetThemes
    ? window.TaskMeetThemes.catalog
    : [['garden', '❀', 'Garden', 'Sage, calm, and natural', ['#176b55', '#d8eadf', '#f4f8f3']]];
  const THEME_ALIASES = window.TaskMeetThemes ? window.TaskMeetThemes.aliases : {};
  const availableThemes = THEME_CATALOG.map(([id]) => id);
  state.mood = window.TaskMeetThemes ? window.TaskMeetThemes.resolve(state.mood) : 'garden';
  state.features = { decisions: true, tasks: true, story: true, attachments: true, reminders: true, ...(state.features || {}) };

  if (window.TaskMeetUndo) {
    undo = window.TaskMeetUndo.create({
      limit: 25,
      capture: () => JSON.stringify(state),
      restore: data => applySnapshot(data)
    });
  }

  lastSavedPayload = window.TaskMeetVault?.seal ? window.TaskMeetVault.seal(state) : JSON.stringify(state);

  function save() {
    searchIndex = null; // the vault changed; rebuilt lazily on the next query
    renderStats();
    renderDecisionList();
    renderWaitingBoard();
    try {
      state.schemaVersion = window.TaskMeetVault?.SCHEMA || 2;
      if (vaultLocked) {
        // Nothing may write over an encrypted vault this tab has not opened.
        return;
      }
      const sealed = window.TaskMeetVault?.seal ? window.TaskMeetVault.seal(state) : JSON.stringify(state);
      if (vaultKey && window.TaskMeetCrypto) {
        // Encryption is asynchronous and save() is called from everywhere, so the
        // newest plaintext waits in a staging key for the few milliseconds the
        // ciphertext takes, then the staging copy is removed. If the tab dies inside
        // that window the staging copy is still there and the next boot offers it back.
        localStorage.setItem(STAGING_KEY, sealed);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        window.TaskMeetCrypto.encrypt(sealed, vaultKey).then(payload => {
          localStorage.setItem(STORAGE_KEY, payload);
          localStorage.removeItem(STAGING_KEY);
          lastSavedPayload = payload;
        }).catch(() => {
          notify('Could not encrypt this change. The plaintext copy is in taskmeet-vault-staging.');
        });
        return;
      }
      const payload = sealed;
      localStorage.setItem(STORAGE_KEY, payload);
      localStorage.setItem(LEGACY_STORAGE_KEY, payload);
      lastSavedPayload = payload;
    } catch (error) {
      handleStorageError(error);
    }
    scheduleReminderCheck();
  }

  const isQuotaError = error => (window.TaskMeetFormat ? window.TaskMeetFormat.isQuotaError(error) : false);

  async function storageEstimate() {
    try {
      if (!navigator.storage?.estimate) return null;
      const { usage, quota } = await navigator.storage.estimate();
      if (!Number.isFinite(usage) || !Number.isFinite(quota) || quota <= 0) return null;
      return { usage, quota, percent: Math.round((usage / quota) * 100) };
    } catch (_) {
      return null;
    }
  }

  // A full disk used to produce one toast and lose the write. Now it says how
  // full the disk is and offers the two things that actually help: take a copy
  // out, or free the space the attachments are holding.
  async function handleStorageError(error) {
    if (!isQuotaError(error)) {
      notify('Could not save locally. Check this browser’s storage settings.');
      return;
    }
    if (storageErrorShown) {
      notify('Still out of space. Export a backup, then remove attachments.');
      return;
    }
    storageErrorShown = true;
    const estimate = await storageEstimate();
    const media = state.storyMedia || [];
    const mediaBytes = media.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
    openModal('This browser is out of space', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">The change you just made could not be saved. Nothing already saved was lost.</p><div class="mt-3 rounded-xl border border-[var(--color-line)] p-3 text-[11px]"><div class="flex justify-between"><span class="on-accent-soft">Stored by this app</span><strong>${estimate ? formatBytes(estimate.usage) : 'Unknown'}</strong></div>${estimate ? `<div class="mt-1 flex justify-between"><span class="on-accent-soft">Browser allowance</span><strong>${formatBytes(estimate.quota)} · ${estimate.percent}% used</strong></div>` : ''}<div class="mt-1 flex justify-between"><span class="on-accent-soft">Attachments</span><strong>${media.length} file${media.length === 1 ? '' : 's'} · ${formatBytes(mediaBytes)}</strong></div></div><p class="mt-3 text-[11px] on-accent-soft">Export a backup first — it is the only copy that survives clearing site data.</p><div class="flex flex-wrap gap-2"><button id="storageExportBackup" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Download backup</button>${media.length ? '<button id="storagePrune" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-danger)]">Remove attachments</button>' : ''}<button id="storageDismiss" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Not now</button></div>`);
    $('#storageExportBackup').onclick = () => { downloadVaultBackup(); storageErrorShown = false; closeModal(); };
    $('#storageDismiss').onclick = () => { storageErrorShown = false; closeModal(); };
    const prune = $('#storagePrune');
    if (prune) prune.onclick = async () => {
      remember('Attachments removed to free space');
      const ids = media.map(item => item.id);
      state.storyMedia = [];
      await Promise.all(ids.map(id => deleteStoryMedia(id).catch(() => {})));
      save();
      storageErrorShown = false;
      closeModal();
      renderStoryMedia();
      renderStoryPreview();
      notify(`${ids.length} attachment${ids.length === 1 ? '' : 's'} removed. Undo restores the entries, not the files.`);
    };
  }

  function remember(label) {
    if (undo) undo.snapshot(label);
  }

  function applySnapshot(data) {
    try {
      state = JSON.parse(data);
    } catch (_) {
      notify('Could not restore the previous state.');
      return;
    }
    // A restored attachment is back in the list, so its file must not be deleted.
    pendingBlobDeletes.forEach(timer => window.clearTimeout(timer));
    pendingBlobDeletes.clear();
    save();
    const view = $('#crumb')?.textContent?.trim() || 'Today';
    bindView(['Today', 'Decisions', 'Inbox', 'Story', 'Search', 'Settings'].includes(view) ? view : 'Today');
    renderTasks();
    renderRadar();
    renderDecisionConnection();
    renderNotificationBadge();
  }

  // Two tabs, both changed. The merge is a union by id with this tab winning, so it
  // cannot delete anything; the dialog says what it would add before it runs.
  function offerMerge(theirs) {
    const summary = vault => (window.TaskMeetFormat ? window.TaskMeetFormat.summarise(vault) : { decisions: 0, notes: 0, tasks: 0, reminders: 0, attachments: 0 });
    const mine = summary(state);
    const other = summary(theirs);
    const preview = window.TaskMeetVault?.mergeVaults ? window.TaskMeetVault.mergeVaults(state, theirs) : null;
    const row = (label, a, b) => `<tr><td class="py-1 pr-3">${label}</td><td class="py-1 pr-3 text-right font-mono">${a}</td><td class="py-1 text-right font-mono">${b}</td></tr>`;
    openModal('This vault changed in another tab', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">Both copies have changes. A merge adds what the other tab has and keeps yours where they disagree; nothing is deleted.</p><table class="mt-3 w-full text-[11px]"><thead><tr class="on-accent-soft text-[9px] uppercase tracking-wider"><th class="text-left py-1 pr-3">Record</th><th class="text-right py-1 pr-3">This tab</th><th class="text-right py-1">Other tab</th></tr></thead><tbody>${row('Decisions', mine.decisions, other.decisions)}${row('Notes', mine.notes, other.notes)}${row('Follow-ups', mine.tasks, other.tasks)}${row('Reminders', mine.reminders, other.reminders)}</tbody></table>${preview ? `<p class="mt-3 text-[10px] on-accent-soft">Merging would add ${preview.added} record${preview.added === 1 ? '' : 's'}.</p>` : ''}<div class="mt-4 flex flex-wrap justify-end gap-2"><button id="mergeKeepMine" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Keep this tab</button><button id="mergeTakeTheirs" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Take the other tab</button><button id="mergeBoth" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Merge both</button></div>`);
    $('#mergeKeepMine').onclick = () => { closeModal(); notify('Kept this tab. The other tab still has its own copy.'); };
    $('#mergeTakeTheirs').onclick = () => {
      closeModal();
      try {
        state = JSON.parse(JSON.stringify(theirs));
        lastSavedPayload = null;
        searchIndex = null;
        save();
        const view = $('#crumb')?.textContent?.trim() || 'Today';
        bindView(['Today', 'Decisions', 'Inbox', 'Story', 'Search', 'Settings'].includes(view) ? view : 'Today');
        renderTasks(); renderStats(); renderDecisionList(); renderRadar(); renderNotificationBadge();
        notify('Took the other tab’s vault.');
      } catch (_) {
        notify('That vault could not be read.');
      }
    };
    $('#mergeBoth').onclick = () => {
      closeModal();
      if (!preview) { notify('Nothing to merge.'); return; }
      remember('Merged another tab');
      state = preview.vault;
      lastSavedPayload = null;
      searchIndex = null;
      save();
      const view = $('#crumb')?.textContent?.trim() || 'Today';
      bindView(['Today', 'Decisions', 'Inbox', 'Story', 'Search', 'Settings'].includes(view) ? view : 'Today');
      renderTasks(); renderStats(); renderDecisionList(); renderRadar(); renderNotificationBadge();
      notify(`Merged: ${preview.added} record${preview.added === 1 ? '' : 's'} added.`, { action: 'Undo', onAction: applyUndo });
    };
  }

  function applyUndo() {
    if (!undo || !undo.size()) {
      notify('Nothing to undo.');
      return;
    }
    const label = undo.undo();
    if (label) notify(`Undone: ${label.toLowerCase()}.`);
  }

  async function ensureJSZip() {
    if (window.JSZip) return window.JSZip;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('js/vendor/jszip.min.js', document.baseURI).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error('ZIP support could not be loaded from this device.'));
      document.head.append(script);
    });
    return window.JSZip;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function vaultBackupPayload() {
    return { format: 'taskmeet-vault', version: 1, exportedAt: new Date().toISOString(), data: state };
  }

  // ---- moving the vault to another device ------------------------------------
  // P1, the manual shape: one encrypted file, carried by whatever you already use to
  // move files (your own Drive, a USB stick, a message to yourself). Nothing runs in
  // the background and no cloud account is connected.
  async function exportEncryptedVault() {
    const passphrase = prompt('Passphrase for the exported file.\n\nYou will need it on the other device, and it is not stored anywhere.');
    if (passphrase === null) return;
    if (passphrase.length < 8) { notify('Use at least eight characters for the export passphrase.'); return; }
    const payload = JSON.stringify({
      format: 'taskmeet-vault-transfer',
      version: 1,
      exportedAt: new Date().toISOString(),
      vault: window.TaskMeetVault.seal(state)
    });
    const envelope = await window.TaskMeetCrypto.encrypt(payload, passphrase);
    const blob = new Blob([envelope], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `taskmeet-${new Date().toISOString().slice(0, 10)}.tmvault`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    notify('Exported. Carry that file to the other device and import it there.');
  }

  async function importEncryptedVault(file) {
    const text = await file.text();
    if (!window.TaskMeetCrypto?.isEnvelope(text)) { notify('That file is not an encrypted TaskMeet vault.'); return; }
    const passphrase = prompt('Passphrase for this file');
    if (passphrase === null) return;
    let inner;
    try {
      inner = JSON.parse(await window.TaskMeetCrypto.decrypt(text, passphrase));
    } catch (error) {
      notify(error.name === 'WrongPassphrase' ? 'That passphrase does not open this file.' : 'Could not read that file.');
      return;
    }
    const unsealed = window.TaskMeetVault.unseal(inner.vault);
    if (!unsealed.vault) { notify('The file opened but its vault failed its integrity check.'); return; }
    const merge = window.confirm('Merge into this vault?\n\nOK merges — nothing here is deleted.\nCancel replaces this vault with the file.');
    const incoming = unsealed.vault;
    if (merge) {
      const merged = window.TaskMeetVault.mergeVaults(state, incoming);
      state = { ...state, ...merged.vault };
      notify(`Merged ${merged.added ?? 0} record(s) from the file. Nothing was deleted.`);
    } else {
      state = { ...initialState, ...incoming };
      notify('This vault was replaced by the file.');
    }
    save();
    applyPersonalization();
    renderStats();
    renderDecisionList();
    renderWaitingBoard();
    renderTasks();
    renderRadar();
    renderNotificationBadge();
  }

  // ---- the team ledger -----------------------------------------------------
  // A read-only extract of the decisions, sealed so an edit is visible. Notes, tasks,
  // attachments and reminders never leave the vault.
  function exportLedger() {
    const ledger = window.TaskMeetLedger.build(state, {
      exportedBy: state.profile?.name || '',
      app: 'TaskMeet'
    });
    const blob = new Blob([window.TaskMeetLedger.serialize(ledger)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `taskmeet-ledger-${new Date().toISOString().slice(0, 10)}.tmledger`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    notify(`Exported ${ledger.decisions.length} decision(s) as a read-only ledger.`);
  }

  let openLedger = null;

  function renderLedgerViewer(query = '', status = 'all') {
    const body = $('#ledgerViewerBody');
    if (!body || !openLedger) return;
    const rows = window.TaskMeetLedger.rows(openLedger, { query, status });
    const summary = window.TaskMeetLedger.summarize(openLedger);
    body.innerHTML = rows.length
      ? rows.map(row => `<div class="border-b border-[var(--color-line)] py-2 last:border-0"><div class="flex flex-wrap items-baseline gap-2"><span class="font-mono text-[10px] on-accent-soft">${escapeHTML(row.id)}</span><span class="text-[12px] font-semibold">${escapeHTML(row.title)}</span><span class="rounded-full border border-[var(--color-line)] px-1.5 text-[9px] on-accent-soft">${escapeHTML(row.status)}</span></div><p class="mt-1 mb-0 text-[10px] on-accent-soft">${escapeHTML([row.date, row.owner && `owner ${row.owner}`, row.supersedes && `supersedes ${row.supersedes}`].filter(Boolean).join(' · '))}</p>${row.rationale ? `<p class="mt-1 mb-0 text-[11px]">${escapeHTML(row.rationale)}</p>` : ''}</div>`).join('')
      : '<p class="m-0 text-[11px] on-accent-soft">No decisions match.</p>';
    const count = $('#ledgerViewerCount');
    if (count) count.textContent = `${rows.length} of ${summary.total} · ${summary.accepted} accepted · ${summary.proposed} proposed`;
  }

  async function openSharedLedger(file) {
    const text = await file.text();
    const parsed = window.TaskMeetLedger.parse(text);
    if (parsed.state === 'corrupt') { notify('That file is not a readable TaskMeet ledger, or it was edited after export.'); return; }
    if (parsed.state === 'empty') { notify('That file is empty.'); return; }
    openLedger = parsed.ledger;
    const summary = window.TaskMeetLedger.summarize(openLedger);
    openModal('Shared decision log', `<p class="mt-0 text-[11px] on-accent-soft">Read-only. Exported${openLedger.exportedBy ? ` by ${escapeHTML(openLedger.exportedBy)}` : ''} on ${escapeHTML(String(openLedger.exportedAt).slice(0, 10))}. It carries decisions only — no notes, tasks or attachments.</p><div class="mt-2 flex flex-wrap items-center gap-2"><input id="ledgerViewerSearch" class="min-w-0 flex-1 rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-[11px]" placeholder="Filter by title, reason, owner or number" aria-label="Filter the shared ledger"><select id="ledgerViewerStatus" class="rounded-lg border border-[var(--color-line)] px-2 py-1.5 text-[11px]" aria-label="Filter by status"><option value="all">All</option><option value="accepted">Accepted</option><option value="proposed">Proposed</option></select></div><p id="ledgerViewerCount" class="mt-2 mb-0 text-[10px] on-accent-soft"></p><div id="ledgerViewerBody" class="mt-2 max-h-[40vh] overflow-y-auto"></div><div class="mt-4 flex flex-wrap justify-end gap-2"><button id="ledgerClose" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Close</button><button id="ledgerAdd" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Add ${summary.total} decision(s) to my ledger</button></div>`);
    renderLedgerViewer();
    $('#ledgerClose').onclick = () => { openLedger = null; closeModal(); };
    $('#ledgerViewerSearch').oninput = event => renderLedgerViewer(event.target.value, $('#ledgerViewerStatus').value);
    $('#ledgerViewerStatus').onchange = event => renderLedgerViewer($('#ledgerViewerSearch').value, event.target.value);
    $('#ledgerAdd').onclick = () => {
      // Add-only: an existing decision number is left as it is, so importing a shared
      // log can never rewrite your own record.
      let added = 0;
      const known = new Set(state.decisions.map(decision => String(decision[0])));
      (openLedger.decisions || []).forEach(row => {
        if (known.has(row.id)) return;
        state.decisions.push([row.id, row.title, row.status, row.date, row.owner, row.rationale, { supersedes: row.supersedes, reviewDue: row.reviewDue, confidence: row.confidence }]);
        known.add(row.id);
        added += 1;
      });
      save();
      renderStats();
      renderDecisionList();
      renderRadar();
      openLedger = null;
      closeModal();
      notify(added ? `Added ${added} decision(s). Nothing existing was changed.` : 'Every decision in that file is already in your ledger.');
    };
  }

  async function downloadVaultBackup() {
    const includeFiles = Boolean($('#backupIncludeFiles')?.checked) && (state.storyMedia || []).length > 0;
    if (!includeFiles) {
      downloadBlob(new Blob([JSON.stringify(vaultBackupPayload(), null, 2)], { type: 'application/json' }), `taskmeet-vault-${new Date().toISOString().slice(0, 10)}.json`);
      notify('Vault backup downloaded. Keep it somewhere safe.');
      return;
    }
    // A backup without the attachment bytes restores rows that point at nothing, so
    // the opt-in packs the vault and the files together.
    try {
      await ensureJSZip();
      const zip = new window.JSZip();
      zip.file('vault.json', JSON.stringify(vaultBackupPayload(), null, 2));
      let packed = 0;
      for (const item of state.storyMedia) {
        const record = await getStoryMedia(item.id);
        if (!record?.blob) continue;
        zip.file(`media/${item.id}-${String(item.name || 'attachment').replace(/[^\w.\-]+/g, '_')}`, record.blob);
        packed += 1;
      }
      zip.file('README.txt', `TaskMeet vault backup\n\nRestore it from Settings -> Vault backup -> Restore backup; this file (a .zip) is accepted as well as the .json.\n${packed} attachment file(s) included.\n`);
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `taskmeet-vault-${new Date().toISOString().slice(0, 10)}.zip`);
      notify(`Vault and ${packed} attachment${packed === 1 ? '' : 's'} exported.`);
    } catch (error) {
      notify(error.message || 'Could not build the backup with files.');
    }
  }

  // A .zip backup carries vault.json plus media/*; the files go back into IndexedDB
  // under the ids the vault records already reference.
  async function restoreFromZip(file) {
    await ensureJSZip();
    const zip = await window.JSZip.loadAsync(file);
    const vaultEntry = zip.file('vault.json');
    if (!vaultEntry) throw new Error('That ZIP has no vault.json in it.');
    const backup = JSON.parse(await vaultEntry.async('string'));
    const mediaFiles = Object.keys(zip.files).filter(name => name.startsWith('media/') && !zip.files[name].dir);
    const records = [];
    for (const name of mediaFiles) {
      const entry = zip.files[name];
      const blob = await entry.async('blob');
      const id = name.slice('media/'.length).split('-')[0] + '-' + (name.slice('media/'.length).split('-')[1] || '');
      records.push({ id, blob });
    }
    return { backup, records };
  }

  // Markdown is the one format every other tool can read, so the vault goes out
  // as a folder of .md files with front matter. If the ZIP library is missing,
  // one concatenated file is still better than nothing.
  async function exportMarkdown() {
    if (!window.TaskMeetMarkdown) {
      notify('Markdown export is unavailable in this browser.');
      return;
    }
    const { files, count, root } = window.TaskMeetMarkdown.build(state);
    if (!count) {
      notify('Nothing to export yet.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      await ensureJSZip();
      const zip = new window.JSZip();
      files.forEach(file => zip.file(`${root}/${file.path}`, file.text));
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `taskmeet-markdown-${stamp}.zip`);
      notify(`${files.length} Markdown files exported.`);
    } catch (error) {
      const joined = files.map(file => `<!-- ${file.path} -->\n\n${file.text}`).join('\n\n---\n\n');
      downloadBlob(new Blob([joined], { type: 'text/markdown;charset=utf-8' }), `taskmeet-export-${stamp}.md`);
      notify('ZIP unavailable, so the vault was exported as one Markdown file.');
    }
  }

  // Printing: the app chrome is noise on paper, and when an entry is open that
  // entry is the whole document.
  function printDocument(scope) {
    document.body.dataset.printedAt = new Date().toLocaleString();
    document.body.classList.add('printing');
    if (scope === 'modal') document.body.classList.add('printing-modal');
    const cleanup = () => {
      document.body.classList.remove('printing', 'printing-modal');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 2000);
  }

  // The manifest advertises three shortcuts; until now the query string they
  // produce was ignored.
  function applyDeepLink() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (_) {
      return;
    }
    const views = { today: 'Today', decisions: 'Decisions', ledger: 'Decisions', inbox: 'Inbox', story: 'Story', search: 'Search', settings: 'Settings' };
    const wanted = views[String(params.get('view') || '').toLowerCase()];
    const action = String(params.get('action') || '').toLowerCase();
    let handled = false;
    if (wanted) {
      const link = $(`.sidebar-link[data-view="${wanted}"]`);
      if (link) { link.click(); handled = true; }
    }
    if (action === 'capture') { capture(); handled = true; }
    if (action === 'reminders') { showNotifications(); handled = true; }
    if (handled && window.history?.replaceState) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }

  function offerRestoreUndo() {
    let previous = null;
    try {
      previous = sessionStorage.getItem('taskmeet-pre-restore');
      sessionStorage.removeItem('taskmeet-pre-restore');
    } catch (_) {
      return;
    }
    if (!previous) return;
    notify('Vault restored. The previous vault is still available.', {
      action: 'Undo restore',
      onAction: () => {
        try {
          localStorage.setItem(STORAGE_KEY, previous);
        } catch (_) {
          notify('Could not write the previous vault back.');
          return;
        }
        window.location.reload();
      }
    });
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    } [c]));
  }

  function notify(message, options = {}) {
    const toast = $('#toast');
    if (toast) {
      toast.replaceChildren(document.createTextNode(message));
      if (options.action && typeof options.onAction === 'function') {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'ml-3 shrink-0 font-semibold underline underline-offset-2';
        action.textContent = options.action;
        action.onclick = () => { clearTimeout(toastTimer); toast.classList.add('hidden'); options.onAction(); };
        toast.append(action);
      }
      toast.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), 4500);
    }
    if (options.system && state.notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
      const title = options.title || 'TaskMeet reminder';
      const data = { reminderId: options.reminderId || null, text: message };
      // Actions are only available on a notification shown by the service worker;
      // the constructor cannot carry them. Fall back when there is no worker.
      const viaWorker = navigator.serviceWorker?.ready
        ? navigator.serviceWorker.ready.then(registration => registration.showNotification(title, {
            body: message,
            tag: data.reminderId ? `reminder-${data.reminderId}` : undefined,
            data,
            actions: [
              { action: 'done', title: 'Mark done' },
              { action: 'snooze', title: 'Snooze 1 hour' }
            ]
          })).then(() => true)
        : Promise.resolve(false);
      viaWorker.catch(() => {}).then(shown => {
        if (!shown) new Notification(title, { body: message });
      });
    }
  }

  function openModal(title, content, subtitle = '') {
    previousFocus = document.activeElement;
    panel.innerHTML = `<div class="px-5 py-4 border-b border-[var(--color-line)] flex items-center justify-between"><div><h2 id="modalTitle" class="font-heading font-bold text-[16px] tracking-[-.4px] m-0">${escapeHTML(title)}</h2>${subtitle ? `<p class="text-[11px] on-accent-soft mt-1 mb-0">${escapeHTML(subtitle)}</p>` : ''}</div><button class="close-modal w-8 h-8 rounded-lg hover:bg-[var(--color-accent)] on-accent-soft text-xl" aria-label="Close">×</button></div><div class="p-5">${content}</div>`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('tabindex', '-1');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'modalTitle');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    $('.close-modal', panel).onclick = closeModal;
    setTimeout(() => ($('[autofocus]', panel) || $('.close-modal', panel))?.focus(), 0);
    modal.onclick = e => {
      if (e.target === modal) closeModal();
    };
  }

  function revokeStoryObjectUrls() {
    storyObjectUrls.forEach(url => URL.revokeObjectURL(url));
    storyObjectUrls.clear();
  }

  function closeModal() {
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    if (previousFocus?.isConnected) previousFocus.focus();
    previousFocus = null;
    panel.classList.remove('max-w-[900px]');
    panel.classList.add('max-w-[520px]');
    revokeStoryObjectUrls();
  }

  function capture() {
         openModal('Quick capture', `<p class="text-[12px] on-accent-soft mt-0 mb-4">Save a thought to your local inbox. Nothing leaves this browser.</p>        <div class="mb-2 flex flex-wrap items-center justify-between gap-2"><label class="flex items-center gap-2 text-[10px] font-semibold on-accent-soft">Template<select id="captureTemplate" class="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[10px]"><option value="">Blank note</option></select></label><button id="pasteCapture" type="button" class="rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--color-primary)]">Paste from clipboard</button></div><textarea id="captureText" autofocus rows="5" placeholder="A decision, a meeting note, something to remember…" class="w-full rounded-xl border border-[var(--color-line)] p-3.5 text-[13px] outline-none focus:border-[var(--color-primary)] resize-y"></textarea><div id="captureRelated" class="mt-2" aria-live="polite"></div>${filePicker('captureFiles')}${recordButton()}<div class="flex flex-wrap items-center justify-between gap-2 mt-3"><div class="flex flex-wrap gap-2"><button class="type-chip selected" data-type="Note">Note</button><button class="type-chip" data-type="Meeting">Meeting</button><button class="type-chip" data-type="Decision">Decision</button><button class="type-chip" data-type="Task">Task</button></div><button id="analyzeCapture" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold on-accent hover:bg-[var(--color-accent)]">Analyze locally ✦</button></div><div id="lensResult" class="hidden mt-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-accent)] p-3"></div><div class="flex justify-between items-center mt-5"><span class="text-[10px] on-accent-soft">Saved on this device</span><button id="saveCapture" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Save capture</button></div>`); 
           attachRelatedHints($('#captureText'), $('#captureRelated'));
           $$('.type-chip', panel).forEach(button => button.onclick = () => {
        $$('.type-chip', panel).forEach(item => item.classList.remove('selected'));
        button.classList.add('selected');
      });

     const templateSelect = $('#captureTemplate');
     if (templateSelect) {
       templateSelect.innerHTML = `<option value="">Blank note</option>` + (state.meetingTemplates || [])
         .map((template, index) => `<option value="${index}">${escapeHTML(template.name)}</option>`).join('');
       templateSelect.onchange = () => {
         const template = (state.meetingTemplates || [])[Number(templateSelect.value)];
         if (!template) return;
         const field = $('#captureText');
         if (field.value.trim() && !window.confirm('Replace what you have typed with the template?')) {
           templateSelect.value = '';
           return;
         }
         field.value = template.body;
         field.dispatchEvent(new Event('input'));
         field.focus();
       };
     }
     $('#pasteCapture')?.addEventListener('click', async () => {
       try {
         if (!navigator.clipboard?.readText) throw new Error('This browser will not let a page read the clipboard. Paste with Ctrl+V instead.');
         const text = await navigator.clipboard.readText();
         if (!text.trim()) {
           notify('The clipboard is empty.');
           return;
         }
         const field = $('#captureText');
         field.value = `${field.value ? `${field.value.trim()}\n\n` : ''}${text.trim()}`;
         field.dispatchEvent(new Event('input'));
         field.focus();
         notify('Pasted from the clipboard.');
       } catch (error) {
         notify(error.message || 'Could not read the clipboard. Paste with Ctrl+V instead.');
       }
     });
     $('#analyzeCapture').onclick = () => {
       const text = $('#captureText').value.trim();
       if (!text) {
         $('#captureText').focus();
         notify('Add a few lines first and I’ll look for decisions and follow-ups.');
         return;
       }
               const result = (window.NoteLens || window.DayDocLens)?.analyze(text);
       const box = $('#lensResult');
       if (!result || !box) {
         notify('Local note analysis is unavailable in this browser.');
         return;
       }
       const decisionRows = result.decisions.map(item => `<li class="mt-1"><span class="font-semibold">Decision signal:</span> ${escapeHTML(item.title)}</li>`).join('');
       const actionRows = result.actions.slice(0, 3).map(item => `<li class="mt-1">${escapeHTML(item)}</li>`).join('');
       const questions = result.questions.slice(0, 2).map(item => `<li class="mt-1">${escapeHTML(item)}</li>`).join('');
       box.innerHTML = `<div class="flex items-center justify-between gap-2"><div class="text-[10px] font-bold uppercase tracking-[.8px] text-[var(--color-primary)]">Note Lens · local analysis</div><span class="text-[9px] on-accent-soft">No upload</span></div><p class="text-[11px] leading-relaxed text-[var(--color-text)] mt-2 mb-2">${escapeHTML(result.summary)}</p><div class="flex flex-wrap gap-1.5 mb-2">${result.signals.map(item => `<span class="rounded-full bg-white border border-[var(--color-line)] px-2 py-1 text-[9px] on-accent-soft">${escapeHTML(item)}</span>`).join('')}</div>${decisionRows || actionRows || questions ? `<ul class="m-0 pl-4 text-[10px] leading-relaxed on-accent-soft">${decisionRows}${actionRows}${questions}</ul>` : '<p class="text-[10px] on-accent-soft mt-2 mb-0">No obvious decision, action, or open question. Treat this as a reading aid, not a verdict.</p>'}${result.topics.length ? `<div class="mt-2 text-[9px] on-accent-soft">Topics: ${result.topics.map(escapeHTML).join(' · ')}</div>` : ''}`;
       box.classList.remove('hidden');
     };
           $('#saveCapture').onclick = async () => {
            const text = $('#captureText').value.trim();
       if (!text) {
         $('#captureText').focus();
         return;
       }
       const note = { id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, type: $('.type-chip.selected', panel)?.dataset.type || 'Note', date: new Date().toLocaleDateString() };
       state.inbox.unshift(note);
       await storeFiles($('#captureFiles').files, 'note', note.id);
       if (pendingVoice.length) {
         await storeFiles(pendingVoice.slice(), 'note', note.id);
         pendingVoice.length = 0;
       }
       save();
       closeModal();
       notify('Capture saved to your inbox.');
    };
    setTimeout(() => $('#captureText')?.focus(), 30);
  }
  $('#captureBtn')?.addEventListener('click', capture);
  $('#headerCapture')?.addEventListener('click', capture);

  // Turn raw meeting notes into reviewable decision proposals and follow-up tasks.
  // Two open tabs used to mint the same DR number: each computed the next id from
  // its own in-memory copy. Read the freshest vault as well, and take the larger.
  function nextDecisionId() {
    let fresh = null;
    try {
      fresh = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (_) { /* An unreadable vault cannot raise the floor. */ }
    if (window.TaskMeetFormat) return window.TaskMeetFormat.nextId([state.decisions, fresh && fresh.decisions]);
    const largest = state.decisions.reduce((max, decision) => {
      const match = String(decision?.[0] || '').match(/DR-(\d+)/);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `DR-${String(largest + 1).padStart(4, '0')}`;
  }

    function processMeeting() {
     const templateOptions = state.meetingTemplates.map((template, index) => `<option value="${index}">${escapeHTML(template.name)}</option>`).join('');
     openModal('Meeting to decisions', `<p class="text-[12px] on-accent-soft mt-0 mb-3">Paste meeting notes. Decisions and actions are detected locally; you review everything before it enters your ledger.</p><div class="mb-2 flex flex-wrap items-center gap-2"><label for="meetingTemplate" class="text-[10px] font-semibold on-accent-soft">Start from a template</label><select id="meetingTemplate" class="rounded-lg border border-[var(--color-line)] bg-white px-2 py-1.5 text-[10px]"><option value="">Blank meeting</option>${templateOptions}</select><button type="button" id="saveMeetingTemplate" class="text-[10px] font-semibold text-[var(--color-primary)]">Save current as template</button></div><textarea id="meetingText" rows="8" placeholder="Paste a transcript or meeting note…\\n\\nExample: We decided to use Okta for SSO. Maya will send the security review by Friday." class="w-full rounded-xl border border-[var(--color-line)] p-3.5 text-[12px] outline-none focus:border-[var(--color-primary)]"></textarea><div id="meetingCarryover" class="mt-3"></div><div id="meetingRelated" class="mt-2" aria-live="polite"></div>${filePicker('meetingFiles')}<div class="flex justify-between items-center mt-4"><span class="text-[10px] on-accent-soft">Offline · nothing is uploaded</span><button id="scanMeeting" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Find decisions</button></div>`);
               renderMeetingCarryover();
      attachRelatedHints($('#meetingText'), $('#meetingRelated'));
      $('#meetingTemplate').onchange = event => {
        const template = state.meetingTemplates[Number(event.target.value)];
        if (template) $('#meetingText').value = template.body;
      };
      $('#saveMeetingTemplate').onclick = () => {
        const body = $('#meetingText').value.trim();
        if (!body) { notify('Add a meeting outline before saving it as a template.'); return; }
        const name = window.prompt('Name this meeting template:');
        if (!name?.trim()) return;
        state.meetingTemplates.unshift({ name: name.trim().slice(0, 60), body });
        save();
        const select = $('#meetingTemplate');
        select.insertAdjacentHTML('afterbegin', `<option value="0">${escapeHTML(name.trim().slice(0, 60))}</option>`);
        select.value = '0';
        notify('Meeting template saved on this device.');
      };
      $('#scanMeeting').onclick = async () => {
      const transcript = $('#meetingText').value.trim();
      if (!transcript) {
        $('#meetingText').focus();
        return;
      }
                     const lens = (window.NoteLens || window.DayDocLens)?.analyze(transcript);
        const sentences = transcript.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
        const decisionPattern = /\b(we decided|let['’]?s go with|final call is|agreed to|we agreed|decided to|the decision is|we will use|we chose|we choose|approved|will adopt|going with)\b/i;
        const actionPattern = /\b(action item|to[- ]?do|follow[- ]?up|need to|should |will (send|review|confirm|share|schedule|update|check|draft|create|deliver|ask|contact|prepare|finish)|owner:)\b/i;
       const candidates = [...new Set([...(lens?.decisions.map(item => item.source) || []), ...sentences.filter(sentence => decisionPattern.test(sentence))])];
       const actions = [...new Set([...(lens?.actions || []), ...sentences.filter(sentence => actionPattern.test(sentence) && !candidates.includes(sentence))])];
             const meeting = { id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text: transcript, type: 'Meeting', date: new Date().toLocaleDateString() };
       state.inbox.unshift(meeting);
       await storeFiles($('#meetingFiles').files, 'note', meeting.id);
       save();
               renderMeetingReview(candidates, actions, meeting);
    };
  }

  function renderMeetingReview(candidates, actions, meeting) {
    const render = () => {
      const decisionCards = candidates.map((text, index) => `<div class="rounded-xl border border-[var(--color-line)] p-3 mb-2"><div class="text-[9px] uppercase tracking-wider on-accent-soft mb-2">Candidate ${index + 1} · Proposed</div><input class="meeting-decision w-full rounded-lg border border-[var(--color-line)] px-3 py-2 text-[12px]" data-index="${index}" value="${escapeHTML(text)}"><label class="mt-2 flex items-center gap-2 text-[10px] on-accent-soft">Confidence<select class="meeting-confidence rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[10px]" data-index="${index}"><option value="Tentative" selected>Tentative — needs a check</option><option value="Confirmed">Confirmed — decided in the room</option></select></label><div class="flex justify-end gap-2 mt-2"><button class="reject-candidate rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[10px] on-accent-soft" data-index="${index}">Ignore</button><button class="approve-candidate rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-[10px] font-semibold text-[var(--color-primary-contrast)]" data-index="${index}">Add as proposal</button></div></div>`).join('');
      const actionRows = actions.map((text, index) => {
        const parsed = window.TaskMeetActionParse ? window.TaskMeetActionParse.parse(text) : { owner: '', due: '' };
        const dueValue = parsed.due ? String(parsed.due).slice(0, 10) : '';
        // Owner and date are editable here, so a parsed guess can be corrected before
        // it becomes a task rather than after.
        return `<div class="flex items-start gap-2 border-b border-[var(--color-line)] py-2 last:border-0"><input type="checkbox" class="meeting-action mt-1 accent-[var(--color-primary)]" data-index="${index}" checked aria-label="${escapeHTML(text)}"><div class="min-w-0 flex-1"><div class="text-[11px] text-[var(--color-text)]">${escapeHTML(text)}</div><div class="mt-1 flex flex-wrap items-center gap-2"><input class="meeting-owner w-28 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5 py-1 text-[10px]" data-index="${index}" value="${escapeHTML(parsed.owner || '')}" placeholder="Owner" aria-label="Owner for this action"><input type="date" class="meeting-due rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5 py-1 text-[10px]" data-index="${index}" value="${dueValue}" aria-label="Due date for this action"></div></div></div>`;
      }).join('');
      openModal('Review meeting takeaways', `<p class="text-[11px] on-accent-soft mt-0 mb-4">The meeting note is saved in your inbox. Choose what becomes a decision or task—nothing is added without your approval.</p><div class="max-h-[48vh] overflow-y-auto">${decisionCards || '<div class="rounded-xl bg-[var(--color-accent)] p-4 text-[11px] on-accent-soft">No clear decision phrases found. Your source note is saved; you can log decisions from the ledger any time.</div>'}${actions.length ? `<div class="border-t border-[var(--color-line)] mt-4 pt-3"><div class="flex items-center justify-between gap-2"><h3 class="m-0 text-[11px] font-semibold">Possible action items</h3><span class="flex gap-2"><button type="button" id="meetingSelectAll" class="text-[10px] font-semibold text-[var(--color-primary)]">Select all</button><button type="button" id="meetingSelectNone" class="text-[10px] font-semibold on-accent-soft">None</button></span></div>${actionRows}</div>` : ''}</div><div class="flex justify-between items-center border-t border-[var(--color-line)] mt-4 pt-4"><span class="text-[10px] on-accent-soft">${candidates.length} decision · ${actions.length} action${actions.length === 1 ? '' : 's'} found</span><button id="saveMeetingActions" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]">Save selected tasks</button></div>`);
      $$('.approve-candidate', panel).forEach(button => button.onclick = async () => {
        const index = Number(button.dataset.index);
        const title = $(`.meeting-decision[data-index="${index}"]`, panel)?.value.trim();
        if (!title) return;
        const confidence = $(`.meeting-confidence[data-index="${index}"]`, panel)?.value || 'Tentative';
        if (!(await confirmDuplicate(title))) return;
                 state.decisions.unshift([nextDecisionId(), title, 'Proposed', new Date().toLocaleDateString(), 'Meeting note', 'Extracted from a meeting note; awaiting review.', { sourceNoteId: meeting.id, confidence, alternatives: '', reviewDue: '' }]);
        candidates.splice(index, 1);
        save();
        render();
        renderRadar();
        notify('Decision added as a proposal.');
      });
      $$('.reject-candidate', panel).forEach(button => button.onclick = () => {
        candidates.splice(Number(button.dataset.index), 1);
        render();
      });
      $('#meetingSelectAll')?.addEventListener('click', () => $$('.meeting-action', panel).forEach(box => { box.checked = true; }));
      $('#meetingSelectNone')?.addEventListener('click', () => $$('.meeting-action', panel).forEach(box => { box.checked = false; }));
      $('#saveMeetingActions').onclick = () => {
        const selected = $$('.meeting-action:checked', panel).map(box => actions[Number(box.dataset.index)]);
         selected.forEach((text, offset) => {
           const parsed = window.TaskMeetActionParse ? window.TaskMeetActionParse.parse(text) : { text, owner: '', due: '' };
           // Whatever was corrected in the sheet wins over what the parser guessed.
           const position = actions.indexOf(text);
           const ownerField = $(`.meeting-owner[data-index="${position}"]`, panel);
           const dueField = $(`.meeting-due[data-index="${position}"]`, panel);
           if (ownerField) parsed.owner = ownerField.value.trim();
           if (dueField) parsed.due = dueField.value ? new Date(`${dueField.value}T17:00:00`).toISOString() : '';
           const task = {
             id: `task-${Date.now()}-${offset}-${Math.random().toString(36).slice(2, 7)}`,
             text: parsed.text,
             owner: parsed.owner || '',
             due: parsed.due || '',
             done: false,
             sourceNoteId: meeting.id,
             context: `Meeting · ${meeting.date}`
           };
           state.tasks.unshift(task);
           // A date the sentence actually stated becomes a reminder; a guess would not.
           if (parsed.due) state.reminders.push({ id: Date.now() + offset, text: parsed.text, due: parsed.due, done: false, taskId: task.id });
         });
         save();
         renderDecisionConnection();
         renderTasks();
        renderRadar();
        renderNotificationBadge();
        closeModal();
        notify(selected.length ? `${selected.length} follow-up task${selected.length === 1 ? '' : 's'} added.` : 'Meeting note saved.');
      };
    };
    render();
  }
  $('#meetingCapture')?.addEventListener('click', processMeeting);

  let storyDbPromise;
  function storyDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('Local file storage is unavailable in this browser.'));
    if (!storyDbPromise) storyDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('daydoc-visual-story', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('media', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return storyDbPromise;
  }
  function mediaTransaction(mode, operation) {
    return storyDb().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction('media', mode);
      const request = operation(transaction.objectStore('media'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.onabort = () => reject(transaction.error || new Error('Local file storage failed.'));
    }));
  }
  function putStoryMediaBatch(records) {
    return storyDb().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction('media', 'readwrite');
      const store = transaction.objectStore('media');
      records.forEach(record => store.put(record));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('Local file storage failed.'));
      transaction.onabort = () => reject(transaction.error || new Error('Local file storage failed.'));
    }));
  }
  const getStoryMedia = id => mediaTransaction('readonly', store => store.get(id));
  const deleteStoryMedia = id => mediaTransaction('readwrite', store => store.delete(id));
  const formatBytes = window.TaskMeetFormat ? window.TaskMeetFormat.bytes : bytes => `${Math.max(1, Math.round(bytes / 1024))} KB`;
  async function prepareStoryFile(file) {
    const image = /^image\/(jpeg|png|webp|gif|avif)$/i.test(file.type) || /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name);
    if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is over the 20 MB file limit.`);
    const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    if (/^audio\//i.test(file.type || '') || /\.(webm|ogg|mp3|m4a|wav)$/i.test(file.name)) {
      // Audio arrives compressed and stays that way; gzipping it again costs time and
      // saves nothing.
      return { id, blob: file, encoding: '', meta: { id, name: file.name, type: 'audio', mime: file.type || 'audio/webm', size: file.size, originalSize: file.size, caption: '', duration: 0, text: '' } };
    }
    if (image) {
      if (!('createImageBitmap' in window)) throw new Error('This browser cannot resize images automatically.');
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not prepare this image in your browser.');
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not compress this image.')), 'image/webp', 0.78));
        return { id, blob, encoding: '', meta: { id, name: file.name, type: 'image', mime: 'image/webp', size: blob.size, originalSize: file.size, caption: '', width: canvas.width, height: canvas.height, compressed: blob.size < file.size } };
      } finally {
        bitmap.close?.();
      }
    }
    if (file.size > 12 * 1024 * 1024) throw new Error(`${file.name} is over the 12 MB document limit.`);
    let blob = file;
    let encoding = '';
    if (file.size > 1024 && 'CompressionStream' in window) {
      try {
        const compressed = await new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
        if (compressed.size < file.size) {
          blob = compressed;
          encoding = 'gzip';
        }
      } catch (_) { /* Keep the original if browser compression is unavailable. */ }
    }
    return { id, blob, encoding, meta: { id, name: file.name, type: 'document', mime: file.type || 'application/octet-stream', size: blob.size, originalSize: file.size, caption: '', compressed: encoding === 'gzip' } };
  }

  function recordButton() {
    return `<div class="mt-3 flex flex-wrap items-center gap-2"><button id="recordMemo" type="button" class="rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]">Record a voice memo</button><span id="recordStatus" role="status" aria-live="polite" class="text-[9px] on-accent-soft">Recorded here, never uploaded · no transcript</span></div>`;
  }

  function filePicker(id, label = 'Attach photos or documents') {
    return `<div class="mt-3 flex flex-wrap items-center gap-2"><input id="${id}" type="file" multiple accept="image/*,.pdf,.txt,.md,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" class="sr-only" aria-label="${escapeHTML(label)}"><button type="button" class="choose-attachments rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]" data-input="${id}">＋ ${label}</button><span class="attachment-selection text-[9px] on-accent-soft" data-selection="${id}">Up to 8 files · images optimized on this device</span></div>`;
  }

  // ---- voice memos ---------------------------------------------------------
  // Recorded on the device, attached to the note, played back from the attachment
  // list. No transcript: that needs a model and a licence this repository does not
  // ship, and the sheet says so.
  let recorder = null;
  const pendingVoice = [];

  async function toggleRecording() {
    const Rec = window.TaskMeetRecorder;
    const button = $('#recordMemo');
    const status = $('#recordStatus');
    if (!Rec?.supported()) {
      if (status) status.textContent = 'This browser cannot record audio.';
      return;
    }
    if (recorder) {
      recorder.stop();
      return;
    }
    const mime = Rec.pickMime();
    if (!mime) {
      if (status) status.textContent = 'This browser has no supported audio format.';
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (_) {
      if (status) status.textContent = 'Microphone permission was refused.';
      return;
    }
    const chunks = [];
    const started = Date.now();
    const media = new MediaRecorder(stream, { mimeType: mime });
    recorder = media;
    media.ondataavailable = event => { if (event.data && event.data.size) chunks.push(event.data); };
    media.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      recorder = null;
      if (button) button.textContent = 'Record a voice memo';
      const duration = Date.now() - started;
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) {
        if (status) status.textContent = 'Nothing was recorded.';
        return;
      }
      const name = `${window.TaskMeetRecorder.nameFor(new Date())}.${/mp4|mpeg/.test(mime) ? 'm4a' : 'webm'}`;
      const file = new File([blob], name, { type: mime });
      pendingVoice.push(file);
      if (status) status.textContent = `Recorded ${window.TaskMeetRecorder.formatDuration(duration)} — no transcript. It attaches to the note when you save it.`;
      const selection = $('.attachment-selection');
      if (selection) selection.textContent = `${pendingVoice.length} voice memo(s) ready to attach`;
    };
    media.start();
    if (button) button.textContent = 'Stop recording';
    if (status) status.textContent = 'Recording…';
    setTimeout(() => { if (recorder === media) media.stop(); }, Rec.MAX_MS);
  }

  // Text-like attachments carry their text into the vault so search can reach it.
  async function readAttachmentText(file) {
    const extract = window.TaskMeetExtract;
    if (!extract) return '';
    const name = file.name || '';
    try {
      // Plain text: read it directly, no parsing involved.
      if (extract.TEXTUAL(name) || extract.TEXTUAL(file.type || '')) {
        if (file.size > 2 * 1024 * 1024) return ''; // a 2 MB text file is not a note
        return extract.clean(await file.text());
      }
      // Office files and PDFs: unzip or inflate the part that holds the words. Both use
      // what the app already ships (JSZip) or the browser itself (DecompressionStream).
      if (extract.OFFICE_FORMAT(name) || extract.PDF(name)) {
        if (file.size > 20 * 1024 * 1024) return '';
        // Office files need JSZip, which is loaded on demand — the shell does not carry
        // a 97 KB zip reader for people who never attach a document.
        if (extract.OFFICE_FORMAT(name)) await ensureJSZip();
        return await extract.fromBuffer(await file.arrayBuffer(), name);
      }
    } catch (_) {
      return '';
    }
    return '';
  }

  async function storeFiles(files, ownerType, ownerId) {
    const selected = [...(files || [])];
    if (selected.length > 8) throw new Error('Choose up to 8 files at a time.');
    if (!selected.length) return;

    // Prepare first, then commit every file in one IndexedDB transaction so a
    // quota or storage error cannot leave half a batch attached to the vault.
    const prepared = [];
    for (const file of selected) {
      const item = await prepareStoryFile(file);
      const text = await readAttachmentText(file);
      if (text) item.meta.text = text;
      prepared.push(item);
    }
    await putStoryMediaBatch(prepared.map(item => ({ id: item.id, blob: item.blob, encoding: item.encoding })));
    state.storyMedia.push(...prepared.map(item => ({ ...item.meta, ownerType, ownerId: String(ownerId) })));
    save();
    renderStoryPreview();
  }

  function attachmentsFor(ownerType, ownerId) {
    return state.storyMedia.filter(item => (item.ownerType || 'story') === ownerType && String(item.ownerId || 'story') === String(ownerId));
  }

  function attachmentMarkup(ownerType, ownerId) {
    const files = attachmentsFor(ownerType, ownerId);
    if (!files.length) return '';
    return `<div class="mt-2 flex flex-wrap gap-1.5">${files.map(item => `<button type="button" class="download-attachment inline-flex items-center gap-1 rounded-md border border-[var(--color-line)] bg-[var(--color-accent)] px-2 py-1 text-[9px] on-accent-soft hover:bg-[var(--color-accent)]" data-id="${escapeHTML(item.id)}">${item.type === 'image' ? '▧' : '▤'} ${escapeHTML(item.name)}</button>`).join('')}</div>`;
  }

  // Speech to text, when both pieces are installed. The message when they are not names
  // which one is missing, because "could not transcribe" helps nobody.
  async function transcribeAttachment(id) {
    const item = (state.storyMedia || []).find(record => record.id === id);
    if (!item) return;
    if (item.type !== 'audio') { notify('Only a voice memo can be transcribed.'); return; }
    const state_ = await window.TaskMeetTranscribe.status();
    if (!state_.ready && state_.reloadNeeded) {
      // Turn isolation on for this app, then load again. The worker adds the two headers
      // a host like GitHub Pages cannot send, which is what gives the runtime its shared
      // memory.
      document.cookie = 'tm-isolate=1; path=/; max-age=31536000; SameSite=Lax';
      notify('Enabling on-device transcription — reloading once.', { action: 'Reload now', onAction: () => location.reload() });
      setTimeout(() => location.reload(), 1200);
      return;
    }
    if (!state_.ready) {
      notify(`${state_.reason} Settings → Optional components installs the model.`, { action: 'Settings', onAction: () => $('.sidebar-link[data-view="Settings"]')?.click() });
      return;
    }
    notify('Transcribing on this device…');
    try {
      const record = await getStoryMedia(item.id);
      if (!record?.blob) { notify('That recording could not be read.'); return; }
      let blob = record.blob;
      if (record.encoding === 'gzip') {
        blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
      }
      const result = await window.TaskMeetTranscribe.transcribe(blob);
      if (!result.text) { notify('No words were recognised in that recording.'); return; }
      item.text = result.text;
      save();
      renderStoryMedia?.();
      notify(`Transcribed ${result.text.split(/\s+/).length} words. They are searchable now.`);
    } catch (error) {
      notify(error.message || 'Transcription failed.');
    }
  }

  async function downloadAttachment(id) {
    const item = state.storyMedia.find(media => media.id === id);
    const record = await getStoryMedia(id);
    if (!item || !record) throw new Error('Attachment unavailable.');
    let blob = record.blob;
          if (record.encoding === 'gzip') {
        if (!('DecompressionStream' in window)) throw new Error('This browser cannot decompress the stored file.');
        blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
      }
    const url = URL.createObjectURL(new Blob([blob], { type: item.mime || 'application/octet-stream' }));
    const link = document.createElement('a'); link.href = url; link.download = item.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.addEventListener('click', event => {
    const choose = event.target.closest('.choose-attachments');
    if (choose) { $(`#${choose.dataset.input}`)?.click(); return; }
    if (event.target.closest('#recordMemo')) { toggleRecording(); return; }
    const transcribeButton = event.target.closest('.transcribe-attachment');
    if (transcribeButton) { transcribeAttachment(transcribeButton.dataset.id); return; }
    const download = event.target.closest('.download-attachment');
    if (download) downloadAttachment(download.dataset.id).catch(() => notify('Could not open this attachment.'));
  });
  document.addEventListener('change', event => {
    if (event.target.matches('input[type="file"]')) {
      const label = $(`[data-selection="${event.target.id}"]`);
      if (label) label.textContent = [...event.target.files].map(file => file.name).join(' · ') || 'Up to 8 files · images optimized on this device';
    }
  });

  async function renderStoryMedia() {
    const grid = $('#storyMediaGrid', panel);
         if (!grid) return;
     revokeStoryObjectUrls();
     grid.replaceChildren();
     const mediaRecords = await Promise.all(state.storyMedia.map(async item => {
       try { return await getStoryMedia(item.id); } catch (_) { return null; }
     }));
     for (let index = 0; index < state.storyMedia.length; index += 1) {
       const item = state.storyMedia[index];
       const record = mediaRecords[index];
               if (modal.classList.contains('hidden') || !$('#storyMediaGrid', panel)) return;
      const card = document.createElement('article');
      card.className = 'group overflow-hidden rounded-xl border border-[var(--color-line)] bg-white';
      if (!record) {
        card.innerHTML = `<div class="flex h-28 items-center justify-center bg-[var(--color-accent)] text-[11px] on-accent-soft">File unavailable</div><div class="p-3"><div class="truncate text-[10px] font-semibold">${escapeHTML(item.name)}</div><button class="remove-story-media mt-2 text-[10px] text-[var(--color-danger)]" data-id="${escapeHTML(item.id)}">Remove</button></div>`;
      } else if (item.type === 'image') {
        const url = URL.createObjectURL(record.blob);
        storyObjectUrls.add(url);
        card.innerHTML = `<img loading="lazy" decoding="async" src="${url}" alt="${escapeHTML(item.caption || item.name)}" class="h-36 w-full bg-[var(--color-accent)] object-cover"><div class="p-3"><input class="story-caption w-full rounded-lg border border-[var(--color-line)] px-2.5 py-2 text-[10px] outline-none focus:border-[var(--color-primary)]" data-id="${escapeHTML(item.id)}" value="${escapeHTML(item.caption || '')}" placeholder="Add a caption…"><div class="mt-2 flex items-center justify-between"><span class="text-[9px] on-accent-soft">${formatBytes(item.originalSize)} → ${formatBytes(item.size)} · ${item.compressed ? 'compressed' : 'optimized'}</span><span class="flex gap-2"><button class="move-story-media text-[10px] on-accent-soft" data-id="${escapeHTML(item.id)}" data-direction="-1" aria-label="Move earlier" ${index === 0 ? 'disabled' : ''}>↑</button><button class="move-story-media text-[10px] on-accent-soft" data-id="${escapeHTML(item.id)}" data-direction="1" aria-label="Move later" ${index === state.storyMedia.length - 1 ? 'disabled' : ''}>↓</button><button class="remove-story-media text-[10px] text-[var(--color-danger)]" data-id="${escapeHTML(item.id)}" aria-label="Remove image">×</button></span></div></div>`;
      } else {
        const ext = item.name.split('.').pop().toUpperCase().slice(0, 5);
        card.innerHTML = `<div class="flex h-36 flex-col items-center justify-center bg-[var(--color-accent)] on-accent"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3.75h7l4.25 4.5v12H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.5"/><path d="M14 4v5h4M8 14h8M8 17h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="mt-2 text-[9px] font-bold tracking-wider">${escapeHTML(ext || 'FILE')}</span></div><div class="p-3"><div class="truncate text-[10px] font-semibold" title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</div><div class="mt-1 text-[9px] on-accent-soft">${formatBytes(item.originalSize)}${item.compressed ? ` → ${formatBytes(item.size)} · compressed` : ` · ${formatBytes(item.size)}`}</div><div class="mt-2 flex items-center justify-between"><button class="download-story-media text-[10px] font-semibold text-[var(--color-primary)]" data-id="${escapeHTML(item.id)}">Download</button><span class="flex gap-2"><button class="move-story-media text-[10px] on-accent-soft" data-id="${escapeHTML(item.id)}" data-direction="-1" aria-label="Move earlier" ${index === 0 ? 'disabled' : ''}>↑</button><button class="move-story-media text-[10px] on-accent-soft" data-id="${escapeHTML(item.id)}" data-direction="1" aria-label="Move later" ${index === state.storyMedia.length - 1 ? 'disabled' : ''}>↓</button><button class="remove-story-media text-[10px] text-[var(--color-danger)]" data-id="${escapeHTML(item.id)}" aria-label="Remove file">×</button></span></div></div>`;
      }
      grid.append(card);
    }
    const info = $('#storyStorageInfo', panel);
    if (info) {
      const total = state.storyMedia.reduce((sum, item) => sum + item.size, 0);
      info.textContent = `${state.storyMedia.length} keepsake${state.storyMedia.length === 1 ? '' : 's'} · ${formatBytes(total)} stored on this device`;
    }
    $$('.story-caption', grid).forEach(input => input.onchange = () => {
      const item = state.storyMedia.find(media => media.id === input.dataset.id);
      if (item) { item.caption = input.value.trim(); save(); }
    });
    $$('.remove-story-media', grid).forEach(button => button.onclick = () => {
      const id = button.dataset.id;
      const removed = state.storyMedia.find(item => item.id === id);
      remember('Keepsake removed');
      state.storyMedia = state.storyMedia.filter(item => item.id !== id);
      save(); renderStoryMedia(); renderStoryPreview();
      // Hold the file for the undo window: deleting it immediately made "Undo"
      // restore a row pointing at nothing.
      const timer = window.setTimeout(() => {
        pendingBlobDeletes.delete(id);
        deleteStoryMedia(id).catch(() => {});
      }, 60_000);
      pendingBlobDeletes.set(id, timer);
      notify(`${removed?.name || 'Keepsake'} removed. Undo keeps the file; after a minute it is deleted.`, { action: 'Undo', onAction: applyUndo });
    });
    $$('.move-story-media', grid).forEach(button => button.onclick = () => {
      const index = state.storyMedia.findIndex(item => item.id === button.dataset.id);
      const next = index + Number(button.dataset.direction);
      if (index < 0 || next < 0 || next >= state.storyMedia.length) return;
      [state.storyMedia[index], state.storyMedia[next]] = [state.storyMedia[next], state.storyMedia[index]];
      save(); renderStoryMedia(); renderStoryPreview();
    });
    $$('.download-story-media', grid).forEach(button => button.onclick = async () => {
      try {
        const item = state.storyMedia.find(media => media.id === button.dataset.id);
        const record = await getStoryMedia(button.dataset.id);
        if (!item || !record) throw new Error('That file is no longer available.');
        let blob = record.blob;
                 if (record.encoding === 'gzip') {
           if (!('DecompressionStream' in window)) throw new Error('This browser cannot decompress the stored file.');
           blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
         }
        const url = URL.createObjectURL(new Blob([blob], { type: item.mime }));
        const link = document.createElement('a'); link.href = url; link.download = item.name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (_) { notify('Could not prepare this file for download.'); }
    });
  }

  async function addStoryFiles(files) {
    const selected = [...files].slice(0, 8);
    if (!selected.length) return;
    const button = $('#addStoryFiles', panel);
    if (button) { button.disabled = true; button.textContent = 'Preparing files…'; }
    try { await storeFiles(selected, 'story', 'story'); }
    catch (error) { notify(error.message || 'Could not store the selected files.'); }
    await renderStoryMedia();
    renderStoryPreview();
    if (button) { button.disabled = false; button.innerHTML = '+ Add photos or files'; }
  }

  function renderStoryPreview() {
    const preview = $('#storyPreview');
    const count = $('#storyPreviewCount');
    if (count) count.textContent = `${state.storyMedia.length} keepsake${state.storyMedia.length === 1 ? '' : 's'}`;
    if (!preview) return;
    preview.innerHTML = state.storyMedia.slice(0, 3).map(item => item.type === 'image'
      ? `<span class="inline-flex h-9 w-12 items-center justify-center overflow-hidden rounded-md border border-white bg-[var(--color-accent)]"><span class="text-[9px] text-[var(--color-primary)]">PHOTO</span></span>`
      : `<span class="inline-flex h-9 items-center rounded-md border border-white bg-white px-2 text-[9px] font-bold text-[var(--color-primary)]">${escapeHTML(item.name.split('.').pop().toUpperCase().slice(0, 4) || 'FILE')}</span>`).join('');
  }

  function openStory() {
    const story = (window.NoteLens || window.DayDocLens)?.makeStory(state);
    if (!story) { notify('Story helper is unavailable in this browser.'); return; }
    const sources = story.sources.length
      ? `<div class="mt-3 text-[9px] leading-relaxed on-accent-soft"><strong class="on-accent-soft">Pulled from your vault:</strong> ${escapeHTML(story.sources.join(' · '))}</div>`
      : '<div class="mt-3 text-[9px] on-accent-soft">A blank page, ready for your first moment.</div>';
    openModal('Story studio', `<div class="grid gap-5 lg:grid-cols-[1fr_1fr]"><div><div class="mb-3 flex items-center justify-between"><div><div class="text-[9px] font-bold uppercase tracking-[1px] text-[var(--color-primary)]">The thread so far</div><p class="mt-1 mb-0 text-[10px] on-accent-soft">A private narrative from your notes. Shape it in your own words.</p></div><span class="rounded-full bg-[var(--color-accent)] px-2 py-1 text-[9px] on-accent">Local only</span></div><label for="storyDraft" class="sr-only">Edit your story</label><textarea id="storyDraft" rows="11" class="w-full resize-y rounded-xl border border-[var(--color-line)] bg-[var(--color-accent)] p-3.5 text-[12px] leading-relaxed text-[var(--color-text)] outline-none focus:border-[var(--color-primary)]">${escapeHTML(state.story || story.text)}</textarea>${sources}<div class="mt-4 flex flex-wrap items-center justify-between gap-2"><span class="text-[9px] on-accent-soft">Notes, decisions & next steps</span><div class="flex gap-2"><button id="copyStory" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold on-accent-soft">Copy</button><button id="saveStory" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary-contrast)]">Save story</button></div></div></div><div><div class="mb-3"><div class="text-[9px] font-bold uppercase tracking-[1px] text-[var(--color-primary)]">The moments behind it</div><p class="mt-1 mb-0 text-[10px] on-accent-soft">Add photos and documents. Images shrink automatically; documents are compressed when your browser supports it.</p></div><div id="storyDropzone" class="rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-accent)] p-4 text-center transition hover:border-[var(--color-primary)]"><input id="storyFileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.pdf,.txt,.md,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" multiple class="hidden"><button id="addStoryFiles" type="button" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[10px] font-semibold text-[var(--color-primary-contrast)]">+ Add photos or files</button><p class="mt-2 mb-0 text-[9px] on-accent-soft">Drop them here · up to 8 at once · max 20 MB each</p></div><div id="storyMediaGrid" class="mt-3 grid max-h-[44vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3"></div><div id="storyStorageInfo" class="mt-3 text-[9px] on-accent-soft">Saved privately in this browser</div></div></div>`);
    panel.classList.remove('max-w-[520px]');
    panel.classList.add('max-w-[900px]');
    $('#addStoryFiles').onclick = () => $('#storyFileInput').click();
    $('#storyFileInput').onchange = event => { addStoryFiles(event.target.files); event.target.value = ''; };
    const dropzone = $('#storyDropzone');
    ['dragenter', 'dragover'].forEach(name => dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.add('ring-2', 'ring-[#b7cbb9]'); }));
    ['dragleave', 'drop'].forEach(name => dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.remove('ring-2', 'ring-[#b7cbb9]'); }));
    dropzone.addEventListener('drop', event => addStoryFiles(event.dataTransfer.files));
    $('#saveStory').onclick = () => { state.story = $('#storyDraft').value.trim(); save(); closeModal(); notify('Your story is saved in this browser.'); };
    $('#copyStory').onclick = async () => {
      const text = $('#storyDraft').value;
      try { await navigator.clipboard.writeText(text); notify('Story copied to clipboard.'); }
      catch (_) { $('#storyDraft').select(); document.execCommand('copy'); notify('Story selected; copy it with your keyboard.'); }
    };
    renderStoryMedia();
  }
  $('#storyBtn')?.addEventListener('click', () => $('.sidebar-link[data-view="Story"]')?.click());
  renderStoryPreview();
  $('#modal')?.addEventListener('click', event => {
    if (event.target.closest('.close-modal') && panel.classList.contains('max-w-[900px]')) {
      panel.classList.remove('max-w-[900px]'); panel.classList.add('max-w-[520px]');
    }
  });

  const viewContent = {
         Decisions: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">A record of what you chose</div><h1 class="font-heading text-[32px] tracking-[-1.2px] font-bold m-0">Decision ledger<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Decisions are first-class. Notes are the evidence.</p></div><div class="rounded-[15px] bg-white border border-[var(--color-line)] overflow-hidden"><div class="px-5 py-4 border-b border-[var(--color-line)] flex items-center justify-between"><div id="decisionCount" role="status" aria-live="polite" class="text-[12px] font-semibold"></div><button id="newDecision" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary-contrast)]">+ Log a decision</button></div><div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] px-5 py-3"><label class="flex items-center gap-2 text-[10px] font-semibold on-accent-soft">Sort<select id="ledgerSort" class="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-[10px]"><option value="newest">Newest first</option><option value="status">By status</option><option value="review">By review date</option></select></label><label class="flex items-center gap-2 text-[10px] font-semibold on-accent-soft"><input id="ledgerHideSuperseded" type="checkbox" class="accent-[var(--color-primary)]">Hide superseded</label><button id="ledgerAcceptAll" type="button" class="rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--color-primary)]">Accept proposed</button></div><div id="ledgerRows"></div><div class="px-5 py-3"><button id="ledgerMore" type="button" hidden class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Show more</button></div></div>`,
    Inbox: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">Unsorted, never forgotten</div><h1 class="font-heading text-[32px] font-bold m-0">Your inbox<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Captures stay here until you decide where they belong.</p></div><div id="inboxRows" class="rounded-[15px] bg-white border border-[var(--color-line)] p-5"></div><button id="inboxCapture" class="mt-4 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">+ Quick capture</button>`,
    Projects: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">Work with a shared thread</div><h1 class="font-heading text-[32px] font-bold m-0">Projects<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Your notes make connections. You decide what becomes a project.</p></div><div class="grid sm:grid-cols-2 gap-4"><div class="rounded-[15px] bg-white border border-[var(--color-line)] p-5"><h2 class="font-heading text-[16px] font-bold m-0">Okta rollout</h2><p class="text-[11px] on-accent-soft mt-1">Customer platform · 12 notes</p><div class="mt-4 pt-3 border-t border-[var(--color-line)] text-[10px] on-accent-soft">1 decision · 3 open tasks</div></div><div class="rounded-[15px] bg-white border border-[var(--color-line)] p-5"><h2 class="font-heading text-[16px] font-bold m-0">Onboarding refresh</h2><p class="text-[11px] on-accent-soft mt-1">Product experience · 8 notes</p><div class="mt-4 pt-3 border-t border-[var(--color-line)] text-[10px] on-accent-soft">2 decisions · 2 open tasks</div></div></div>`,
    People: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">The people behind the work</div><h1 class="font-heading text-[32px] font-bold m-0">People<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">A useful index built from your notes.</p></div><div class="rounded-[15px] bg-white border border-[var(--color-line)] divide-y divide-[#edf0ec]"><div class="p-4"><strong class="text-[12px]">Maya Chen</strong><span class="text-[10px] on-accent-soft ml-2">Security · 9 mentions</span></div><div class="p-4"><strong class="text-[12px]">Jordan Rivera</strong><span class="text-[10px] on-accent-soft ml-2">Customer success · 6 mentions</span></div><div class="p-4"><strong class="text-[12px]">Sam Kim</strong><span class="text-[10px] on-accent-soft ml-2">Product · 4 mentions</span></div></div>`,
    Procedures: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">How you do the work</div><h1 class="font-heading text-[32px] font-bold m-0">Procedures<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Repeated patterns become suggestions. Nothing is created without your say.</p></div><div class="rounded-[15px] bg-white border border-[var(--color-line)] p-5"><span class="text-[9px] on-accent bg-[var(--color-accent)] rounded-full px-2 py-1">Verified · Feb 12</span><h2 class="font-heading text-[17px] font-bold mt-3 mb-1">Weekly customer handoff</h2><ol class="mt-5 space-y-3 text-[12px] text-[var(--color-text)] list-decimal pl-5"><li>Review open customer threads and identify an owner.</li><li>Share the latest account context before the handoff.</li><li>Confirm next action and due date with the new owner.</li></ol><button id="verifyProcedure" class="mt-4 text-[11px] text-[var(--color-primary)] font-semibold">Verify now</button></div>`,
         Search: `<div class="mb-7"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">Answers with receipts</div><h1 class="font-heading text-[32px] font-bold m-0">Search your vault<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Search decisions, captured notes, and tasks stored on this device.</p></div><div class="flex gap-2"><input id="vaultSearch" type="search" autocomplete="off" class="flex-1 rounded-xl border border-[var(--color-line)] bg-white px-4 py-3 text-[13px] outline-none" placeholder="Search decisions, notes, and tasks"><button id="runSearch" class="bg-[var(--color-primary)] text-[var(--color-primary-contrast)] rounded-xl px-5 text-[12px] font-semibold">Search</button></div><div id="savedSearches" class="mt-3 flex flex-wrap items-center gap-1.5"></div><p id="searchCount" role="status" aria-live="polite" class="mt-3 mb-0 text-[10px] text-[var(--color-muted)]"></p><div id="searchResults" class="mt-2"></div>`,
         Story: `<div class="mb-7 flex flex-wrap items-end justify-between gap-4"><div><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">A living thread from your vault</div><h1 class="font-heading text-[32px] tracking-[-1.2px] font-bold m-0">Your story<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Built automatically from your notes, decisions, and next steps. Your words stay in this browser.</p></div><button id="editStory" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Shape the story</button></div><div id="storyViewContent"></div>`,
           Settings: `<div class="mb-6"><div class="text-[11px] uppercase tracking-[1.3px] on-accent-soft font-bold mb-2">Make Note feel like yours</div><h1 class="font-heading text-[32px] font-bold m-0">Settings<span class="text-[var(--color-primary)]">.</span></h1><p class="text-[13px] on-accent-soft mt-2">Personalize your workspace. Your choices stay in this browser.</p></div><div class="max-w-[820px] grid gap-4 lg:grid-cols-2"><section class="rounded-2xl bg-white border border-[var(--color-line)] p-5"><h2 class="m-0 font-heading text-[15px] font-bold">Your profile</h2><label for="profileNameInput" class="mt-4 block text-[10px] font-semibold on-accent-soft">What should we call you?</label><div class="mt-1.5 flex gap-2"><input id="profileNameInput" maxlength="50" value="${escapeHTML(state.profileName)}" class="min-w-0 flex-1 rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><button id="saveProfileName" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Save</button></div><button id="showTutorial" class="mt-4 text-[11px] font-semibold text-[var(--color-primary)]">Show the first-launch guide →</button></section><section class="rounded-2xl bg-white border border-[var(--color-line)] p-5 lg:col-span-2"><h2 class="m-0 font-heading text-[15px] font-bold">Choose a visual theme</h2><p class="mt-1 text-[10px] on-accent-soft">Choose from a smaller set of distinct palettes and styles. Your notes stay unchanged.</p><div class="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(240px,1.25fr)] sm:items-center"><div class="flex items-center gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-accent)] p-3"><span id="themeSelectionSwatch" class="theme-swatch theme-swatch-${state.mood}" style="--swatch-primary:${THEME_CATALOG.find(([id])=>id===state.mood)?.[4][0] || '#176b55'};--swatch-secondary:${THEME_CATALOG.find(([id])=>id===state.mood)?.[4][1] || '#d8eadf'};--swatch-base:${THEME_CATALOG.find(([id])=>id===state.mood)?.[4][2] || '#f4f8f3'}" aria-hidden="true"><i></i><i></i><i></i></span><div class="min-w-0"><div class="text-[9px] uppercase tracking-[.9px] on-accent-soft">Current theme</div><strong id="themeSelectionLabel" class="block truncate text-[12px]">${THEME_CATALOG.find(([id])=>id===state.mood)?.[2] || 'Garden'}</strong></div></div><label class="block"><span class="mb-1.5 block text-[10px] font-semibold on-accent-soft">Choose a theme</span><select id="themeSelect" class="theme-select w-full rounded-xl border border-[var(--color-line)] bg-white px-3 py-3 text-[12px] font-medium outline-none focus:border-[var(--color-primary)]">${THEME_CATALOG.map(([id,icon,title,description])=>`<option value="${id}" ${state.mood===id?'selected':''}>${icon ? `${icon} ` : ''}${title} — ${description}</option>`).join('')}</select></label></div></section><section class="rounded-2xl bg-white border border-[var(--color-line)] p-5 lg:col-span-2"><h2 class="m-0 font-heading text-[15px] font-bold">Workspace features</h2><p class="mt-1 mb-3 text-[10px] on-accent-soft">Turn sections on or off without deleting any saved notes or files.</p><div class="grid gap-2 sm:grid-cols-2">${[['decisions','Decision ledger'],['tasks','Tasks & daily threads'],['story','Automatic Story tab'],['attachments','Photo & document attachments'],['reminders','Reminders & notifications']].map(([key,label])=>`<label class="flex items-center justify-between rounded-xl border border-[var(--color-line)] px-3 py-2.5 text-[11px]"><span>${label}</span><input type="checkbox" class="feature-toggle accent-[#176b55]" data-feature="${key}" ${state.features[key] ? 'checked' : ''}></label>`).join('')}</div></section><section class="rounded-2xl bg-white border border-[var(--color-line)] p-5 lg:col-span-2"><h2 class="m-0 font-heading text-[15px] font-bold">Privacy & reminders</h2><p class="mt-1 text-[10px] on-accent-soft">Your vault is stored locally. Browser alerts are optional; in-app reminders remain available.</p><button id="notificationSettings" class="mt-2 rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] text-[var(--color-primary)] font-semibold">${state.notificationsEnabled ? 'Turn off browser notifications' : 'Enable browser notifications'}</button></section></div>`
  };

  // The ledger rendered every decision at once and had no order but "as stored".
  // It sorts, filters superseded entries and pages at 50 — a year of meetings is
  // several hundred rows of innerHTML otherwise.
  const LEDGER_PAGE = 50;
  let ledgerShown = LEDGER_PAGE;
  let ledgerSort = 'newest';
  let ledgerHideSuperseded = false;

  function ledgerOrder() {
    const rows = state.decisions.map((decision, index) => ({ decision, index }));
    const filtered = ledgerHideSuperseded
      ? rows.filter(item => item.decision[2] !== 'Superseded')
      : rows;
    const sorted = filtered.slice();
    if (ledgerSort === 'status') {
      sorted.sort((a, b) => String(a.decision[2]).localeCompare(String(b.decision[2])) || b.index - a.index);
    } else if (ledgerSort === 'review') {
      const due = item => {
        const meta = item.decision[6] && typeof item.decision[6] === 'object' ? item.decision[6] : {};
        return meta.reviewDue || '9999-12-31';
      };
      sorted.sort((a, b) => String(due(a)).localeCompare(String(due(b))) || b.index - a.index);
    }
    return sorted;
  }

  function renderLedger() {
    const box = $('#ledgerRows');
    if (!box) return;
    const order = ledgerOrder();
    const shown = order.slice(0, ledgerShown);
    const count = $('#decisionCount');
    if (count) {
      const label = ledgerSort === 'status' ? 'by status' : ledgerSort === 'review' ? 'by review date' : 'newest first';
      const hidden = order.length < state.decisions.length ? ` · ${state.decisions.length - order.length} hidden` : '';
      count.textContent = `${order.length} decision${order.length === 1 ? '' : 's'} · ${label}${hidden}`;
    }
    const sortSelect = $('#ledgerSort');
    if (sortSelect) sortSelect.value = ledgerSort;
    const hideToggle = $('#ledgerHideSuperseded');
    if (hideToggle) hideToggle.checked = ledgerHideSuperseded;
    const proposed = state.decisions.filter(decision => decision[2] === 'Proposed').length;
    const bulkAccept = $('#ledgerAcceptAll');
    if (bulkAccept) {
      bulkAccept.textContent = proposed ? `Accept ${proposed} proposed` : 'Nothing proposed';
      bulkAccept.disabled = proposed === 0;
    }
    const more = $('#ledgerMore');
    if (more) {
      more.hidden = order.length <= ledgerShown;
      more.textContent = `Show ${Math.min(LEDGER_PAGE, order.length - ledgerShown)} more of ${order.length}`;
    }
    box.innerHTML = shown.map(({ decision: d, index: i }) => `<article class="ledger-item p-5 border-b border-[var(--color-line)] hover:bg-[var(--color-accent)] cursor-pointer" role="button" tabindex="0" data-index="${i}"><div class="flex gap-3"><span class="font-mono text-[10px] text-[var(--color-primary)] mt-1 shrink-0">${escapeHTML(d[0])}</span><div class="flex-1"><div class="flex flex-wrap items-center gap-2"><h3 class="text-[13px] font-semibold m-0">${escapeHTML(d[1])}</h3><span class="text-[9px] px-1.5 py-[3px] rounded-full bg-[var(--color-accent)] on-accent">${escapeHTML(d[2])}</span></div><p class="text-[11px] on-accent-soft mt-1.5 mb-0">${escapeHTML(d[5])}</p><div class="text-[9px] on-accent-soft mt-2">${escapeHTML(d[3])} · ${escapeHTML(state.profileName || 'You')} · From ${escapeHTML(d[4])}${d[6] && d[6].supersededBy ? ` · replaced by ${escapeHTML(d[6].supersededBy)}` : ''}${d[6] && d[6].supersedes ? ` · replaces ${escapeHTML(d[6].supersedes)}` : ''}</div></div><span class="on-accent-soft">›</span></div></article>`).join('') || '<p class="p-5 text-[12px] on-accent-soft">No decisions yet. Log the first one to start your ledger.</p>';
    $$('.ledger-item', box).forEach(row => {
      row.onclick = () => decisionDetail(Number(row.dataset.index));
      row.onkeydown = event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        decisionDetail(Number(row.dataset.index));
      };
    });
    $('#newDecision')?.addEventListener('click', newDecision);
    $('#ledgerMore')?.addEventListener('click', () => { ledgerShown += LEDGER_PAGE; renderLedger(); });
    $('#ledgerSort')?.addEventListener('change', event => { ledgerSort = event.target.value; ledgerShown = LEDGER_PAGE; renderLedger(); });
    $('#ledgerHideSuperseded')?.addEventListener('change', event => { ledgerHideSuperseded = event.target.checked; ledgerShown = LEDGER_PAGE; renderLedger(); });
    $('#ledgerAcceptAll')?.addEventListener('click', acceptAllProposals);
  }

  function acceptAllProposals() {
    const proposals = state.decisions.filter(decision => decision[2] === 'Proposed');
    if (!proposals.length) {
      notify('Nothing is waiting to be accepted.');
      return;
    }
    remember(`Accepted ${proposals.length} proposed decision${proposals.length === 1 ? '' : 's'}`);
    proposals.forEach(decision => { decision[2] = 'Accepted'; });
    save();
    renderLedger();
    renderStats();
    renderRadar();
    notify(`${proposals.length} decision${proposals.length === 1 ? '' : 's'} accepted.`, { action: 'Undo', onAction: applyUndo });
  }

  function decisionDetail(i, query = '') {
         const d = state.decisions[i];
     if (!d) return;
     const meta = d[6] && typeof d[6] === 'object' ? d[6] : (d[6] = { confidence: 'Confirmed', alternatives: '', reviewDue: '' });
           const linkedTasks = state.tasks.filter(task => task.decisionId === d[0]);
      const linkedNote = meta.sourceNoteId ? state.inbox.find(note => note.id === meta.sourceNoteId) : null;
     const tasksMarkup = linkedTasks.length ? linkedTasks.map(task => `<div class="flex items-center justify-between gap-2 border-t border-[var(--color-line)] py-2 text-[11px]"><span>${escapeHTML(task.text)}${task.owner ? ` <span class="on-accent-soft">· ${escapeHTML(task.owner)}</span>` : ''}</span><span class="text-[9px] ${task.done ? 'text-[var(--color-primary)]' : 'text-[var(--color-warn)]'}">${task.done ? 'Done' : 'Open'}</span></div>`).join('') : '<p class="text-[10px] on-accent-soft">No linked follow-up yet.</p>';
     openModal(d[1], `<div class="flex items-center justify-between mb-4"><span class="font-mono text-[11px] text-[var(--color-primary)]">${escapeHTML(d[0])}</span><span class="text-[10px] px-2 py-1 rounded-full bg-[var(--color-accent)] on-accent">${escapeHTML(d[2])}</span></div><div class="grid grid-cols-2 gap-3 mb-4"><div class="bg-[var(--color-accent)] rounded-lg p-3"><div class="text-[9px] uppercase tracking-wider on-accent-soft">Recorded</div><div class="text-[11px] mt-1">${escapeHTML(d[3])}</div></div><div class="bg-[var(--color-accent)] rounded-lg p-3"><div class="text-[9px] uppercase tracking-wider on-accent-soft">Confidence</div><div class="text-[11px] mt-1">${escapeHTML(meta.confidence || 'Confirmed')}</div></div></div><p class="text-[12px] leading-relaxed text-[var(--color-text)]">${escapeHTML(d[5])}</p>${meta.alternatives ? `<div class="mt-3 rounded-lg bg-[var(--color-accent)] p-3"><div class="text-[9px] uppercase tracking-wider on-accent-soft">Alternatives considered</div><p class="text-[11px] mt-1 mb-0">${escapeHTML(meta.alternatives)}</p></div>` : ''}${linkedNote ? `<button type="button" id="openDecisionSource" class="mt-3 text-[10px] text-[var(--color-primary)] font-semibold">Open source meeting note →</button>` : ''}<div class="mt-2 flex flex-wrap gap-3"><button type="button" id="searchDecisionContext" class="text-[10px] font-semibold text-[var(--color-primary)]">Find related context</button><button type="button" id="exportDecisionThread" class="text-[10px] font-semibold text-[var(--color-primary)]">Export this thread</button><button type="button" id="printDecisionThread" class="text-[10px] font-semibold text-[var(--color-primary)]">Print this thread</button></div><div class="mt-4 rounded-xl border border-[var(--color-line)] p-3"><div class="flex items-center justify-between gap-2"><h3 class="m-0 text-[11px] font-semibold">Follow-through</h3><span class="text-[9px] on-accent-soft">${linkedTasks.filter(task => !task.done).length} open</span></div>${tasksMarkup}<button type="button" id="linkDecisionTask" class="mt-2 text-[10px] font-semibold text-[var(--color-primary)]">+ Link a next step</button></div><div class="mt-4 grid gap-3 sm:grid-cols-2"><label class="text-[10px] font-semibold">Check-in<select id="decisionHealth" class="mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-2 text-[11px]"><option ${meta.health !== 'Needs attention' ? 'selected' : ''}>On track</option><option ${meta.health === 'Needs attention' ? 'selected' : ''}>Needs attention</option></select></label><label class="text-[10px] font-semibold">Review date<input id="decisionReviewDue" type="date" value="${escapeHTML(meta.reviewDue || '')}" class="mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-2 text-[11px]"></label></div><button id="remindReview" type="button" class="mt-3 rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]">Remind me 3 days before the review</button><div class="mt-4 rounded-xl border border-[var(--color-line)] p-3"><h3 class="m-0 text-[11px] font-semibold">What this replaces</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">Link the decision this one supersedes. The older entry is marked Superseded and points back here.</p><label class="block text-[10px] font-semibold">Supersedes<select id="decisionSupersedes" class="mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-white px-2 py-2 text-[11px]"><option value="">Nothing — this stands on its own</option>${state.decisions.filter(other => other[0] !== d[0]).map(other => `<option value="${escapeHTML(other[0])}" ${meta.supersedes === other[0] ? 'selected' : ''}>${escapeHTML(other[0])} · ${escapeHTML(String(other[1]).slice(0, 48))}</option>`).join('')}</select></label>${meta.supersededBy ? `<button type="button" id="openSuccessor" class="mt-2 text-[10px] font-semibold text-[var(--color-primary)]">Replaced by ${escapeHTML(meta.supersededBy)} — open it →</button>` : ''}${meta.supersedes ? `<div class="mt-1 text-[10px] on-accent-soft">This entry replaced ${escapeHTML(meta.supersedes)}.</div>` : ''}</div>${attachmentMarkup('decision', d[0])}${filePicker('decisionDetailFiles', 'Attach evidence')}<div class="flex flex-wrap gap-2 mt-4"><button id="saveDecisionCheckin" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]">Save check-in</button>${d[2] === 'Proposed' ? '<button id="approveDecision" class="rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-contrast)] px-3 py-2 text-[10px] font-semibold">Accept decision</button>' : ''}</div>`);
           $('#openDecisionSource')?.addEventListener('click', () => { closeModal(); noteDetail(state.inbox.indexOf(linkedNote)); });
      $('#searchDecisionContext')?.addEventListener('click', () => searchDecisionContext(d));
      $('#exportDecisionThread')?.addEventListener('click', () => exportDecisionThread(d, linkedNote, linkedTasks));
      $('#printDecisionThread')?.addEventListener('click', () => printDocument('modal'));
      // G5: a check-in reminder that follows the decision's own review date.
      $('#remindReview')?.addEventListener('click', () => {
        const reviewDue = meta.reviewDue;
        if (!reviewDue) {
          notify('Set a review date first, then I can remind you before it.');
          return;
        }
        const when = new Date(`${reviewDue}T09:00:00`);
        when.setDate(when.getDate() - 3);
        if (when.getTime() < Date.now()) when.setTime(Date.now() + 60 * 60_000);
        remember('Review reminder added');
        state.reminders.push({
          id: Date.now(),
          text: `Review ${d[0]} · ${String(d[1] || '').slice(0, 60)}`,
          due: when.toISOString(),
          done: false,
          decisionId: d[0]
        });
        save();
        renderNotificationBadge();
        scheduleReminderCheck();
        closeModal();
        notify(`Reminder set for ${when.toLocaleDateString()}, three days before the review.`, { action: 'Undo', onAction: applyUndo });
      });
      if (query) markMatch(panel, query);
      $('#openSuccessor')?.addEventListener('click', () => {
        const successor = state.decisions.findIndex(decision => decision[0] === meta.supersededBy);
        if (successor >= 0) decisionDetail(successor);
      });
      $('#linkDecisionTask')?.addEventListener('click', () => openFollowup(i));
     $('#saveDecisionCheckin')?.addEventListener('click', () => {
       const previousId = $('#decisionSupersedes')?.value || '';
       const changedChain = previousId !== (meta.supersedes || '');
       if (changedChain) {
         remember('Decision chain changed');
         // Unlink the old predecessor so it stops pointing at this entry.
         if (meta.supersedes) {
           const old = state.decisions.find(decision => decision[0] === meta.supersedes);
           const oldMeta = old && old[6] && typeof old[6] === 'object' ? old[6] : null;
           if (oldMeta && oldMeta.supersededBy === d[0]) {
             delete oldMeta.supersededBy;
             if (old[2] === 'Superseded') old[2] = 'Accepted';
           }
         }
         meta.supersedes = previousId;
         if (previousId) {
           const previous = state.decisions.find(decision => decision[0] === previousId);
           if (previous) {
             previous[6] = previous[6] && typeof previous[6] === 'object' ? previous[6] : {};
             previous[6].supersededBy = d[0];
             previous[2] = 'Superseded';
           }
         }
       }
       meta.health = $('#decisionHealth').value; meta.reviewDue = $('#decisionReviewDue').value; save(); closeModal(); renderLedger(); renderRadar(); notify(changedChain ? 'Decision chain updated.' : 'Decision check-in saved.', { action: changedChain ? 'Undo' : undefined, onAction: changedChain ? applyUndo : undefined }); });
     $('#decisionDetailFiles').onchange = async event => { try { await storeFiles(event.target.files, 'decision', d[0]); closeModal(); decisionDetail(i); } catch (error) { notify(error.message || 'Could not attach files.'); } };
    $('#approveDecision')?.addEventListener('click', () => {
      remember('Decision accepted');
      d[2] = 'Accepted';
      save();
      closeModal();
      renderLedger();
      renderRadar();
      notify('Decision accepted and added to your ledger.', { action: 'Undo', onAction: applyUndo });
    });
  }

  // The same decision gets logged twice from two meetings. This warns, and the
  // person decides — it does not block, because two similar decisions can be real.
  function findSimilarDecision(title) {
    if (!window.TaskMeetSearch?.similarity) return null;
    let best = null;
    (state.decisions || []).forEach(decision => {
      const score = window.TaskMeetSearch.similarity(title, decision[1]);
      if (score >= 0.6 && (!best || score > best.score)) best = { score, decision };
    });
    return best;
  }

  function confirmDuplicate(title) {
    const similar = findSimilarDecision(title);
    if (!similar) return Promise.resolve(true);
    return new Promise(resolve => {
      openModal('That looks familiar', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">“${escapeHTML(title)}” reads ${Math.round(similar.score * 100)}% like an entry you already have. Two similar decisions can both be real — this is a check, not a block.</p><div class="mt-3 rounded-xl border border-[var(--color-line)] p-3"><div class="font-mono text-[10px] text-[var(--color-primary)]">${escapeHTML(similar.decision[0])} · ${escapeHTML(similar.decision[2])}</div><div class="mt-1 text-[12px] font-semibold">${escapeHTML(similar.decision[1])}</div><div class="mt-1 text-[10px] on-accent-soft">${escapeHTML(String(similar.decision[5] || '').slice(0, 160))}</div></div><div class="mt-4 flex flex-wrap justify-end gap-2"><button id="dupCancel" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Cancel</button><button id="dupOpenExisting" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Open the existing one</button><button id="dupAddAnyway" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Add it anyway</button></div>`);
      $('#dupCancel').onclick = () => { closeModal(); resolve(false); };
      $('#dupOpenExisting').onclick = () => { closeModal(); decisionDetail(state.decisions.indexOf(similar.decision)); resolve(false); };
      $('#dupAddAnyway').onclick = () => { closeModal(); resolve(true); };
    });
  }

  function newDecision() {
    const nextId = nextDecisionId();
    openModal('Log a decision', `<label class="block text-[10px] font-semibold on-accent-soft mb-1.5">Decision title</label><input id="decisionTitle" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="What did you decide?"><label class="block text-[10px] font-semibold on-accent-soft mt-4 mb-1.5">Context and rationale</label><textarea id="decisionBody" rows="3" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="Why this, and what did you consider?"></textarea><label class="block text-[10px] font-semibold on-accent-soft mt-3 mb-1.5">Alternatives considered (optional)</label><textarea id="decisionAlternatives" rows="2" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="What else was on the table?"></textarea><div class="mt-3 grid gap-3 sm:grid-cols-2"><label class="text-[10px] font-semibold">Confidence<select id="decisionConfidence" class="mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-[11px]"><option>Tentative</option><option selected>Confirmed</option></select></label><label class="text-[10px] font-semibold">Review date<input id="decisionReviewDate" type="date" class="mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-white px-3 py-2 text-[11px]"></label></div>${filePicker('decisionFiles')}<div class="flex justify-between items-center mt-4"><span class="text-[10px] on-accent-soft">Next ID: ${nextId}</span><button id="saveDecision" class="bg-[var(--color-primary)] text-[var(--color-primary-contrast)] rounded-lg px-4 py-2.5 text-[11px] font-semibold">Save as proposed</button></div>`);
         $('#saveDecision').onclick = async () => {
      const title = $('#decisionTitle').value.trim();
      if (!title) {
        $('#decisionTitle').focus();
        return;
      }
      if (!(await confirmDuplicate(title))) return;
             state.decisions.unshift([nextId, title, 'Proposed', new Date().toLocaleDateString(), 'Quick capture', $('#decisionBody').value.trim() || 'New decision, awaiting review.', { confidence: $('#decisionConfidence').value, alternatives: $('#decisionAlternatives').value.trim(), reviewDue: $('#decisionReviewDate').value, health: 'On track' }]);
       await storeFiles($('#decisionFiles').files, 'decision', nextId);
       save();
      closeModal();
      renderLedger();
      renderRadar();
      notify('Decision saved as proposed.');
    };
  }

    function noteDetail(index) {
     const note = state.inbox[index];
     if (!note) return;
     const relatedTasks = state.tasks.filter(task => task.sourceNoteId === note.id || task.context === note.id);
     const relatedDecisions = state.decisions.filter(decision => decision[6]?.sourceNoteId === note.id);
     openModal(note.type || 'Note', `<div class="flex items-center justify-between gap-3"><div class="text-[9px] on-accent-soft">${escapeHTML(note.date || 'Captured locally')} · Stored on this device</div><button type="button" id="toggleNotePin" class="rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--color-primary)]">${note.pinned ? '★ Pinned · unpin' : '☆ Pin note'}</button></div><p class="mt-3 whitespace-pre-wrap text-[12px] leading-relaxed">${escapeHTML(note.text)}</p>${relatedDecisions.length ? `<div class="mt-4"><h3 class="text-[11px] font-semibold">Decisions from this note</h3>${relatedDecisions.map(item => `<div class="py-2 text-[11px]">${escapeHTML(item[0])} · ${escapeHTML(item[1])} · ${escapeHTML(item[2])}</div>`).join('')}</div>` : ''}${relatedTasks.length ? `<div class="mt-4"><h3 class="text-[11px] font-semibold">Related follow-ups</h3>${relatedTasks.map(task => `<div class="py-2 text-[11px]">${escapeHTML(task.text)} · ${task.done ? 'Done' : 'Open'}</div>`).join('')}</div>` : ''}${attachmentMarkup('note', note.id)}${filePicker('noteDetailFiles', 'Attach evidence')}`);
         $('#toggleNotePin').onclick = () => { note.pinned = !note.pinned; save(); closeModal(); renderInbox(); notify(note.pinned ? 'Note pinned to the top of your inbox.' : 'Note unpinned.'); };
     $('#noteDetailFiles').onchange = async event => { try { await storeFiles(event.target.files, 'note', note.id); closeModal(); noteDetail(index); } catch (error) { notify(error.message || 'Could not attach files.'); } };
   }

   function renderInbox() {
    const box = $('#inboxRows');
    if (!box) return;
                                       const orderedNotes = state.inbox.map((item, originalIndex) => ({ item, originalIndex })).sort((a, b) => Number(Boolean(b.item.pinned)) - Number(Boolean(a.item.pinned)));
     box.innerHTML = orderedNotes.length ? orderedNotes.map(({ item, originalIndex: i }) => `<article class="inbox-item p-4 rounded-xl border border-[var(--color-line)] mb-3" data-note-index="${i}"><div class="flex items-start justify-between gap-3"><div class="min-w-0 flex-1"><button type="button" class="open-inbox-note text-left text-[13px] font-medium" data-index="${i}">${item.pinned ? '★ ' : ''}${escapeHTML(item.text)}</button><p class="text-[10px] on-accent-soft mt-2">${escapeHTML(item.type)} · ${escapeHTML(item.date)}${item.pinned ? ' · Pinned' : ''}</p>${attachmentMarkup('note', item.id)}${filePicker(`inboxFiles${i}`, 'Attach to note')}</div><div class="flex shrink-0 items-center gap-2"><button type="button" class="pin-inbox-note text-[10px] text-[var(--color-primary)]" data-index="${i}" aria-label="${item.pinned ? 'Unpin note' : 'Pin note'}">${item.pinned ? 'Unpin' : 'Pin'}</button><button class="dismiss-item" data-index="${i}">Dismiss</button></div></div></article>`).join('') : '<p class="text-[12px] on-accent-soft m-0">Your inbox is clear. Use Quick capture to save a thought.</p>';
         state.inbox.forEach((item, index) => {
       const input = $(`#inboxFiles${index}`, box);
       input?.addEventListener('change', async () => { try { await storeFiles(input.files, 'note', item.id); renderInbox(); } catch (error) { notify(error.message || 'Could not add those files.'); } });
     });
                  $$('.open-inbox-note', box).forEach(button => button.onclick = () => noteDetail(Number(button.dataset.index)));
     $$('.pin-inbox-note', box).forEach(button => button.onclick = () => {
       const note = state.inbox[Number(button.dataset.index)];
       if (!note) return;
       note.pinned = !note.pinned;
       save(); renderInbox();
       notify(note.pinned ? 'Note pinned to the top of your inbox.' : 'Note unpinned.');
     });
       $$('.dismiss-item', box).forEach(b => b.onclick = () => {
        const index = Number(b.dataset.index);
        if (!state.inbox[index]) return;
        remember('Inbox item dismissed');
        state.inbox.splice(index, 1);
       save();
       renderInbox();
       notify('Inbox item dismissed.', { action: 'Undo', onAction: applyUndo });
     });
    $('#inboxCapture')?.addEventListener('click', capture);
  }

  function exportDecisionThread(decision, sourceNote, linkedTasks) {
    const markdown = window.TaskMeetMarkdown
      ? window.TaskMeetMarkdown.thread(decision, linkedTasks, sourceNote)
      : [decision[1], decision[5]].filter(Boolean).join('\n\n');
    downloadBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), `${decision[0].toLowerCase()}-thread.md`);
    notify('Decision thread exported as Markdown.');
  }

  function searchDecisionContext(decision) {
    const terms = new Set(String(`${decision[1]} ${decision[5]}`).toLowerCase().match(/[a-z0-9]{3,}/g) || []);
    const score = text => {
      const words = String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
      return words.filter(word => terms.has(word)).length;
    };
    const notes = state.inbox.map(note => ({ type: 'Note', title: note.text, score: score(note.text), note }));
    const tasks = state.tasks.map(task => ({ type: 'Follow-up', title: task.text, score: score(`${task.text} ${task.context || ''} ${task.owner || ''}`), task }));
    const matches = [...notes, ...tasks].filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
    openModal('Related context', matches.length ? `<p class="mt-0 text-[11px] on-accent-soft">Local matches for “${escapeHTML(decision[1])}”, ranked by shared words.</p><div class="max-h-[55vh] space-y-2 overflow-y-auto">${matches.map((item, index) => `<button type="button" class="context-match w-full rounded-xl border border-[var(--color-line)] p-3 text-left" data-match="${index}"><span class="text-[9px] font-bold uppercase tracking-wider text-[var(--color-primary)]">${item.type}${item.task?.waitingOn ? ` · Waiting on ${escapeHTML(item.task.waitingOn)}` : ''}</span><span class="mt-1 block text-[11px] font-semibold">${escapeHTML(item.title.slice(0, 220))}</span></button>`).join('')}</div>` : '<p class="m-0 text-[11px] on-accent-soft">No related notes or follow-ups found. Add more context to this decision to improve matches.</p>');
    $$('.context-match', panel).forEach(button => button.onclick = () => {
      const item = matches[Number(button.dataset.match)];
      if (!item) return;
      closeModal();
      if (item.note) noteDetail(state.inbox.indexOf(item.note));
      else { taskFilter = 'all'; $('.sidebar-link[data-view="Today"]')?.click(); notify(`Follow-up: ${item.task.text}${item.task.waitingOn ? ` · Waiting on ${item.task.waitingOn}` : ''}`); }
    });
  }

  function getSearchIndex() {
    if (!searchIndex) {
      searchIndex = window.TaskMeetSearch ? window.TaskMeetSearch.build(state) : null;
      persistSearchIndex();
    }
    return searchIndex;
  }

  let searchPersistTimer = null;

  // Building the index costs ~100 ms at 300 records and ~1.3 s at 6,000, so a
  // matching copy in IndexedDB is loaded instead of rebuilt. The fingerprint is
  // a hash of ids and text lengths, which is cheap to compute on every load.
  async function warmSearchIndex() {
    const store = window.TaskMeetSearchStore;
    if (!store || !window.TaskMeetSearch) return;
    try {
      const stored = await store.load();
      if (!stored || stored.fingerprint !== store.fingerprint(state)) return;
      const restored = store.deserialize(stored);
      if (restored) searchIndex = restored;
    } catch (_) {
      // A missing or blocked IndexedDB just means the index is rebuilt.
    }
  }

  function persistSearchIndex() {
    const store = window.TaskMeetSearchStore;
    if (!store || !searchIndex) return;
    window.clearTimeout(searchPersistTimer);
    searchPersistTimer = window.setTimeout(() => {
      try {
        store.save(store.serialize(searchIndex, state)).catch(() => {});
      } catch (_) {
        // Persisting is an optimisation; failing it must not surface to the user.
      }
    }, 1200);
  }

  function openSearchHit(type, index, query = '') {
    if (type === 'attachment') {
      const item = (state.storyMedia || [])[index];
      if (!item) return;
      const ownerIndex = item.ownerType === 'decision'
        ? state.decisions.findIndex(decision => decision[0] === item.ownerId)
        : -1;
      if (ownerIndex >= 0) decisionDetail(ownerIndex, query);
      else if (item.ownerType === 'note') {
        const noteIndex = state.inbox.findIndex(note => String(note.id) === String(item.ownerId));
        if (noteIndex >= 0) noteDetail(noteIndex);
        else notify(`“${item.name}” is attached to a note that is no longer here.`);
      } else {
        notify(`“${item.name}” · ${item.text ? item.text.slice(0, 120) : 'no text captured'}`);
      }
      return;
    }
    if (type === 'decision') decisionDetail(index, query);
    else if (type === 'note') noteDetail(index);
    else if (type === 'reminder') showNotifications();
    else {
      taskFilter = 'all';
      $('.sidebar-link[data-view="Today"]')?.click();
      renderTasks();
      const task = state.tasks[index];
      flashRow(task);
      notify(`Follow-up: ${task?.text || ''}`);
    }
  }

  // Wrap the first occurrence of a search term and bring it into view, so a hit
  // opens at the sentence that matched rather than at the top of a long entry.
  function markMatch(root, query) {
    if (!root || !query) return;
    const terms = (window.TaskMeetSearch?.tokenize ? window.TaskMeetSearch.tokenize(query) : [])
      .filter(term => term.length > 2)
      .slice(0, 3);
    if (!terms.length) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: node => (node.parentElement?.closest('script,style,mark') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const lower = node.nodeValue.toLowerCase();
      const hit = terms.map(term => lower.indexOf(term)).filter(at => at >= 0).sort((a, b) => a - b)[0];
      if (hit === undefined) continue;
      const term = terms.find(item => lower.indexOf(item) === hit) || '';
      const range = document.createRange();
      range.setStart(node, hit);
      range.setEnd(node, Math.min(node.nodeValue.length, hit + term.length));
      const mark = document.createElement('mark');
      mark.className = 'search-flash';
      range.surroundContents(mark);
      mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
  }

  function flashRow(task) {
    if (!task) return;
    const rows = [...document.querySelectorAll('#taskList > div')];
    const row = rows.find(item => item.textContent.includes(task.text));
    if (!row) return;
    row.classList.add('search-flash-row');
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    window.setTimeout(() => row.classList.remove('search-flash-row'), 2200);
  }

  function bindSearch() {
    const input = $('#vaultSearch');
    const results = $('#searchResults');
    if (!input || !results) return;
    const rememberSearch = query => {
      const text = query.trim();
      if (text.length < 2) return;
      const saved = Array.isArray(state.savedSearches) ? state.savedSearches.filter(item => item !== text) : [];
      state.savedSearches = [text, ...saved].slice(0, 8);
      save();
      renderSavedSearches();
    };

    const renderSavedSearches = () => {
      const box = $('#savedSearches');
      if (!box) return;
      const saved = Array.isArray(state.savedSearches) ? state.savedSearches : [];
      box.innerHTML = saved.length
        ? `<span class="text-[9px] uppercase tracking-wider on-accent-soft">Recent</span>` + saved.map(query => `<span class="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1"><button type="button" class="saved-search text-[10px] font-semibold text-[var(--color-primary)]" data-query="${escapeHTML(query)}">${escapeHTML(query)}</button><button type="button" class="forget-search text-[10px] on-accent-soft" data-query="${escapeHTML(query)}" aria-label="Forget ${escapeHTML(query)}">×</button></span>`).join('')
        : '';
      $$('.saved-search', box).forEach(button => button.onclick = () => {
        input.value = button.dataset.query;
        run();
      });
      $$('.forget-search', box).forEach(button => button.onclick = () => {
        state.savedSearches = (state.savedSearches || []).filter(item => item !== button.dataset.query);
        save();
        renderSavedSearches();
      });
    };

    const run = () => {
      const query = input.value.trim();
      if (!query) {
        results.innerHTML = '<p class="text-[11px] leading-relaxed on-accent-soft">Type a word or phrase to search your local vault. Quotes match an exact phrase, <code class="font-mono text-[10px]">type:decision</code> narrows by kind, and <code class="font-mono text-[10px]">rev*</code> matches a prefix. Nothing leaves this device.</p>';
        return;
      }
      const index = getSearchIndex();
      const hits = index ? index.search(query, { limit: 40 }) : [];
      const label = { decision: 'decision', note: 'note', task: 'task', reminder: 'reminder' };
      const status = $('#searchCount');
      const corrected = hits.find(hit => hit.corrected)?.corrected || '';
      if (status) {
        status.textContent = hits.length
          ? `${hits.length} result${hits.length === 1 ? '' : 's'} for “${query}”${corrected ? ` — no exact match, showing “${corrected}”` : ''}`
          : `No results for “${query}”`;
      }
      results.innerHTML = hits.length
        ? `<p class="mb-2 text-[10px] on-accent-soft">${hits.length} result${hits.length === 1 ? '' : 's'} · best match first · ranked on this device</p>` + hits.map(hit => `<button type="button" class="search-hit mb-2 block w-full rounded-xl border border-[var(--color-line)] bg-white p-4 text-left hover:bg-[var(--color-accent)]" data-type="${hit.type}" data-index="${hit.index}"><span class="text-[9px] font-bold uppercase tracking-wider text-[var(--color-primary)]">${label[hit.type] || hit.type}</span><h3 class="mt-1 mb-1 text-[13px] font-semibold">${escapeHTML(hit.title)}</h3><p class="m-0 text-[11px] leading-relaxed on-accent-soft">${hit.snippet}</p></button>`).join('')
        : '<p class="text-[11px] on-accent-soft">No matching notes, decisions, tasks, or reminders. Try fewer words.</p>';
      $$('.search-hit', results).forEach(button => button.onclick = () => openSearchHit(button.dataset.type, Number(button.dataset.index), query));
      if (hits.length) rememberSearch(query);
    };
    // 150 ms of quiet before searching: the index is fast but not free, and every
    // keystroke used to rebuild the whole result list.
    let searchTimer = null;
    input.oninput = () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(run, 150);
    };
    $('#runSearch').onclick = run;
    input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); run(); } };
    renderSavedSearches();
    run();
  }

  function renderStoryView() {
    const target = $('#storyViewContent');
    if (!target) return;
    revokeStoryObjectUrls();
    const story = (window.NoteLens || window.DayDocLens)?.makeStory(state) || { text: 'Add a note, decision, or task to begin your story.', sources: [] };
    const items = state.storyMedia;
    target.innerHTML = `<section class="rounded-2xl border border-[var(--color-line)] bg-[var(--color-accent)] p-6 sm:p-8"><div class="text-[10px] uppercase tracking-[1px] font-bold text-[var(--color-primary)]">The story so far · generated from your vault</div><div class="mt-4 max-w-3xl whitespace-pre-line font-heading text-[18px] leading-[1.8] text-[var(--color-text)]"></div><div class="mt-5 border-t border-[var(--color-line)] pt-3 text-[10px] on-accent-soft">${story.sources.length ? `Drawn from ${escapeHTML(story.sources.join(' · '))}` : 'Your story updates as you add notes, decisions, and tasks.'}</div></section><section class="mt-6 rounded-2xl border border-[var(--color-line)] bg-white p-5"><div class="flex flex-wrap items-center justify-between gap-3"><div><h2 class="m-0 font-heading text-[16px] font-bold">Photos & documents</h2><p class="mb-0 mt-1 text-[11px] on-accent-soft">Attach files to any note, decision, or task. Images are optimized before local storage.</p></div><button type="button" id="storyTabAddFiles" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold text-[var(--color-primary)]">＋ Add to story</button><input id="storyTabFiles" type="file" multiple accept="image/*,.pdf,.txt,.md,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" class="sr-only" aria-label="Attach files to your story"></div><div id="storyAttachmentGrid" class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3"></div><div class="mt-3 text-[9px] on-accent-soft">${items.length} files · ${formatBytes(items.reduce((sum, item) => sum + item.size, 0))} stored in this browser</div></section>`;
    $('.whitespace-pre-line', target).textContent = state.story?.trim() || story.text;
    const grid = $('#storyAttachmentGrid', target);
    grid.innerHTML = items.length ? items.map(item => `<article class="rounded-xl border border-[var(--color-line)] p-3"><div class="flex items-start gap-3">${item.type === 'image' ? `<div class="story-thumb h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-[var(--color-accent)]" data-id="${escapeHTML(item.id)}"></div>` : `<div class="flex h-16 w-20 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent)] text-[10px] font-bold on-accent-soft">${escapeHTML(item.name.split('.').pop().toUpperCase().slice(0, 5))}</div>`}<div class="min-w-0 flex-1"><div class="truncate text-[11px] font-semibold" title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</div><div class="mt-1 text-[9px] on-accent-soft">${escapeHTML(item.ownerType || 'story')} · ${formatBytes(item.size)}${item.compressed ? ' · optimized' : ''}</div><div class="mt-2 flex flex-wrap gap-3"><button class="download-attachment text-[10px] font-semibold text-[var(--color-primary)]" data-id="${escapeHTML(item.id)}">Open / download</button>${item.type === 'audio' ? `<button class="transcribe-attachment text-[10px] font-semibold text-[var(--color-primary)]" data-id="${escapeHTML(item.id)}">${item.text ? 'Transcribe again' : 'Transcribe'}</button>` : ''}</div></div></div></article>`).join('') : '<p class="m-0 text-[11px] on-accent-soft">No attachments yet. Add them from a quick capture, task, decision, or here.</p>';
    $('#storyTabAddFiles', target).onclick = () => $('#storyTabFiles', target).click();
    $('#storyTabFiles', target).onchange = async event => { try { await storeFiles(event.target.files, 'story', 'story'); renderStoryView(); } catch (error) { notify(error.message || 'Could not add those files.'); } };
    items.filter(item => item.type === 'image').forEach(async item => {
      const thumb = $$('.story-thumb', target).find(element => element.dataset.id === String(item.id));
      if (!thumb) return;
      try {
        const record = await getStoryMedia(item.id);
        if (record && thumb.isConnected) {
          const image = document.createElement('img');
          image.src = URL.createObjectURL(record.blob);
          storyObjectUrls.add(image.src);
          image.alt = item.caption || item.name;
          image.loading = 'lazy';
          image.decoding = 'async';
          image.className = 'h-full w-full object-cover';
          thumb.append(image);
        }
      } catch (_) { /* Keep the file tile if preview is unavailable. */ }
    });
  }

  function exportLedgerCsv() {
    const decisions = state.decisions || [];
    if (!decisions.length) {
      notify('The ledger is empty.');
      return;
    }
    const header = ['id', 'title', 'status', 'recorded', 'source', 'confidence', 'health', 'review_due', 'supersedes', 'superseded_by', 'open_follow_ups', 'rationale'];
    const rows = decisions.map(decision => {
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      const openTasks = (state.tasks || []).filter(task => task.decisionId === decision[0] && !task.done).length;
      return [
        decision[0], decision[1], decision[2], decision[3], decision[4],
        meta.confidence || 'Confirmed', meta.health || 'On track', meta.reviewDue || '',
        meta.supersedes || '', meta.supersededBy || '', openTasks, decision[5] || ''
      ];
    });
    // RFC 4180: every field quoted, quotes doubled, CRLF between rows.
    const table = [header, ...rows];
    const csvText = window.TaskMeetFormat
      ? window.TaskMeetFormat.csv(table)
      : table.map(row => row.map(cell => `"${String(cell == null ? '' : cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    downloadBlob(new Blob([csvText], { type: 'text/csv;charset=utf-8' }), `taskmeet-ledger-${new Date().toISOString().slice(0, 10)}.csv`);
    notify(`${decisions.length} decisions exported as CSV.`);
  }

  // Turning encryption on: confirm the consequence, take a passphrase twice, then
  // rewrite the vault as an envelope.
  function enableEncryption() {
    openModal('Encrypt this vault', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">The vault will be stored encrypted with a passphrase you choose. <strong>The passphrase is not stored anywhere.</strong> If you lose it, the vault cannot be recovered — export a backup first if that risk is not acceptable.</p><label class="mt-3 block text-[10px] font-semibold on-accent-soft">Passphrase (at least 8 characters)</label><input id="encPass" type="password" autocomplete="new-password" class="mt-1 w-full rounded-lg border border-[var(--color-line)] px-3 py-2 text-[12px]"><label class="mt-3 block text-[10px] font-semibold on-accent-soft">Again</label><input id="encPass2" type="password" autocomplete="new-password" class="mt-1 w-full rounded-lg border border-[var(--color-line)] px-3 py-2 text-[12px]"><p id="encMessage" role="status" aria-live="polite" class="mt-2 mb-0 text-[11px] text-[var(--color-danger)]"></p><div class="mt-4 flex justify-end gap-2"><button id="encCancel" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Cancel</button><button id="encGo" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Encrypt</button></div>`);
    $('#encCancel').onclick = closeModal;
    $('#encGo').onclick = async () => {
      const first = $('#encPass').value;
      const second = $('#encPass2').value;
      const message = $('#encMessage');
      if (first.length < 8) { message.textContent = 'Use at least eight characters.'; return; }
      if (first !== second) { message.textContent = 'The two passphrases differ.'; return; }
      const button = $('#encGo');
      button.disabled = true;
      button.textContent = 'Encrypting…';
      try {
        const sealed = window.TaskMeetVault.seal(state);
        const payload = await window.TaskMeetCrypto.encrypt(sealed, first);
        vaultKey = first;
        localStorage.setItem(STORAGE_KEY, payload);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        localStorage.removeItem(STAGING_KEY);
        lastSavedPayload = payload;
        closeModal();
        renderVaultSecurity();
        notify('Vault encrypted. Keep the passphrase somewhere safe — there is no recovery.');
      } catch (error) {
        message.textContent = error.message || 'Could not encrypt the vault.';
        button.disabled = false;
        button.textContent = 'Encrypt';
      }
    };
  }

  async function disableEncryption() {
    if (!vaultKey) return;
    openModal('Remove encryption', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">The vault will be stored as plain text in this browser again, readable by anything that can read this profile. The passphrase is not needed to do this.</p><div class="mt-4 flex justify-end gap-2"><button id="decCancel" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Cancel</button><button id="decGo" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Remove encryption</button></div>`);
    $('#decCancel').onclick = closeModal;
    $('#decGo').onclick = () => {
      vaultKey = null;
      save();
      closeModal();
      renderVaultSecurity();
      notify('Encryption removed. The vault is stored as plain text again.');
    };
  }

  function renderVaultSecurity() {
    const label = $('#encryptionState');
    if (label) {
      const encrypted = Boolean(vaultKey) || Boolean(encryptedText && vaultLocked === false);
      label.textContent = vaultKey
        ? 'Encrypted with a passphrase. It is asked for once per tab.'
        : 'Not encrypted. The vault is readable by anything that can read this browser profile.';
      const on = $('#encryptVault');
      const off = $('#decryptVault');
      if (on) on.hidden = Boolean(vaultKey);
      if (off) off.hidden = !vaultKey;
      label.dataset.encrypted = vaultKey ? 'yes' : 'no';
    }
  }

  function importCalendar(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const events = window.TaskMeetICS ? window.TaskMeetICS.parse(String(reader.result || '')) : [];
        const dated = events.filter(event => event.start && (event.summary || event.description));
        if (!dated.length) {
          notify('No dated events found in that file.');
          return;
        }
        remember('Calendar imported');
        const known = new Set((state.reminders || []).map(reminder => reminder.uid).filter(Boolean));
        let added = 0;
        let skipped = 0;
        dated.forEach((event, index) => {
          if (event.uid && known.has(event.uid)) { skipped += 1; return; }
          const due = event.start instanceof Date ? event.start.toISOString() : String(event.start);
          state.reminders.push({
            id: Date.now() + index,
            text: (event.summary || event.description || 'Calendar event').slice(0, 140),
            due,
            done: false,
            uid: event.uid || ''
          });
          if (event.uid) known.add(event.uid);
          added += 1;
        });
        save();
        renderNotificationBadge();
        scheduleReminderCheck();
        notify(`${added} reminder${added === 1 ? '' : 's'} imported${skipped ? `, ${skipped} already here` : ''}.`, { action: added ? 'Undo' : undefined, onAction: added ? applyUndo : undefined });
      } catch (error) {
        notify(error.message || 'That file could not be read as a calendar.');
      }
    };
    reader.onerror = () => notify('That file could not be read.');
    reader.readAsText(file);
  }

  function exportCalendar() {
    if (!window.TaskMeetICS) {
      notify('Calendar export is unavailable in this browser.');
      return;
    }
    const { text, eventCount, filename } = window.TaskMeetICS.build(state);
    if (!eventCount) {
      notify('Nothing to export yet. Add a reminder or set a decision review date.');
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify(`${eventCount} calendar ${eventCount === 1 ? 'entry' : 'entries'} exported as .ics.`);
  }

  function bindVaultBackup() {
    const section = document.createElement('section');
    section.className = 'rounded-2xl bg-white border border-[var(--color-line)] p-5 lg:col-span-2';
    section.innerHTML = '<h2 class="m-0 font-heading text-[15px] font-bold">Vault backup</h2><p class="mt-1 text-[10px] on-accent-soft">Export or restore your notes, decisions, tasks, and preferences. Attachments are stored separately in this browser and are not included.</p><div class="mt-3 flex flex-wrap gap-2"><button id="exportVault" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Download backup</button><button id="importVault" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Restore backup</button><label class="flex items-center gap-2 rounded-lg border border-[var(--color-line)] px-3 py-2 text-[10px] font-semibold on-accent-soft"><input id="backupIncludeFiles" type="checkbox" class="accent-[var(--color-primary)]">Include attachment files (.zip)</label><input id="vaultBackupFile" type="file" accept="application/json,.json,application/zip,.zip" class="sr-only" aria-label="Choose a TaskMeet backup"></div><div class="mt-4 border-t border-[var(--color-line)] pt-4"><h3 class="m-0 text-[12px] font-semibold">Markdown</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">One .md file per decision and per note, plus a tasks and reminders index, with the structured fields in front matter. A ZIP, built on this device.</p><div class="flex flex-wrap gap-2"><button id="exportMarkdown" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Export Markdown (.zip)</button><button id="exportCsv" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Export ledger (.csv)</button><button id="printView" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Print this view</button></div></div><div class="mt-4 border-t border-[var(--color-line)] pt-4"><h3 class="m-0 text-[12px] font-semibold">Encryption</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">Optional. Encrypts the vault in this browser with a passphrase it never stores. Losing the passphrase loses the vault.</p><p id="encryptionState" class="mt-0 mb-2 text-[10px] on-accent-soft"></p><div class="flex flex-wrap gap-2"><button id="encryptVault" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Encrypt this vault</button><button id="decryptVault" type="button" hidden class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-danger)]">Remove encryption</button></div><div class="mt-4 border-t border-[var(--color-line)] pt-4"><h3 class="m-0 text-[12px] font-semibold">Share the decision log</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">A read-only ledger of your decisions: number, title, status, date, owner and the recorded reason. Notes, tasks and attachments never leave the vault.</p><div class="flex flex-wrap gap-2"><button id="exportLedger" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Export a ledger</button><input id="openLedgerFile" type="file" accept=".tmledger,application/json" class="sr-only" aria-label="Choose a shared ledger file to read"><button id="openLedger" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Open a shared ledger</button></div></div><div class="mt-4 border-t border-[var(--color-line)] pt-4"><h3 class="m-0 text-[12px] font-semibold">Move this vault to another device</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">Exports one encrypted file. Carry it with your own Drive, a stick, or a message to yourself; there is no account and nothing runs in the background.</p><div class="flex flex-wrap gap-2"><button id="exportTransfer" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Export encrypted file</button><input id="importTransferFile" type="file" accept=".tmvault,application/json" class="sr-only" aria-label="Choose an encrypted vault file to import"><button id="importTransfer" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Import from a file</button></div></div><div class="mt-4 border-t border-[var(--color-line)] pt-4"><h3 class="m-0 text-[12px] font-semibold">Calendar</h3><p class="mt-1 mb-2 text-[10px] on-accent-soft">Open reminders and decision review dates as an .ics file. Import it into Google Calendar, Apple Calendar, or Outlook — the file is built on this device.</p><div class="flex flex-wrap gap-2"><button id="exportCalendar" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Export calendar (.ics)</button><button id="importCalendar" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Import calendar (.ics)</button><input id="calendarFile" type="file" accept="text/calendar,.ics" class="sr-only" aria-label="Choose a calendar file to import"><button id="installApp" type="button" hidden class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Install as an app</button></div><p id="offlineStatus" class="mt-2 mb-0 text-[10px] on-accent-soft"></p><p id="storageUsage" class="mt-1 mb-0 text-[10px] on-accent-soft"></p></div>';
    const settingsGrid = $('#alternateView .max-w-\\[820px\\]');
    if (!settingsGrid || $('#exportVault')) return;
    settingsGrid.append(section);
    $('#exportVault').onclick = downloadVaultBackup;
    $('#importVault').onclick = () => $('#vaultBackupFile').click();
    $('#exportCalendar').onclick = exportCalendar;
    $('#exportLedger').onclick = () => exportLedger();
    $('#openLedger').onclick = () => $('#openLedgerFile').click();
    $('#openLedgerFile').onchange = async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try { await openSharedLedger(file); } catch (error) { notify(error.message || 'Could not read that ledger.'); }
    };
    $('#exportTransfer').onclick = () => exportEncryptedVault().catch(error => notify(error.message || 'Could not export.'));
    $('#importTransfer').onclick = () => $('#importTransferFile').click();
    $('#importTransferFile').onchange = async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try { await importEncryptedVault(file); } catch (error) { notify(error.message || 'Could not import that file.'); }
    };
    $('#encryptVault').onclick = enableEncryption;
    $('#decryptVault').onclick = disableEncryption;
    renderVaultSecurity();
    $('#importCalendar').onclick = () => $('#calendarFile').click();
    $('#calendarFile').onchange = event => {
      const file = event.target.files?.[0];
      if (file) importCalendar(file);
      event.target.value = '';
    };
    $('#exportMarkdown').onclick = exportMarkdown;
    $('#exportCsv').onclick = exportLedgerCsv;
    $('#printView').onclick = () => printDocument('view');
    const installButton = $('#installApp');
    const offlineStatus = $('#offlineStatus');
    const paintOffline = () => {
      if (!offlineStatus) return;
      if (window.TaskMeetPWA?.isStandalone()) offlineStatus.textContent = 'Installed — TaskMeet opens from this device, online or not.';
      else if (navigator.serviceWorker?.controller) offlineStatus.textContent = 'Cached on this device — the app opens with no connection.';
      else offlineStatus.textContent = 'This browser has not cached the app yet. Reload once while online to enable offline use.';
    };
    if (installButton) {
      installButton.onclick = async () => {
        const opened = await window.TaskMeetPWA?.install();
        if (!opened) notify('Use your browser menu to install this page as an app.');
        paintOffline();
      };
      const reveal = () => { installButton.hidden = false; };
      if (window.TaskMeetPWA?.canInstall()) reveal();
      document.addEventListener('taskmeet-installable', reveal);
    }
    paintOffline();
    const storageLine = $('#storageUsage');
    if (storageLine) {
      storageEstimate().then(estimate => {
        const media = (state.storyMedia || []).reduce((sum, item) => sum + (Number(item.size) || 0), 0);
        storageLine.textContent = estimate
          ? `${formatBytes(estimate.usage)} of ${formatBytes(estimate.quota)} used (${estimate.percent}%) · attachments ${formatBytes(media)}`
          : `Attachments ${formatBytes(media)} · this browser does not report its storage allowance.`;
      });
    }
    $('#vaultBackupFile').onchange = async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (file.size > 40_000_000) throw new Error('That backup is larger than 40 MB.');
        let backup;
        let mediaRecords = [];
        if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
          const restored = await restoreFromZip(file);
          backup = restored.backup;
          mediaRecords = restored.records;
        } else {
          backup = JSON.parse(await file.text());
        }
        const data = backup?.data;
        if (backup?.format !== 'taskmeet-vault' || backup.version !== 1 || !data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.decisions) || !Array.isArray(data.tasks) || !Array.isArray(data.inbox) || !Array.isArray(data.reminders)) {
          throw new Error('This file does not look like a valid TaskMeet backup.');
        }
        const confirmed = await confirmRestore(data);
        if (!confirmed) return;
        // Keep the outgoing vault for this tab, so a wrong restore is not final.
        try {
          sessionStorage.setItem('taskmeet-pre-restore', JSON.stringify(state));
        } catch (_) { /* No undo across the reload if session storage is full. */ }
        if (mediaRecords.length) {
          try {
            await putStoryMediaBatch(mediaRecords);
          } catch (_) {
            notify('The vault was restored but some attachment files could not be written back.');
          }
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        location.reload();
      } catch (error) {
        notify(error.message || 'Could not restore this backup.');
      } finally {
        event.target.value = '';
      }
    };
  }

  // A restore replaced everything behind a single confirm() that said nothing about
  // what was about to be lost. This shows both sides first.
  function confirmRestore(nextVault) {
    const summarise = vault => (window.TaskMeetFormat
      ? window.TaskMeetFormat.summarise(vault)
      : { decisions: 0, notes: 0, tasks: 0, reminders: 0, attachments: 0 });
    const before = summarise(state);
    const after = summarise(nextVault);
    const row = (label, key) => {
      const delta = after[key] - before[key];
      const tone = delta > 0 ? 'text-[var(--color-primary)]' : delta < 0 ? 'text-[var(--color-danger)]' : 'text-[var(--color-muted)]';
      const sign = delta > 0 ? `+${delta}` : String(delta);
      return `<tr><td class="py-1 pr-3">${label}</td><td class="py-1 pr-3 text-right font-mono">${before[key]}</td><td class="py-1 pr-3 text-right font-mono">${after[key]}</td><td class="py-1 text-right font-mono ${tone}">${delta === 0 ? '—' : sign}</td></tr>`;
    };
    return new Promise(resolve => {
      openModal('Replace this vault?', `<p class="mt-0 text-[11px] leading-relaxed on-accent-soft">This backup replaces everything stored in this browser. The copy you have now stays available for this tab until you close it.</p><table class="mt-3 w-full text-[11px]"><thead><tr class="on-accent-soft text-[9px] uppercase tracking-wider"><th class="text-left py-1 pr-3">Record</th><th class="text-right py-1 pr-3">Now</th><th class="text-right py-1 pr-3">Backup</th><th class="text-right py-1">Change</th></tr></thead><tbody>${row('Decisions', 'decisions')}${row('Notes', 'notes')}${row('Follow-ups', 'tasks')}${row('Reminders', 'reminders')}${row('Attachments listed', 'attachments')}</tbody></table><p class="mt-3 text-[10px] on-accent-soft">Attachment files stay in this browser; only their records travel in a backup.</p><div class="mt-4 flex justify-end gap-2"><button id="restoreCancel" type="button" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary)]">Cancel</button><button id="restoreConfirm" type="button" class="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Replace vault</button></div>`);
      $('#restoreCancel').onclick = () => { closeModal(); resolve(false); };
      $('#restoreConfirm').onclick = () => { closeModal(); resolve(true); };
    });
  }


  // Fill the shell's icon placeholders. A missing module leaves the span empty
  // rather than printing a glyph the local font may not have.
  function paintIcons(root = document) {
    if (!window.TaskMeetIcons) return;
    $$('[data-icon]', root).forEach(node => {
      if (node.firstElementChild) return; // already painted
      const size = node.dataset.iconSize ? Number(node.dataset.iconSize) : 16;
      node.innerHTML = window.TaskMeetIcons.get(node.dataset.icon, size);
    });
  }

  function applyPersonalization() {
    document.body.dataset.mood = state.mood;
    window.dispatchEvent(new CustomEvent('taskmeet-theme-change', { detail: { mood: state.mood } }));
    const themeMotifs = { garden:'leaf', nature:'leaf', forest:'leaf', village:'leaf', home:'leaf', wellness:'leaf', doctor:'leaf', waterfall:'wave', beach:'wave', ocean:'wave', oceanic:'wave', train:'wave', galaxy:'star', moon:'star', aurora:'star', night:'star', rocket:'star', wizard:'star', win11:'window', win10:'window', xp:'window', aero:'window' };
    const motif = themeMotifs[state.mood] || (['nokia','pixel','minecraft','roblox'].includes(state.mood) ? 'tile' : 'grid');
    document.body.dataset.motif = motif;
    let themeLayer = $('.theme-atmosphere');
    if (themeLayer) themeLayer.remove();
    if (['leaf', 'wave', 'star', 'window'].includes(motif)) {
      themeLayer = document.createElement('div');
      themeLayer.className = 'theme-atmosphere';
      themeLayer.setAttribute('aria-hidden', 'true');
      const art = {
        leaf: '<svg viewBox="0 0 520 520" fill="none"><g stroke="currentColor" stroke-width="2"><path d="M82 424C175 350 233 260 300 93M170 349c-85 8-119-40-124-102 66-2 112 23 124 102ZM220 276c-5-77 36-121 99-139 9 63-16 112-99 139ZM271 180c-70-18-95-62-87-119 58 12 91 49 87 119ZM130 379c-60-30-74-70-59-113 48 25 69 62 59 113Z"/></g></svg>',
        wave: '<svg viewBox="0 0 520 520" fill="none"><g stroke="currentColor" stroke-width="2"><path d="M36 170c72-48 132-48 204 0s132 48 204 0M36 222c72-48 132-48 204 0s132 48 204 0M36 274c72-48 132-48 204 0s132 48 204 0M36 326c72-48 132-48 204 0s132 48 204 0"/><circle cx="370" cy="107" r="38"/></g></svg>',
        star: '<svg viewBox="0 0 520 520" fill="none"><g fill="currentColor"><circle cx="88" cy="86" r="3"/><circle cx="220" cy="64" r="2"/><circle cx="390" cy="118" r="3"/><circle cx="322" cy="222" r="2"/><circle cx="135" cy="270" r="2"/></g><g stroke="currentColor" stroke-width="2"><path d="m274 96 12 32 32 12-32 12-12 32-12-32-32-12 32-12 12-32Z"/><circle cx="355" cy="332" r="54"/></g></svg>',
        window: '<svg viewBox="0 0 520 520" fill="none"><g stroke="currentColor" stroke-width="8"><path d="M112 145 244 126v126H112V145ZM263 123l145-21v150H263V123ZM112 270h132v126l-132-19V270ZM263 270h145v150l-145-21V270Z"/></g></svg>'
      };
      themeLayer.innerHTML = art[motif] + art[motif];
      document.body.prepend(themeLayer);
    }
    document.body.classList.toggle('expanded-theme', !['garden', 'ocean', 'clay', 'night', 'win11', 'nokia', 'galaxy', 'anime', 'cyberpunk', 'newsroom', 'highcontrast', 'blueprint', 'coffee', 'retro', 'waterfall'].includes(state.mood));
    const name = state.profileName.trim() || 'Friend';
    const fullName = $('[data-profile-name]');
    const initials = $('[data-profile-initials]');
    if (fullName) fullName.textContent = name;
         if (initials) initials.textContent = name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
     const greeting = $('#todayView h1');
           if (greeting) greeting.innerHTML = `${greeting.dataset.greeting || 'Hello'}, ${escapeHTML(name.split(/\s+/)[0])}<span class="text-[var(--color-primary)]">.</span>`;

    const hide = (selector, disabled) => $$(selector).forEach(element => element.classList.toggle('feature-disabled', disabled));
    hide('.sidebar-link[data-view="Decisions"], .mobile-dock [data-view="Decisions"], #todayView #decisionList', !state.features.decisions);
    hide('.sidebar-link[data-view="Story"], .mobile-dock [data-view="Story"]', !state.features.story);
    hide('#todayView #taskList', !state.features.tasks);
    hide('#notificationBtn, #todayView #planBtn', !state.features.reminders);
    hide('.choose-attachments, input[type="file"], #storyTabAddFiles', !state.features.attachments);
    hide('#storyAttachmentGrid', !state.features.attachments);
    const selectedTheme = THEME_CATALOG.find(([id]) => id === state.mood);
    const themeSwatch = $('#themeSelectionSwatch');
    const themeLabel = $('#themeSelectionLabel');
    const themeSelect = $('#themeSelect');
    if (selectedTheme) {
      if (themeLabel) themeLabel.textContent = selectedTheme[2];
      if (themeSwatch) {
        themeSwatch.className = `theme-swatch theme-swatch-${selectedTheme[0]}`;
        themeSwatch.style.setProperty('--swatch-primary', selectedTheme[4][0]);
        themeSwatch.style.setProperty('--swatch-secondary', selectedTheme[4][1]);
        themeSwatch.style.setProperty('--swatch-base', selectedTheme[4][2]);
      }
      if (themeSelect) themeSelect.value = selectedTheme[0];
    }
  }

  function showWelcomeGuide() {
    openModal('Welcome to TaskMeet', `<p class="mt-0 text-[12px] leading-relaxed on-accent-soft">A private workspace for notes, decisions, and the next steps connected to them. Everything stays on this device.</p><label for="welcomeName" class="mt-4 block text-[10px] font-semibold on-accent-soft">What should we call you?</label><input id="welcomeName" maxlength="50" value="${escapeHTML(state.profileName)}" class="mt-1.5 w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><div class="mt-4 grid gap-2 sm:grid-cols-3"><div class="rounded-xl bg-[var(--color-accent)] p-3"><div class="text-[11px] font-semibold">Capture</div><p class="mb-0 mt-1 text-[10px] leading-relaxed on-accent-soft">Save thoughts and attach source files.</p></div><div class="rounded-xl bg-[var(--color-accent)] p-3"><div class="text-[11px] font-semibold">Connect</div><p class="mb-0 mt-1 text-[10px] leading-relaxed on-accent-soft">Review decisions and follow-ups in one place.</p></div><div class="rounded-xl bg-[var(--color-accent)] p-3"><div class="text-[11px] font-semibold">Make it yours</div><p class="mb-0 mt-1 text-[10px] leading-relaxed on-accent-soft">Choose features and colors in Settings.</p></div></div><div class="mt-5 flex items-center justify-between"><button id="skipWelcome" class="text-[11px] on-accent-soft">Not now</button><button id="finishWelcome" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Let’s get started →</button></div>`);
    $('#finishWelcome').onclick = () => {
      state.profileName = $('#welcomeName').value.trim() || 'Friend';
      
      state.welcomeGuideSeen = true;
      save();
      applyPersonalization();
      closeModal();
             notify(`Welcome, ${state.profileName.split(/\s+/)[0]}. Your vault is ready.`);
    };
    $('#skipWelcome').onclick = () => { state.welcomeGuideSeen = true; save(); closeModal(); };
  }

  function bindView(view) {
    const alt = $('#alternateView');
         $('#todayView').classList.toggle('hidden', view !== 'Today');
     alt.classList.toggle('hidden', view === 'Today');
     if (view === 'Today') {
       $('#todayView').classList.remove('view-enter');
       void $('#todayView').offsetWidth;
       $('#todayView').classList.add('view-enter');
     }
     $('#crumb').textContent = view;
    if (view === 'Today') return;
         alt.innerHTML = viewContent[view] || viewContent.Search;
     alt.classList.remove('view-enter');
     void alt.offsetWidth;
     alt.classList.add('view-enter');
     if (view === 'Decisions') renderLedger();
    if (view === 'Story') renderStoryView();
    if (view === 'Inbox') renderInbox();
    if (view === 'Search') bindSearch();
    const heading = (view === 'Today' ? $('#todayView') : alt)?.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
    if (view === 'Procedures') $('#verifyProcedure').onclick = () => notify('Procedure re-verified today.');
         if (view === 'Settings') {
       bindVaultBackup();
       $('#notificationSettings').onclick = toggleNotifications;
      $('#saveProfileName').onclick = () => {
        state.profileName = $('#profileNameInput').value.trim() || 'Friend';
        save(); applyPersonalization(); bindView('Settings');
        notify(`Name updated to ${state.profileName}.`);
      };
      $('#showTutorial').onclick = showWelcomeGuide;
      $('#themeSelect')?.addEventListener('change', event => {
        const selectedTheme = THEME_CATALOG.find(([id]) => id === event.target.value);
        if (!selectedTheme) return;
        state.mood = selectedTheme[0]; save(); applyPersonalization(); bindView('Settings');
        notify(`${selectedTheme[2]} theme applied.`);
      });
      $$('.feature-toggle', alt).forEach(input => input.onchange = () => {
        state.features[input.dataset.feature] = input.checked;
        save(); applyPersonalization();
        notify(`${input.parentElement.querySelector('span').textContent} ${input.checked ? 'enabled' : 'hidden'}.`);
      });
    }
  }
  $$('.sidebar-link[data-view]').forEach(button => button.addEventListener('click', () => {
    $$('.sidebar-link[data-view]').forEach(item => {
      const active = item.dataset.view === button.dataset.view;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    bindView(button.dataset.view);
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  }));
  $$('[data-goto]').forEach(button => button.addEventListener('click', () => $(`.sidebar-link[data-view="${button.dataset.goto}"]`)?.click()));
  $('#searchBtn')?.addEventListener('click', () => {
    $('.sidebar-link[data-view="Search"]')?.click();
    setTimeout(() => $('#vaultSearch')?.focus(), 20);
  });

  let taskFilter = 'open';

  function attachRelatedHints(input, target) {
    if (!input || !target) return;
    const tokens = value => new Set(String(value || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []);
    const render = () => {
      const words = tokens(input.value);
      if (words.size < 3) { target.replaceChildren(); return; }
      const candidates = [
        ...state.inbox.map(note => ({ type: 'Note', title: note.text, text: note.text, date: note.date, index: state.inbox.indexOf(note) })),
        ...state.decisions.map(decision => ({ type: 'Decision', title: decision[1], text: `${decision[1]} ${decision[5]}`, date: decision[3], index: state.decisions.indexOf(decision) }))
      ].map(item => {
        const existing = tokens(item.text);
        const score = [...words].filter(word => existing.has(word)).length / Math.max(1, Math.min(words.size, existing.size));
        return { ...item, score };
      }).filter(item => item.score >= .4).sort((a, b) => b.score - a.score).slice(0, 2);
      target.innerHTML = candidates.length ? `<p class="mb-1 text-[9px] font-semibold uppercase tracking-wider on-accent-soft">Possibly related — check before adding</p>${candidates.map(item => `<button type="button" class="related-hit mr-2 mb-1 rounded-lg border border-[var(--color-line)] bg-white px-2 py-1 text-left text-[10px] text-[var(--color-text)]" data-type="${item.type}" data-index="${item.index}">${escapeHTML(item.type)} · ${escapeHTML(item.title.slice(0, 100))} <span class="on-accent-soft">${Math.round(item.score * 100)}% match</span></button>`).join('')}` : '';
      $$('.related-hit', target).forEach(button => button.onclick = () => button.dataset.type === 'Note' ? noteDetail(Number(button.dataset.index)) : decisionDetail(Number(button.dataset.index)));
    };
    input.addEventListener('input', render);
    render();
  }

  function renderMeetingCarryover() {
    const target = $('#meetingCarryover');
    if (!target) return;
    const openTasks = state.tasks.filter(task => !task.done).slice(0, 4);
    const openQuestions = state.inbox.filter(note => note.type === 'Meeting').flatMap(note => (window.NoteLens || window.DayDocLens)?.analyze(note.text).questions || []).slice(0, 3);
    const items = [...openTasks.map(task => ({ label: task.text, type: 'task' })), ...openQuestions.map(question => ({ label: question, type: 'question' }))].slice(0, 5);
    if (!items.length) { target.innerHTML = '<p class="m-0 text-[10px] on-accent-soft">No unresolved items to carry forward.</p>'; return; }
    target.innerHTML = `<details class="rounded-xl border border-[var(--color-line)] bg-[var(--color-accent)] p-3"><summary class="cursor-pointer text-[10px] font-semibold">Carry forward from your vault (${items.length})</summary><div class="mt-2 space-y-1">${items.map(item => `<label class="flex gap-2 py-1 text-[10px] text-[var(--color-text)]"><input type="checkbox" class="carryover-item mt-0.5"><span><span class="on-accent-soft">${item.type} · </span>${escapeHTML(item.label)}</span></label>`).join('')}</div><button type="button" id="insertCarryover" class="mt-2 text-[10px] font-semibold text-[var(--color-primary)]">Add selected to meeting note</button></details>`;
    $('#insertCarryover', target).onclick = () => {
             const selected = $$('.carryover-item:checked', target).map(input => input.closest('label').querySelector('span').textContent.replace(/^(task|question) · /i, '').trim());
      if (!selected.length) { notify('Select at least one unresolved item to carry forward.'); return; }
      const field = $('#meetingText');
      field.value = `${field.value.trim()}${field.value.trim() ? '\n\n' : ''}Carryover from previous meetings:\n${selected.map(item => `- ${item}`).join('\n')}`;
      field.dispatchEvent(new Event('input'));
      notify(`${selected.length} carryover item${selected.length === 1 ? '' : 's'} added to the meeting note.`);
    };
  }

  function renderTasks() {
    const list = $('#taskList');
    if (!list) return;
    const visible = state.tasks
      .filter(task => taskFilter === 'all' || (taskFilter === 'done' ? task.done : !task.done))
      .slice()
      .sort((a, b) => (taskFilter === 'done'
        ? String(b.completedAt || '').localeCompare(String(a.completedAt || ''))
        : 0));
    list.replaceChildren();
    const count = $('#taskCount');
    if (count) count.textContent = `${state.tasks.filter(task => !task.done).length} open · ${state.tasks.length} total`;
    $$('.task-filter').forEach(button => {
      const selected = button.dataset.taskFilter === taskFilter;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('bg-[var(--color-accent)]', selected);
      button.classList.toggle('on-accent', selected);
      button.classList.toggle('on-accent-soft', !selected); // theme-aware; #7c877f measured 3.6:1 on white
    });
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'py-5 text-[11px] on-accent-soft';
      empty.textContent = state.tasks.length ? 'No tasks in this filter.' : 'No tasks yet. Add one to keep a next step in view.';
      list.append(empty);
      return;
    }
    let lastMonth = '';
    visible.forEach(task => {
      // The Done filter reads as an archive: month by month, newest first.
      if (taskFilter === 'done') {
        const stamp = task.completedAt ? new Date(task.completedAt) : null;
        const month = stamp && !Number.isNaN(stamp.getTime())
          ? new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(stamp)
          : 'Earlier';
        if (month !== lastMonth) {
          lastMonth = month;
          const heading = document.createElement('div');
          heading.className = 'archive-month mt-4 mb-1 text-[9px] font-bold uppercase tracking-[1.1px] on-accent-soft';
          heading.textContent = month;
          list.append(heading);
        }
      }
      const row = document.createElement('div');
      row.className = 'flex items-start gap-3 border-b border-[var(--color-line)] py-3.5';
             row.innerHTML = `<div class="min-w-0 flex-1"><label class="flex items-start gap-3 cursor-pointer"><input type="checkbox" class="mt-1 accent-[#176b55]" ${task.done ? 'checked' : ''}><span class="text-[12px] text-[var(--color-text)]"><span class="task-title"></span>${task.waitingOn ? `<span class="ml-2 rounded-full bg-[var(--color-warn-soft)] px-1.5 py-0.5 text-[9px] text-[var(--color-warn)]">Waiting on ${escapeHTML(task.waitingOn)}</span>` : ''}${task.owner ? `<span class="block mt-1 text-[10px] on-accent-soft">Owner · ${escapeHTML(task.owner)}</span>` : ''}${task.context ? `<span class="block mt-1 text-[10px] on-accent-soft">${escapeHTML(task.context)}</span>` : ''}${task.repeat ? `<span class="block mt-1 text-[10px] text-[var(--color-primary)]">↻ ${escapeHTML(REPEATS[task.repeat] || task.repeat)}</span>` : ''}${task.done && task.completedAt ? `<span class="block mt-1 text-[10px] on-accent-soft">Completed ${escapeHTML(new Date(task.completedAt).toLocaleDateString())}</span>` : ''}${task.due ? `<span class="block mt-1 text-[10px] ${!task.done && new Date(task.due).getTime() < Date.now() ? 'font-semibold text-[var(--color-danger)]' : 'on-accent-soft'}">${!task.done && new Date(task.due).getTime() < Date.now() ? 'Overdue' : 'Due'} · ${escapeHTML(new Date(task.due).toLocaleString())}</span>` : ''}</span></label>${attachmentMarkup('task', task.id)}<button type="button" class="toggle-task-waiting mt-2 text-[10px] font-semibold text-[var(--color-primary)]">${task.waitingOn ? 'Clear waiting status' : 'Mark waiting on someone'}</button><button type="button" class="set-task-due mt-2 ml-3 text-[10px] font-semibold text-[var(--color-primary)]">${task.due ? 'Change due date' : 'Set a due date'}</button><span class="ml-3 inline-flex gap-1"><button type="button" class="move-task text-[10px] on-accent-soft" data-direction="-1"><span aria-hidden="true">↑</span><span class="sr-only">Move up</span></button><button type="button" class="move-task text-[10px] on-accent-soft" data-direction="1"><span aria-hidden="true">↓</span><span class="sr-only">Move down</span></button></span></div><button type="button" class="remove-task shrink-0 text-[10px] on-accent-soft hover:text-red-600" aria-label="Remove task">×</button>`;
      $('.task-title', row).textContent = task.text || 'Untitled task';
              if (task.done) $('.task-title', row).classList.add('line-through', 'opacity-60');
       $('input', row).onchange = event => {
         remember(event.target.checked ? 'Task completed' : 'Task reopened');
         task.done = event.target.checked;
         state.reminders.forEach(reminder => {
           if (reminder.taskId === task.id) reminder.done = task.done;
         });
         if (task.done) task.completedAt = new Date().toISOString();
         else delete task.completedAt;
         let spawned = null;
         if (task.done && task.repeat) spawned = spawnNextOccurrence(task);
         save(); renderTasks(); renderRadar(); renderDecisionConnection(); renderNotificationBadge();
         notify(spawned ? `Task completed. Next one ${spawned.when.toLocaleDateString()}.` : (task.done ? 'Task completed.' : 'Task reopened.'), { action: 'Undo', onAction: applyUndo });
      };
             $$('.move-task', row).forEach(button => button.onclick = () => {
         const index = state.tasks.indexOf(task);
         const next = index + Number(button.dataset.direction);
         if (index < 0 || next < 0 || next >= state.tasks.length) return;
         remember('Task order changed');
         [state.tasks[index], state.tasks[next]] = [state.tasks[next], state.tasks[index]];
         save();
         renderTasks();
       });
             $('.set-task-due', row).onclick = () => {
         const current = task.due ? new Date(task.due) : null;
         const value = current && !Number.isNaN(current.getTime())
           ? `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}T${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`
           : '';
         openModal('Due date', `<label class="block text-[10px] font-semibold on-accent-soft mb-1.5">When is this due?</label><input id="taskDueEdit" type="datetime-local" value="${value}" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><p class="mt-2 text-[10px] on-accent-soft">A due date also schedules a reminder and appears in the calendar export. Clear it to remove both.</p><div class="mt-4 flex justify-between"><button id="clearTaskDue" class="rounded-lg border border-[var(--color-line)] px-3 py-2 text-[11px] font-semibold text-[var(--color-danger)]">Clear</button><button id="saveTaskDue" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Save</button></div>`);
         const applyDue = due => {
           remember('Due date changed');
           task.due = due;
           const linked = state.reminders.filter(reminder => reminder.taskId === task.id);
           if (!due) {
             state.reminders = state.reminders.filter(reminder => reminder.taskId !== task.id);
           } else if (linked.length) {
             linked.forEach(reminder => { reminder.due = due; reminder.done = false; reminder.notified = false; });
           } else {
             state.reminders.push({ id: Date.now(), text: task.text, due, done: false, taskId: task.id });
           }
           save();
           closeModal();
           renderTasks();
           renderRadar();
           renderNotificationBadge();
           scheduleReminderCheck();
           notify(due ? 'Due date saved.' : 'Due date cleared.', { action: 'Undo', onAction: applyUndo });
         };
         $('#clearTaskDue').onclick = () => applyDue('');
         $('#saveTaskDue').onclick = () => {
           const raw = $('#taskDueEdit').value;
           if (!raw) { applyDue(''); return; }
           const date = new Date(raw);
           if (Number.isNaN(date.getTime())) { notify('That date could not be read.'); return; }
           applyDue(date.toISOString());
         };
       };
             $('.toggle-task-waiting', row).onclick = () => {
         if (task.waitingOn) { task.waitingOn = ''; save(); renderTasks(); renderWaitingBoard(); notify('Waiting status cleared.'); return; }
         const waitingOn = window.prompt('Who or what are you waiting on?');
         if (!waitingOn?.trim()) return;
         task.waitingOn = waitingOn.trim().slice(0, 80);
         save(); renderTasks(); renderRadar();
         notify(`Marked as waiting on ${task.waitingOn}.`);
       };
       $('.remove-task', row).onclick = event => {

        event.preventDefault();
                 const index = state.tasks.indexOf(task);
         if (index < 0) return;
         remember('Task removed');
         state.reminders.filter(reminder => reminder.taskId === task.id).forEach(reminder => { reminder.done = true; });
         state.tasks.splice(index, 1);
         save(); renderTasks(); renderRadar(); renderNotificationBadge();
         notify('Task removed.', { action: 'Undo', onAction: applyUndo });
      };
      row.draggable = true;
      row.addEventListener('dragstart', event => {
        dragTaskId = task.id;
        row.classList.add('dragging');
        event.dataTransfer?.setData('text/plain', task.id);
      });
      row.addEventListener('dragend', () => { row.classList.remove('dragging'); dragTaskId = null; });
      row.addEventListener('dragover', event => { event.preventDefault(); row.classList.add('drop-target'); });
      row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
      row.addEventListener('drop', event => {
        event.preventDefault();
        row.classList.remove('drop-target');
        const from = state.tasks.findIndex(item => item.id === dragTaskId);
        const to = state.tasks.findIndex(item => item.id === task.id);
        if (from < 0 || to < 0 || from === to) return;
        remember('Task order changed');
        const [moved] = state.tasks.splice(from, 1);
        state.tasks.splice(to, 0, moved);
        save();
        renderTasks();
      });
      list.append(row);
    });
  }

  $$('.task-filter').forEach(button => button.addEventListener('click', () => {
    taskFilter = button.dataset.taskFilter;
    renderTasks();
  }));
  $('#addTask')?.addEventListener('click', () => {
    openModal('Add a task', `<label class="block text-[10px] font-semibold on-accent-soft mb-1.5">Task</label><input id="taskInput" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="What needs doing?"><label class="block text-[10px] font-semibold on-accent-soft mt-4 mb-1.5">Owner (optional)</label><input id="taskOwner" maxlength="60" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="Who is taking this?"><label class="block text-[10px] font-semibold on-accent-soft mt-3 mb-1.5">Waiting on (optional)</label><input id="taskWaitingOn" maxlength="80" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="A person, answer, or dependency"><label class="block text-[10px] font-semibold on-accent-soft mt-3 mb-1.5">Due date (optional)</label><input id="taskDue" type="datetime-local" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><label class="block text-[10px] font-semibold text-[#69766d] mt-3 mb-1.5">Repeat</label><select id="taskRepeat" class="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-[12px]"><option value="">Does not repeat</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select>${filePicker('taskFiles')}<div class="flex justify-end mt-4"><button id="saveTask" class="bg-[var(--color-primary)] text-[var(--color-primary-contrast)] rounded-lg px-4 py-2.5 text-[11px] font-semibold">Add task</button></div>`);
         $('#saveTask').onclick = async () => {
      const text = $('#taskInput').value.trim();
      if (!text) {
        $('#taskInput').focus();
        return;
      }
             const dueValue = $('#taskDue').value;
         const dueDate = dueValue ? new Date(dueValue) : null;
         if (dueDate && (Number.isNaN(dueDate.getTime()) || dueDate < new Date())) { notify('Choose a future due date, or clear the field.'); return; }
         const due = dueDate ? dueDate.toISOString() : '';
               const task = { id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, due, owner: $('#taskOwner').value.trim(), waitingOn: $('#taskWaitingOn').value.trim(), repeat: $('#taskRepeat')?.value || '', done: false };
       state.tasks.unshift(task);
       await storeFiles($('#taskFiles').files, 'task', task.id);
             if (due) state.reminders.push({
         id: Date.now(),
         text,
         due,
         done: false,
         taskId: task.id
       });
      save();
      closeModal();
      renderTasks();
      renderRadar();
      renderNotificationBadge();
      notify(due ? 'Task added and reminder scheduled.' : 'Task added to today’s threads.');
    };
  });
  $('#savePlan')?.addEventListener('click', () => {
    const value = $('#planInput').value.trim();
    if (value) {
      state.plan = value;
      save();
      notify('Today’s intention saved on this device.');
    } else notify('Write an intention first, or leave it blank for now.');
    $('#planInput').value = '';
  });
  $('#planBtn')?.addEventListener('click', () => {
    openModal('Plan your day', `<p class="text-[12px] on-accent-soft mt-0 mb-4">What would make today feel well spent?</p><textarea id="modalPlan" rows="4" class="w-full rounded-xl border border-[var(--color-line)] p-3.5 text-[13px]" placeholder="One thing I want to move forward…">${escapeHTML(state.plan)}</textarea><div class="flex justify-end mt-4"><button id="saveModalPlan" class="rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Save intention</button></div>`);
    $('#saveModalPlan').onclick = () => {
      state.plan = $('#modalPlan').value.trim();
      save();
      if ($('#planInput')) $('#planInput').value = state.plan;
      closeModal();
      notify('Your intention was saved.');
    };
  });

  function renderDecisionConnection() {
    const target = $('#decisionConnection');
    if (!target) return;
    const decision = state.decisions.find(item => item[2] === 'Accepted') || state.decisions.find(item => item[2] === 'Proposed');
    if (!decision) { target.innerHTML = '<p class="m-0 text-[10px] on-accent-soft">Log a decision to see its evidence and next steps connected here.</p>'; return; }
    const meta = decision[6] || {};
    const note = meta.sourceNoteId ? state.inbox.find(item => item.id === meta.sourceNoteId) : state.inbox.find(item => String(item.text || '').toLowerCase().includes(String(decision[1]).toLowerCase()));
    const nextTask = state.tasks.find(task => task.decisionId === decision[0] && !task.done) || state.tasks.find(task => !task.done);
    target.innerHTML = `<button id="openConnectedDecision" type="button" class="w-full rounded-lg bg-[var(--color-accent)] p-3 text-left"><div class="text-[9px] font-mono on-accent-soft">${escapeHTML(decision[0])} · ${escapeHTML(decision[2])}</div><div class="mt-1 text-[11px] font-semibold">${escapeHTML(decision[1])}</div></button><div class="space-y-2 text-[10px] on-accent-soft"><p class="m-0"><strong class="text-[var(--color-text)]">The rationale</strong> · ${escapeHTML(decision[5] || 'No rationale recorded yet.')}</p><p class="m-0"><strong class="text-[var(--color-text)]">The evidence</strong> · ${note ? escapeHTML(`${note.type || 'Note'} · ${note.date || 'Saved locally'}`) : escapeHTML(decision[4] || 'No source note linked')}</p><p class="m-0"><strong class="text-[var(--color-text)]">The next step</strong> · ${nextTask ? escapeHTML(nextTask.text) : 'No open follow-up yet'}</p></div><div class="border-t border-[var(--color-line)] pt-3 text-[9px] on-accent-soft">${meta.health === 'Needs attention' ? 'Needs attention' : 'One thread, all the context'}${meta.reviewDue ? ` · Review ${escapeHTML(meta.reviewDue)}` : ''}</div>`;
    $('#openConnectedDecision', target).onclick = () => decisionDetail(state.decisions.indexOf(decision));
  }

  // The Today cards shipped with 18, 6 and 2 written into the markup, so they read
  // the same on an empty vault as on a full one. They are computed now.
  const REPEATS = { '': 'Does not repeat', weekly: 'Every week', monthly: 'Every month' };

  // A repeating task that is completed creates its next occurrence rather than
  // leaving the person to remember that it recurs.
  function nextOccurrence(task) {
    if (!task.repeat) return null;
    const start = task.due ? new Date(task.due) : new Date();
    if (Number.isNaN(start.getTime())) return null;
    const next = new Date(start.getTime());
    const step = () => {
      if (task.repeat === 'weekly') next.setDate(next.getDate() + 7);
      else next.setMonth(next.getMonth() + 1);
    };
    step();
    let guard = 0;
    while (next.getTime() <= Date.now() && guard < 400) { step(); guard += 1; }
    return next;
  }

  function spawnNextOccurrence(task) {
    const next = nextOccurrence(task);
    if (!next) return null;
    const copy = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: task.text,
      context: task.context,
      owner: task.owner,
      waitingOn: '',
      repeat: task.repeat,
      decisionId: task.decisionId,
      sourceNoteId: task.sourceNoteId,
      due: next.toISOString(),
      done: false
    };
    state.tasks.unshift(copy);
    state.reminders.push({ id: Date.now() + 1, text: task.text, due: copy.due, done: false, taskId: copy.id });
    return { task: copy, when: next };
  }

  // The Today panel listed three decisions written into the markup — DR-0018 and
  // friends — whether or not they were in the vault. It renders the real ones now.
  function renderDecisionList() {
    const box = $('#decisionList');
    if (!box) return;
    const decisions = (state.decisions || []).slice(0, 3);
    if (!decisions.length) {
      box.innerHTML = '<p class="px-5 py-4 text-[11px] on-accent-soft">No decisions yet. Log the first one from the ledger.</p>';
      return;
    }
    box.innerHTML = decisions.map(decision => {
      const index = state.decisions.indexOf(decision);
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      return `<article class="decision-row px-5 py-4 border-b cursor-pointer" role="button" tabindex="0" data-index="${index}" data-id="${escapeHTML(decision[0])}"><div class="flex gap-3"><div class="mt-0.5 w-[30px] h-[30px] rounded-lg flex items-center justify-center">✓</div><div class="min-w-0 flex-1"><div class="flex items-center flex-wrap gap-x-2 gap-y-1"><span class="font-mono text-[10px]">${escapeHTML(decision[0])}</span><h3 class="m-0 text-[13px] font-semibold">${escapeHTML(String(decision[1] || 'Untitled decision'))}</h3><span class="text-[9px] px-1.5 py-[3px] rounded-full">${escapeHTML(decision[2] || 'Proposed')}</span></div><p class="text-[11px] mt-1.5 mb-0">${escapeHTML(String(decision[5] || '').slice(0, 160))}</p>${meta.reviewDue ? `<div class="mt-1 text-[9px] on-accent-soft">Review ${escapeHTML(meta.reviewDue)}</div>` : ''}</div></div></article>`;
    }).join('');
    const open = row => decisionDetail(Number(row.dataset.index));
    $$('.decision-row', box).forEach(row => {
      row.onclick = () => open(row);
      row.onkeydown = event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        open(row);
      };
    });
  }

  function renderStats() {
    const decisions = state.decisions || [];
    const tasks = state.tasks || [];
    const open = tasks.filter(task => !task.done);
    const proposed = decisions.filter(decision => decision[2] === 'Proposed');
    const waiting = open.filter(task => task.waitingOn);
    const now = Date.now();
    const overdue = decisions.filter(decision => {
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      if (!meta.reviewDue) return false;
      const due = new Date(`${meta.reviewDue}T23:59:59`).getTime();
      return Number.isFinite(due) && due < now;
    });
    const attention = decisions.filter(decision => {
      const meta = decision[6] && typeof decision[6] === 'object' ? decision[6] : {};
      return meta.health === 'Needs attention';
    });
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = decisions.filter(decision => {
      const date = new Date(decision[3]);
      return Number.isFinite(date.getTime()) && date.getTime() >= weekAgo;
    }).length;

    const set = (id, value) => { const node = $(`#${id}`); if (node) node.textContent = value; };
    set('statDecisions', String(decisions.length));
    set('statDecisionsNote', decisions.length ? `${thisWeek} this week · ${proposed.length} proposed` : 'Log the first one to start the ledger');
    set('statOpen', String(open.length));
    set('statOpenNote', tasks.length ? `${open.length} task${open.length === 1 ? '' : 's'} · ${proposed.length} proposed${waiting.length ? ` · ${waiting.length} waiting` : ''}` : 'Nothing open');
    const needsLook = overdue.length + attention.length;
    set('statReview', String(needsLook));
    set('statReviewNote', needsLook
      ? [overdue.length ? `${overdue.length} review${overdue.length === 1 ? '' : 's'} overdue` : '', attention.length ? `${attention.length} needs attention` : ''].filter(Boolean).join(' · ')
      : 'No reviews due');
    const badge = $('#ledgerBadge');
    if (badge) badge.textContent = decisions.length ? String(decisions.length) : '';
  }

  // A board by person: "waiting on" was captured but never grouped, so the only way
  // to see what a colleague owes you was to read every row.
  function renderWaitingBoard() {
    const rows = $('#waitingRows');
    if (!rows) return;
    const waiting = (state.tasks || []).filter(task => !task.done && task.waitingOn);
    const count = $('#waitingCount');
    if (count) count.textContent = waiting.length ? `${waiting.length} waiting` : 'Nothing waiting';
    if (!waiting.length) {
      rows.innerHTML = '<p class="m-0 text-[11px] on-accent-soft">Nothing is waiting on anyone. Mark a follow-up as waiting from its row.</p>';
      return;
    }
    const groups = new Map();
    waiting.forEach(task => {
      const key = String(task.waitingOn).trim();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(task);
    });
    rows.innerHTML = [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([person, tasks]) => `<div class="border-b border-[var(--color-line)] py-2 last:border-0"><div class="flex items-center justify-between gap-2"><span class="text-[11px] font-semibold">${escapeHTML(person)}</span><span class="text-[9px] on-accent-soft">${tasks.length} open</span></div><ul class="mt-1 mb-0 list-none p-0">${tasks.map(task => `<li class="py-0.5"><button type="button" class="waiting-task text-left text-[10px] text-[var(--color-primary)]" data-id="${escapeHTML(task.id)}">${escapeHTML(String(task.text).slice(0, 90))}</button>${task.due ? `<span class="ml-2 text-[9px] on-accent-soft">due ${escapeHTML(new Date(task.due).toLocaleDateString())}</span>` : ''}</li>`).join('')}</ul></div>`)
      .join('');
    $$('.waiting-task', rows).forEach(button => button.onclick = () => {
      const task = state.tasks.find(item => item.id === button.dataset.id);
      if (!task) return;
      taskFilter = 'all';
      $('.sidebar-link[data-view="Today"]')?.click();
      renderTasks();
      flashRow(task);
    });
  }

  function renderRadar() {
    const rows = $('#decisionRadarRows');
    if (!rows) return;
    const proposals = state.decisions
      .map((decision, index) => ({ decision, index }))
      .filter(item => item.decision[2] === 'Proposed');
    const missingFollowThrough = state.decisions
      .map((decision, index) => ({ decision, index }))
      .filter(item => item.decision[2] === 'Accepted' && !state.tasks.some(task => task.decisionId === item.decision[0] && !task.done));
    const needsReview = state.decisions.map((decision, index) => ({ decision, index, meta: decision[6] || {} }))
      .filter(item => item.meta.health === 'Needs attention' || (item.meta.reviewDue && new Date(`${item.meta.reviewDue}T23:59:59`) <= new Date()));
         const signals = [
       ...needsReview.map(item => ({ ...item, kind: 'review' })),
       ...proposals.map(item => ({ ...item, kind: 'proposal' })),
       ...missingFollowThrough.map(item => ({ ...item, kind: 'followup' }))
    ].slice(0, 4);
    const count = $('#radarCount');
    if (count) count.textContent = signals.length ? `${signals.length} open loop${signals.length === 1 ? '' : 's'}` : 'All clear';
    if (!signals.length) {
      rows.innerHTML = '<div class="rounded-lg bg-[var(--color-accent)] border border-[var(--color-line)] p-3"><div class="text-[11px] font-semibold text-[var(--color-primary)]">Nothing slipping through.</div><p class="text-[10px] on-accent-soft mt-1 mb-0 leading-relaxed">Your proposed decisions are handled and accepted calls have a follow-up attached.</p></div>';
      return;
    }
    rows.innerHTML = signals.map(({ decision, index, kind }) => `<div class="rounded-lg border border-[var(--color-line)] p-3"><div class="flex items-start gap-2"><span class="mt-1 w-1.5 h-1.5 rounded-full ${kind === 'proposal' ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-primary)]'} shrink-0"></span><div class="min-w-0 flex-1"><div class="text-[9px] font-mono on-accent-soft">${escapeHTML(decision[0])} · ${kind === 'proposal' ? 'AWAITING A CALL' : kind === 'review' ? 'CHECK-IN DUE' : 'NO NEXT STEP'}</div><div class="text-[11px] font-semibold text-[var(--color-text)] mt-1 leading-snug">${escapeHTML(decision[1])}</div><button type="button" class="radar-action mt-2 text-[10px] text-[var(--color-primary)] font-semibold hover:underline" data-kind="${kind}" data-index="${index}">${kind === 'proposal' ? 'Review decision →' : kind === 'review' ? 'Review status →' : 'Add follow-up →'}</button></div></div></div>`).join('');
    $$('.radar-action', rows).forEach(button => button.onclick = () => {
      const index = Number(button.dataset.index);
      const decision = state.decisions[index];
      if (!decision) return;
             if (button.dataset.kind === 'proposal' || button.dataset.kind === 'review') {
        decisionDetail(index);
        return;
      }
      openFollowup(index);
    });
  }

  function openFollowup(index) {
    const decision = state.decisions[index];
    if (!decision) return;
    openModal('Connect a next step', `<div class="rounded-xl bg-[var(--color-accent)] border border-[var(--color-line)] p-3 mb-4"><div class="text-[9px] uppercase tracking-wider on-accent-soft">Linked decision · ${escapeHTML(decision[0])}</div><div class="text-[12px] font-semibold mt-1">${escapeHTML(decision[1])}</div></div><label class="block text-[10px] font-semibold on-accent-soft mb-1.5" for="followupText">The next action</label><input id="followupText" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" value="Follow up: ${escapeHTML(decision[1])}"><label class="block text-[10px] font-semibold on-accent-soft mt-3 mb-1.5" for="followupOwner">Owner (optional)</label><input id="followupOwner" maxlength="60" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="Who will take this?"><label class="block text-[10px] font-semibold on-accent-soft mt-3 mb-1.5" for="followupDue">Due date (optional)</label><input id="followupDue" type="datetime-local" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><div class="flex justify-end mt-4"><button id="saveFollowup" class="bg-[var(--color-primary)] text-[var(--color-primary-contrast)] rounded-lg px-4 py-2.5 text-[11px] font-semibold">Link follow-up</button></div>`);
    $('#saveFollowup').onclick = () => {
      const text = $('#followupText').value.trim();
      if (!text) {
        $('#followupText').focus();
        return;
      }
      const dueValue = $('#followupDue').value;
             const dueDate = dueValue ? new Date(dueValue) : null;
       if (dueDate && (Number.isNaN(dueDate.getTime()) || dueDate < new Date())) { notify('Choose a future due date, or clear the field.'); return; }
       const due = dueDate ? dueDate.toISOString() : '';
             const task = { id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, due, owner: $('#followupOwner').value.trim(), waitingOn: '', done: false, decisionId: decision[0] };
      state.tasks.unshift(task);
             if (due) state.reminders.push({
         id: Date.now(),
         text,
         due,
         done: false,
         taskId: task.id
       });
      save();
      closeModal();
      renderTasks();
      renderRadar();
      renderNotificationBadge();
      notify(due ? 'Follow-up linked and reminder scheduled.' : 'Follow-up linked to the decision.');
    };
  }

  function renderNotificationBadge() {
    const badge = $('#notificationCount');
    if (!badge) return;
    const count = state.reminders.filter(r => !r.done).length;
    badge.textContent = count > 9 ? '9+' : String(count);
    badge.classList.toggle('hidden', count === 0);
  }

  function showNotifications() {
    const items = state.reminders.filter(r => !r.done).sort((a, b) => new Date(a.due) - new Date(b.due));
    const rows = items.length ? items.map(r => `<div class="rounded-xl border border-[var(--color-line)] p-3 mb-2"><div class="text-[12px] font-semibold">${escapeHTML(r.text)}</div><div class="text-[10px] on-accent-soft mt-1">${escapeHTML(new Date(r.due).toLocaleString())}</div><div class="mt-2 flex flex-wrap items-center gap-3"><button class="dismiss-reminder text-[10px] text-[var(--color-primary)] font-semibold" data-id="${r.id}">Mark done</button><button class="snooze-reminder text-[10px] text-[var(--color-primary)] font-semibold" data-id="${r.id}" data-minutes="15">+15 min</button><button class="snooze-reminder text-[10px] text-[var(--color-primary)] font-semibold" data-id="${r.id}" data-minutes="60">+1 hour</button><button class="snooze-reminder text-[10px] text-[var(--color-primary)] font-semibold" data-id="${r.id}" data-minutes="1440">Tomorrow</button></div></div>`).join('') : '<p class="text-[11px] on-accent-soft">You’re all caught up. Add a reminder to keep a task on your radar.</p>';
    openModal('Notifications & reminders', `${rows}<div class="border-t border-[var(--color-line)] pt-4 mt-4"><h3 class="text-[12px] font-semibold mb-3">Add a reminder</h3><input id="reminderText" class="w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]" placeholder="What should you remember?"><input id="reminderDue" type="datetime-local" class="mt-2 w-full rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[12px]"><button id="saveReminder" class="mt-3 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-[11px] font-semibold text-[var(--color-primary-contrast)]">Save reminder</button><button id="remindersToCalendar" type="button" class="mt-3 ml-2 rounded-lg border border-[var(--color-line)] px-3 py-2.5 text-[11px] font-semibold text-[var(--color-primary)]">Add to calendar (.ics)</button><p class="text-[10px] on-accent-soft mt-2 mb-0">Reminders are stored in this browser. They can alert you while TaskMeet is open.</p></div>`);
    $$('.snooze-reminder', panel).forEach(button => button.onclick = () => {
      const reminder = state.reminders.find(item => item.id === Number(button.dataset.id));
      if (!reminder) return;
      remember('Reminder snoozed');
      const minutes = Number(button.dataset.minutes) || 15;
      const next = new Date(Date.now() + minutes * 60_000);
      reminder.due = next.toISOString();
      reminder.done = false;
      reminder.notified = false;
      save();
      scheduleReminderCheck();
      renderNotificationBadge();
      showNotifications();
      notify(`Snoozed to ${next.toLocaleString()}.`, { action: 'Undo', onAction: applyUndo });
    });
    $$('.dismiss-reminder', panel).forEach(button => button.onclick = () => {
      const reminder = state.reminders.find(item => item.id === Number(button.dataset.id));
      if (reminder) reminder.done = true;
      save();
      showNotifications();
      renderNotificationBadge();
      notify('Reminder marked done.');
    });
    $('#remindersToCalendar').onclick = () => { closeModal(); exportCalendar(); };
    $('#saveReminder').onclick = () => {
      const text = $('#reminderText').value.trim();
      const dueValue = $('#reminderDue').value;
      if (!text || !dueValue) {
        notify('Add a reminder name and date/time.');
        return;
      }
      const due = new Date(dueValue);
      if (Number.isNaN(due.getTime()) || due <= new Date()) {
        notify('Choose a future date and time.');
        return;
      }
      state.reminders.push({
        id: Date.now(),
        text,
        due: due.toISOString(),
        done: false
      });
      save();
      renderNotificationBadge();
      showNotifications();
      notify('Reminder saved.');
    };
  }
  async function toggleNotifications() {
    if (state.notificationsEnabled) {
      state.notificationsEnabled = false;
      save();
      bindView('Settings');
      notify('Browser notifications turned off. In-app reminders remain available.');
      return;
    }
    if (!('Notification' in window)) {
      notify('Browser notifications are not supported here. In-app reminders still work.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        state.notificationsEnabled = true;
        save();
        bindView('Settings');
        notify('Browser notifications enabled.');
      } else notify('Permission was not granted. In-app reminders still work.');
    } catch (_) {
      notify('Could not request notification permission. In-app reminders still work.');
    }
  }
  function openCommandPalette() {
    const commands = [
      { title: 'Quick capture', hint: 'Save a thought to your inbox', run: capture },
      { title: 'Process a meeting', hint: 'Find decisions and follow-ups', run: processMeeting },
      { title: 'Write the story so far', hint: 'Connect notes, decisions, and next steps locally', run: openStory },
      { title: 'Log a decision', hint: 'Create a proposed ledger entry', run: newDecision },
      { title: 'Add a task', hint: 'Create a task or reminder', run: () => $('#addTask')?.click() },
      { title: 'Open reminders', hint: 'See what is coming up', run: showNotifications },
      { title: 'Search your vault', hint: 'Find decisions and evidence', run: () => $('.sidebar-link[data-view="Search"]')?.click() },
      { title: 'Go to today', hint: 'Return to your daily workspace', run: () => $('.sidebar-link[data-view="Today"]')?.click() },
      { title: 'Plan my day', hint: 'Set or update today’s intention', run: () => $('#planBtn')?.click() }
    ];
    const draw = (query = '') => {
      const needle = query.trim();
      const filtered = commands.filter(item => `${item.title} ${item.hint}`.toLowerCase().includes(needle.toLowerCase()));
      const list = $('#commandResults', panel);
      if (!list) return;
      // Two words in, the palette also searches the vault itself, so one box
      // both runs commands and finds the note you were about to go looking for.
      const vault = needle.length >= 2 && window.TaskMeetSearch ? (getSearchIndex()?.search(needle, { limit: 5 }) || []) : [];
      const actionMarkup = filtered.map((item, index) => `<button type="button" class="command-option flex w-full items-center justify-between gap-4 rounded-xl px-3 py-3 text-left hover:bg-[var(--color-accent)]" data-kind="command" data-command="${index}"><span><span class="block text-[12px] font-semibold text-[var(--color-text)]">${escapeHTML(item.title)}</span><span class="block mt-0.5 text-[10px] on-accent-soft">${escapeHTML(item.hint)}</span></span><span class="on-accent-soft">↵</span></button>`).join('');
      const vaultMarkup = vault.length
        ? `<div class="px-3 pb-1 pt-3 text-[9px] font-bold uppercase tracking-[1.1px] on-accent-soft">In your vault</div>` + vault.map((hit, index) => `<button type="button" class="command-option flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--color-accent)]" data-kind="vault" data-vault="${index}"><span class="min-w-0"><span class="block truncate text-[12px] font-medium text-[var(--color-text)]">${escapeHTML(hit.title.slice(0, 90))}</span><span class="block truncate mt-0.5 text-[10px] on-accent-soft">${hit.type} · ${escapeHTML(hit.snippet.replace(/<[^>]+>/g, '').slice(0, 90))}</span></span><span class="on-accent-soft">↗</span></button>`).join('')
        : '';
      list.innerHTML = (actionMarkup || vaultMarkup)
        ? `${actionMarkup}${vaultMarkup}`
        : '<p class="px-3 py-4 text-[11px] text-[var(--color-muted)]">No matching actions, notes, decisions, or follow-ups.</p>';
      $$('.command-option', list).forEach(button => button.onclick = () => {
        if (button.dataset.kind === 'vault') {
          const hit = vault[Number(button.dataset.vault)];
          if (!hit) return;
          closeModal();
          openSearchHit(hit.type, hit.index);
          return;
        }
        const item = filtered[Number(button.dataset.command)];
        if (!item) return;
        closeModal();
        item.run();
      });
    };
    openModal('Quick actions', '<label for="commandQuery" class="sr-only">Filter quick actions</label><input id="commandQuery" autocomplete="off" class="w-full rounded-xl border border-[var(--color-line)] px-3.5 py-3 text-[12px] outline-none focus:border-[var(--color-primary)]" placeholder="What would you like to do?"><div id="commandResults" class="mt-3 max-h-[55vh] overflow-y-auto"></div><p class="mt-3 mb-0 text-[9px] text-[var(--color-muted)]">Tip: use Ctrl/⌘ + Shift + P from anywhere.</p>');
    draw();
    const input = $('#commandQuery', panel);
    input.oninput = () => draw(input.value.trim());
    setTimeout(() => input.focus(), 20);
  }
  $('#commandBtn')?.addEventListener('click', openCommandPalette);
  $('#notificationBtn')?.addEventListener('click', showNotifications);
  $('#verifyBtn')?.addEventListener('click', () => openModal('Notes to re-verify', `<p class="text-[11px] leading-relaxed text-[var(--color-muted)] mt-0">A quick review keeps your reference notes trustworthy.</p><div class="mt-4 space-y-2"><div class="border border-[var(--color-line)] rounded-xl p-3"><div class="text-[12px] font-semibold">SSO rollout checklist</div><div class="text-[10px] text-[var(--color-muted)] mt-1">Reference · last verified 13 months ago</div><div class="flex gap-2 mt-3"><button class="verify-action">Verify</button><button class="edit-action">Edit reference</button><button class="archive-action">Archive</button></div></div><div class="border border-[var(--color-line)] rounded-xl p-3"><div class="text-[12px] font-semibold">Customer handoff process</div><div class="text-[10px] text-[var(--color-muted)] mt-1">Procedure · last verified 7 months ago</div><div class="flex gap-2 mt-3"><button class="verify-action">Verify</button><button class="edit-action">Edit reference</button><button class="archive-action">Archive</button></div></div></div>`));
  $('#reviewNotes')?.addEventListener('click', () => $('#verifyBtn').click());
  $('#modalPanel')?.addEventListener('click', e => {
    const action = e.target.closest('.verify-action, .edit-action, .archive-action');
    if (!action) return;
    const card = action.closest('.border');
    if (action.classList.contains('edit-action')) {
      closeModal();
      notify('Note opened for editing.');
      return;
    }
    card.remove();
    notify(action.classList.contains('archive-action') ? 'Note moved to archive.' : 'Note re-verified today.');
    if (!$('.verify-action', panel)) closeModal();
  });
  $('#modal')?.addEventListener('click', e => {
    if (e.target === modal) closeModal();
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab' && modal && !modal.classList.contains('hidden')) {
      const focusable = $$('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])', panel).filter(element => element.getClientRects().length);
      if (!focusable.length) { e.preventDefault(); panel.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'Space') {
      e.preventDefault();
      capture();
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openCommandPalette();
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      const target = e.target;
      const editing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''));
      if (!editing && undo?.size()) {
        e.preventDefault();
        applyUndo();
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('#searchBtn')?.click();
    }
    // The sidebar has advertised ⌘1–⌘6 next to each view since the first build;
    // until now nothing was bound to them. Bound in the order the sidebar lists.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^[1-6]$/.test(e.key)) {
      const view = ['Today', 'Decisions', 'Inbox', 'Story', 'Search', 'Settings'][Number(e.key) - 1];
      const link = $(`.sidebar-link[data-view="${view}"]`);
      if (link) { e.preventDefault(); link.click(); }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      $('#planBtn')?.click();
    }
  });

  function scheduleReminderCheck() {
    window.clearTimeout(reminderTimer);
    const nextDue = state.reminders.reduce((earliest, reminder) => {
      if (reminder.done || reminder.notified) return earliest;
      const due = new Date(reminder.due).getTime();
      return Number.isFinite(due) && due < earliest ? due : earliest;
    }, Infinity);
    if (Number.isFinite(nextDue)) {
      reminderTimer = window.setTimeout(checkReminders, Math.min(Math.max(0, nextDue - Date.now()), 2147483647));
    }
  }

  function checkReminders() {
    const now = Date.now();
    let changed = false;
    state.reminders.forEach(reminder => {
      if (!reminder.done && !reminder.notified && new Date(reminder.due).getTime() <= now) {
        reminder.notified = true;
        changed = true;
        notify(reminder.text, {
          system: true,
          title: 'TaskMeet reminder',
          reminderId: reminder.id
        });
      }
    });
    if (changed) save();
    scheduleReminderCheck();
  }
  const dateLabel = $('#todayView > div:first-child > div:first-child');
  if (dateLabel) dateLabel.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  const greetingTitle = $('#todayView h1');
  if (greetingTitle) {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    greetingTitle.dataset.greeting = greeting;
  }
  if (encryptedText) showLockScreen();
  applyPersonalization();
  paintIcons();
  renderStats();
  renderDecisionList();
  renderWaitingBoard();
  renderTasks();
  renderRadar();
  renderDecisionConnection();
  renderNotificationBadge();
  if (state.plan && $('#planInput')) $('#planInput').value = state.plan;
  checkReminders();
  // A notification action button, routed back from the service worker.
  navigator.serviceWorker?.addEventListener('message', event => {
    const payload = event.data || {};
    if (payload.type !== 'notification-action') return;
    const reminder = (state.reminders || []).find(item => Number(item.id) === Number(payload.data?.reminderId));
    if (!reminder) {
      notify('That reminder is no longer here.');
      return;
    }
    if (payload.action === 'done') {
      remember('Reminder marked done from a notification');
      reminder.done = true;
      save();
      renderNotificationBadge();
      notify('Reminder marked done.', { action: 'Undo', onAction: applyUndo });
      return;
    }
    if (payload.action === 'snooze') {
      remember('Reminder snoozed from a notification');
      reminder.due = new Date(Date.now() + 60 * 60_000).toISOString();
      reminder.done = false;
      reminder.notified = false;
      save();
      scheduleReminderCheck();
      renderNotificationBadge();
      notify(`Snoozed to ${new Date(reminder.due).toLocaleString()}.`, { action: 'Undo', onAction: applyUndo });
    }
  });
  document.addEventListener('taskmeet-offline-ready', () => notify('Saved on this device. TaskMeet now opens offline.'));
  // Two tabs, one vault: never merge silently. Say what happened and let the
  // person choose which copy to keep.
  window.addEventListener('storage', event => {
    if (!event.key || (event.key !== STORAGE_KEY && event.key !== LEGACY_STORAGE_KEY)) return;
    const sealedSelf = window.TaskMeetVault?.seal ? window.TaskMeetVault.seal(state) : JSON.stringify(state);
    if (!event.newValue || event.newValue === sealedSelf) return;
    // Nothing unsaved here means nothing to lose: take the other tab's vault and
    // re-render, instead of asking the person to reload. With local changes, ask.
    if (lastSavedPayload && sealedSelf === lastSavedPayload) {
      try {
        // The stored payload is sealed; adopt the vault inside it, not the envelope.
        const incoming = window.TaskMeetVault?.unseal
          ? window.TaskMeetVault.unseal(event.newValue)
          : { vault: JSON.parse(event.newValue), state: 'ok' };
        if (!incoming.vault) throw new Error('unreadable');
        state = incoming.vault;
        lastSavedPayload = event.newValue;
        searchIndex = null;
        const view = $('#crumb')?.textContent?.trim() || 'Today';
        bindView(['Today', 'Decisions', 'Inbox', 'Story', 'Search', 'Settings'].includes(view) ? view : 'Today');
        renderTasks();
        renderStats();
        renderRadar();
        renderDecisionConnection();
        renderNotificationBadge();
        notify('Picked up a change from another tab.');
      } catch (_) {
        notify('This vault changed in another tab.', { action: 'Reload', onAction: () => window.location.reload() });
      }
      return;
    }
    // Both sides have changes: offer a merge rather than a reload, because a
    // reload throws away whichever tab the person is not looking at.
    let theirs = null;
    try {
      theirs = window.TaskMeetVault?.unseal ? window.TaskMeetVault.unseal(event.newValue).vault : JSON.parse(event.newValue);
    } catch (_) {
      notify('This vault changed in another tab and could not be read.', { action: 'Reload', onAction: () => window.location.reload() });
      return;
    }
    offerMerge(theirs);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkReminders();
  });
  if (vaultRead.damaged) {
    try {
      localStorage.setItem('taskmeet-vault-damaged', vaultRead.damaged);
    } catch (_) { /* If it cannot be copied, the original is still in place. */ }
    notify(vaultRead.state === 'corrupt'
      ? 'The saved vault failed its integrity check. It is untouched and copied to taskmeet-vault-damaged; this session started from the sample vault.'
      : 'The newest copy of the vault was damaged; the previous copy was loaded and the damaged one kept as taskmeet-vault-damaged.');
  }
  if (migration.changed && migration.from) {
    notify(`Vault upgraded from schema ${migration.from} to ${migration.to}.`, { system: false });
  } else if (migration.ahead) {
    notify('This vault was written by a newer build of TaskMeet. Nothing was changed.');
  }
  applyDeepLink();
  offerRestoreUndo();
  warmSearchIndex();
  // Always offer the tour once for this onboarding version, including existing previews.
  if (!state.welcomeGuideSeen) window.setTimeout(showWelcomeGuide, 250);
})();
