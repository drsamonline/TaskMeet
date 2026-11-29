/*
 * TaskMeet — vault storage keys and migration.
 *
 * The app was renamed from DayDoc to TaskMeet, and the vault key with it. The
 * migration has been running in app.js since then with no test: if it chose the
 * wrong key, or trusted a half-written value, a user's vault would silently come
 * back as the sample data. This module owns that decision so it can be tested.
 *
 * Rules:
 *   - the new key wins whenever it parses to an object with any recognised field
 *   - otherwise the legacy key is used, and the caller is told it was a migration
 *   - a value that does not parse is ignored, never thrown
 *
 * Public surface: window.TaskMeetVault
 *   .read(storage, primaryKey, legacyKey) -> { raw, fromLegacy, key }
 *   .VERSION
 */
(() => {
  'use strict';

  const VERSION = 1;
  const FIELDS = ['decisions', 'tasks', 'inbox', 'reminders', 'meetingTemplates', 'storyMedia', 'plan', 'profileName', 'mood', 'features'];

  function parseValue(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function hasVaultContent(raw) {
    if (!raw) return false;
    return FIELDS.some(field => raw[field] !== undefined && raw[field] !== null);
  }

  function read(storage, primaryKey, legacyKey) {
    let primary = null;
    let legacy = null;
    try {
      primary = parseValue(storage.getItem(primaryKey));
      if (!hasVaultContent(primary)) legacy = parseValue(storage.getItem(legacyKey));
    } catch (_) {
      // Private mode, a blocked origin, or a storage object that throws on read.
      return { raw: {}, fromLegacy: false, key: null };
    }
    if (hasVaultContent(primary)) return { raw: primary, fromLegacy: false, key: primaryKey };
    if (hasVaultContent(legacy)) return { raw: legacy, fromLegacy: true, key: legacyKey };
    return { raw: {}, fromLegacy: false, key: null };
  }

  // ---- schema versions -------------------------------------------------------
  // v1: the shape the app shipped with. v2: every decision carries a meta object at
  // index 6, every task carries an id and a repeat field, and the vault records the
  // version it was written with. Steps are applied in order and are idempotent.
  const SCHEMA = 2;

  function metaOf(decision) {
    const meta = decision[6];
    return meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
  }

  const STEPS = {
    1: raw => {
      // Decisions were arrays of six; a seventh slot holds the metadata object.
      if (Array.isArray(raw.decisions)) {
        raw.decisions = raw.decisions.map((decision, index) => {
          if (!Array.isArray(decision)) return decision;
          const copy = decision.slice(0, 7);
          while (copy.length < 6) copy.push('');
          copy[6] = metaOf(copy);
          if (!copy[0]) copy[0] = `DR-${String(index + 1).padStart(4, '0')}`;
          return copy;
        });
      }
      if (Array.isArray(raw.tasks)) {
        raw.tasks = raw.tasks.map((task, index) => {
          if (!task || typeof task !== 'object') return task;
          return { ...task, id: task.id || `task-migrated-${index}`, repeat: task.repeat || '' };
        });
      }
      return raw;
    }
  };

  function migrate(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { vault: raw, from: SCHEMA, to: SCHEMA, changed: false };
    const from = Number.isFinite(Number(raw.schemaVersion)) ? Number(raw.schemaVersion) : 1;
    if (from > SCHEMA) {
      // Written by a newer build: do not touch it, and do not pretend to understand it.
      return { vault: raw, from, to: from, changed: false, ahead: true };
    }
    let vault = raw;
    let changed = false;
    for (let version = from; version < SCHEMA; version += 1) {
      const step = STEPS[version];
      if (!step) continue;
      vault = step({ ...vault });
      changed = true;
    }
    if (vault.schemaVersion !== SCHEMA) {
      vault = { ...vault, schemaVersion: SCHEMA };
      changed = true;
    }
    return { vault, from, to: SCHEMA, changed, ahead: false };
  }

  // ---- merging two vaults ----------------------------------------------------
  // Used when two tabs both have changes. Union by id, this tab wins on a conflict,
  // nothing is deleted — a merge that can delete is a merge that loses work.
  function mergeVaults(mine, theirs) {
    const result = { ...mine };
    const report = { decisions: 0, notes: 0, tasks: 0, reminders: 0 };
    const keyOf = (item, fallback) => {
      if (Array.isArray(item)) return String(item[0] || '');
      if (item && typeof item === 'object') return String(item.id || item.uid || '');
      return fallback;
    };
    const mergeList = (field, other, idOf) => {
      const ours = Array.isArray(result[field]) ? result[field].slice() : [];
      const seen = new Set(ours.map(item => idOf(item)).filter(Boolean));
      (Array.isArray(other?.[field]) ? other[field] : []).forEach(item => {
        const id = idOf(item);
        if (id && seen.has(id)) return; // this tab's copy stays
        ours.push(item);
        if (id) seen.add(id);
        report[field === 'inbox' ? 'notes' : field] += 1;
      });
      result[field] = ours;
    };
    mergeList('decisions', theirs, item => keyOf(item, ''));
    mergeList('inbox', theirs, item => keyOf(item, ''));
    mergeList('tasks', theirs, item => keyOf(item, ''));
    mergeList('reminders', theirs, item => keyOf(item, ''));
    const added = report.decisions + report.notes + report.tasks + report.reminders;
    return { vault: result, added, report };
  }

  window.TaskMeetVault = { read, VERSION, FIELDS, SCHEMA, migrate, mergeVaults };
})();
