/*
 * TaskMeet — undo history.
 *
 * The app already offered "Undo" in a toast for two actions, and that undo died
 * with the toast. This is one stack for every destructive change: capture a
 * snapshot before the mutation, restore it on Ctrl/Cmd+Z or on the toast action.
 *
 * Snapshots are serialised strings, not object references: a snapshot that shared
 * structure with the live state would be mutated along with it, which is the
 * classic way an undo stack quietly stops working.
 *
 * Pure logic, no DOM: loaded by the app and by tests/test.mjs alike.
 *
 * Public surface: window.TaskMeetUndo
 *   .create({ limit, capture, restore })
 *     .snapshot(label) -> number   push the current state, return stack depth
 *     .undo()          -> string|null   restore the newest snapshot, return its label
 *     .peek()          -> string|null   the label undo would use
 *     .size()          -> number
 *     .clear()
 */
(() => {
  'use strict';

  function create(options = {}) {
    const limit = Number.isFinite(options.limit) && options.limit > 0 ? options.limit : 25;
    const capture = typeof options.capture === 'function' ? options.capture : () => '{}';
    const restore = typeof options.restore === 'function' ? options.restore : () => {};
    const stack = [];

    function snapshot(label) {
      let data;
      try {
        data = capture();
      } catch (error) {
        // A capture that throws must not take the caller's action down with it.
        return stack.length;
      }
      stack.push({ label: String(label || 'Change'), data, at: Date.now() });
      while (stack.length > limit) stack.shift();
      return stack.length;
    }

    function undo() {
      const entry = stack.pop();
      if (!entry) return null;
      restore(entry.data, entry.label);
      return entry.label;
    }

    return {
      snapshot,
      undo,
      peek: () => (stack.length ? stack[stack.length - 1].label : null),
      size: () => stack.length,
      clear: () => { stack.length = 0; }
    };
  }

  window.TaskMeetUndo = { create };
})();
