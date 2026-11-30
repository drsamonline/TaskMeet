/*
 * TaskMeet — the theme set, in one place.
 *
 * Fifteen themes had accumulated with no taxonomy: moods (garden, night) sat beside
 * operating systems (win11, xp, aero) and games (minecraft, roblox, cod). A person
 * could not tell what "aurora" meant next to "aero", and every theme costs contrast
 * work, an art treatment and a dark/light answer of its own.
 *
 * Six remain, chosen so that each answers a different need rather than a different
 * mascot: the default, a dark one, a cool one, a warm one, an expressive dark one,
 * and one built for legibility. Every retired id maps to the nearest survivor, so a
 * vault saved under "minecraft" opens in "garden" rather than falling back silently.
 *
 * Public surface: window.TaskMeetThemes
 *   .catalog  [[id, mark, name, description, [primary, accent, background]], ...]
 *   .aliases  { retiredId: survivingId }
 *   .ids()    the surviving ids
 *   .resolve(id) the id to use for a stored value
 */
(() => {
  'use strict';

  const CATALOG = [
    ['garden', '❀', 'Garden', 'Sage, calm, and natural — the default', ['#176b55', '#d8eadf', '#f4f8f3']],
    ['night', '🌙', 'Night', 'Deep forest tones for low-light work', ['#78b59b', '#35453c', '#202925']],
    ['ocean', '🌊', 'Ocean', 'Cool blue with a flowing, airy feel', ['#286d82', '#c7e0e8', '#edf6f8']],
    ['clay', '☀️', 'Clay', 'Warm terracotta and sunlit paper', ['#a85e3c', '#e8c7ad', '#faf1e8']],
    ['galaxy', '✦', 'Galaxy', 'Cosmic violet on a midnight canvas', ['#ac8cff', '#38245d', '#0c1020']],
    ['highcontrast', '◐', 'High contrast', 'Bold edges and easy-to-read controls', ['#064fc4', '#d7e4ff', '#ffffff']]
  ];

  // Everything retired, mapped to the survivor that reads closest. Order matters only
  // for documentation; lookup is a plain object.
  const ALIASES = {
    // operating-system pastiches
    win11: 'ocean', win10: 'ocean', aero: 'ocean', xp: 'ocean', nokia: 'highcontrast',
    // editorial and print pastiches
    newsroom: 'clay', blueprint: 'ocean', retro: 'clay', coffee: 'clay',
    // game pastiches
    cyberpunk: 'galaxy', anime: 'clay', waterfall: 'ocean',
    // older mood names
    nature: 'garden', forest: 'garden', wellness: 'garden', home: 'garden', village: 'garden',
    minecraft: 'garden', roblox: 'highcontrast', cod: 'night', gamer: 'galaxy', arcade: 'galaxy',
    pixel: 'galaxy', programmer: 'night', hacker: 'night', bolt: 'galaxy',
    beach: 'ocean', arctic: 'ocean', oceanic: 'ocean', globe: 'ocean', doctor: 'ocean', atoms: 'ocean',
    desert: 'clay', sunset: 'clay', teacher: 'clay', town: 'clay', car: 'clay',
    dark: 'night', tech: 'ocean', professional: 'ocean', city: 'ocean', train: 'ocean',
    bus: 'ocean', physics: 'ocean', maths: 'ocean', sakura: 'clay', pastel: 'clay',
    lavender: 'galaxy', studio: 'clay', abstract: 'galaxy', iconic: 'highcontrast', largeicon: 'highcontrast',
    minimal: 'highcontrast', minimalicon: 'highcontrast', textonly: 'highcontrast', micro: 'highcontrast',
    retrobw: 'highcontrast', aurora: 'galaxy', moon: 'night', wizard: 'galaxy', rocket: 'galaxy',
    villain: 'galaxy', horror: 'night', zombie: 'night', apocalypse: 'night',
    samurai: 'night', ninja: 'night', mortalkombat: 'night', streetfighter: 'night'
  };

  const IDS = CATALOG.map(([id]) => id);

  function resolve(value) {
    const id = String(value || '').trim();
    if (IDS.includes(id)) return id;
    if (ALIASES[id] && IDS.includes(ALIASES[id])) return ALIASES[id];
    return IDS[0];
  }

  window.TaskMeetThemes = { catalog: CATALOG, aliases: ALIASES, ids: () => IDS.slice(), resolve };
})();
