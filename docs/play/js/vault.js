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

  window.TaskMeetVault = { read, VERSION, FIELDS };
})();
