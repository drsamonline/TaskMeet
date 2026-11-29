/* Immersive, self-contained theme home screens. All illustrations are local SVGs. */
(() => {
  'use strict';

  const animeArt = `<svg viewBox="0 0 620 360" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="animeSky" x2="0" y2="1"><stop stop-color="#9166b7"/><stop offset="1" stop-color="#ffd5d9"/></linearGradient><linearGradient id="animeHair" x2="1" y2="1"><stop stop-color="#372b65"/><stop offset="1" stop-color="#a34f91"/></linearGradient></defs>
    <rect width="620" height="360" fill="url(#animeSky)"/><circle cx="460" cy="92" r="57" fill="#ffe5de" opacity=".8"/><path d="M0 250Q115 200 228 250T460 230T700 230V360H0Z" fill="#c58db2"/><path d="M0 278Q130 227 240 280T480 260T650 270V360H0Z" fill="#916e9b"/>
    <g fill="#ffe3ed" opacity=".85"><circle cx="52" cy="39" r="3"/><circle cx="110" cy="112" r="5"/><circle cx="233" cy="53" r="4"/><circle cx="557" cy="183" r="4"/><path d="m77 163 6 9-10 1Zm460-100 7 8-10 3Zm-250 70 6 9-10 1Z"/></g>
    <g transform="translate(160 23)"><path d="M21 261q-20-109 25-169 25-40 73-38 58 1 75 55l18 152Z" fill="#33244f"/><path d="M33 273q10-66 54-78h56q47 12 59 78v64H33Z" fill="#f8eef7"/><path d="m72 204 43 47 40-47 25 16-14 117H60L47 220Z" fill="#6674a8"/><path d="m97 208 18 35 17-35-5 48-12 17-12-17Z" fill="#e55c93"/><path d="M98 170h35v42q-17 18-35 0Z" fill="#f6c6bb"/><path d="M65 100q2-53 52-54 54 2 52 54l-7 52q-9 41-46 45-38-4-46-45Z" fill="#ffdacd"/><path d="M61 120q-9-78 52-87 59-8 66 53l-11 40-10-34-9 18-10-39q-13 33-36 44l4-20q-18 19-40 25Z" fill="url(#animeHair)"/><path d="M61 115q-14 53-10 110l20-29 5-77Zm110-11q18 50 18 111l-24-23-3-74Z" fill="#573666"/><path d="M82 136q11-8 21 0m27 0q11-8 21 0" fill="none" stroke="#57364c" stroke-width="3" stroke-linecap="round"/><ellipse cx="94" cy="143" rx="5" ry="9" fill="#7755a7"/><ellipse cx="141" cy="143" rx="5" ry="9" fill="#7755a7"/><circle cx="96" cy="140" r="2" fill="white"/><circle cx="143" cy="140" r="2" fill="white"/><path d="M109 167q8 6 16 0" stroke="#ba6f78" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="164" cy="83" r="9" fill="#ffd6e5"/><path d="M164 73v20m-10-10h20" stroke="#fff7fb" stroke-width="3"/></g>
    <g transform="translate(359 94) scale(.75)"><path d="M18 255Q14 113 49 73 66 49 103 49q53 0 65 50l10 156Z" fill="#63426b"/><path d="M15 330v-54q7-61 55-75h55q50 14 58 75v54Z" fill="#e7a5b4"/><path d="M84 169h30v38q-15 16-30 0Z" fill="#e9b4a8"/><path d="M56 104q0-48 44-49 46 0 47 49l-4 44q-8 39-43 43-34-4-42-43Z" fill="#ffdccd"/><path d="M52 120Q42 53 94 40q51-10 61 51l-9 26-9-33-12 22-12-32q-16 29-52 41Z" fill="#76506f"/><path d="M73 132q10-7 19 0m18 0q10-7 19 0" stroke="#543745" stroke-width="3" fill="none"/><ellipse cx="83" cy="140" rx="5" ry="8" fill="#795e80"/><ellipse cx="120" cy="140" rx="5" ry="8" fill="#795e80"/><path d="M92 161q8 6 16 0" stroke="#b97078" stroke-width="2" fill="none"/><path d="m68 207 33 36 31-36 14 14-13 109H66L54 221Z" fill="#fff4ee"/><path d="m85 222 16 17 16-17-4 26-12 10-12-10Z" fill="#da6b8b"/></g>
    <path d="M0 348q100-34 215 0t215-4 190-8v24H0Z" fill="#6b5481"/><g fill="#ffcae1"><circle cx="36" cy="316" r="7"/><circle cx="52" cy="308" r="8"/><circle cx="69" cy="318" r="7"/><circle cx="535" cy="319" r="9"/><circle cx="554" cy="310" r="8"/><circle cx="573" cy="319" r="9"/></g></svg>`;
  const galaxyArt = `<svg viewBox="0 0 620 360" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="spaceGlow"><stop stop-color="#6954ac"/><stop offset="1" stop-color="#14132e"/></radialGradient><linearGradient id="spacePlanet" x2="1" y2="1"><stop stop-color="#f6b6d9"/><stop offset=".5" stop-color="#a68bea"/><stop offset="1" stop-color="#554e9c"/></linearGradient></defs><rect width="620" height="360" fill="url(#spaceGlow)"/><g fill="#fff" opacity=".8"><circle cx="36" cy="38" r="2"/><circle cx="130" cy="80" r="2"/><circle cx="208" cy="24" r="1.5"/><circle cx="313" cy="118" r="2"/><circle cx="516" cy="30" r="2"/><circle cx="570" cy="155" r="2"/><circle cx="205" cy="290" r="2"/><circle cx="74" cy="233" r="1.5"/><path d="m484 93 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/></g><circle cx="406" cy="178" r="103" fill="url(#spacePlanet)"/><path d="M312 146q96-42 180 10M308 181q101-42 195 10M323 227q87-37 165 3" fill="none" stroke="#f8c7e7" opacity=".35" stroke-width="10"/><ellipse cx="406" cy="178" rx="168" ry="42" transform="rotate(-20 406 178)" fill="none" stroke="#d9c4ff" stroke-width="5" opacity=".7"/><circle cx="144" cy="177" r="30" fill="#7cc3d6"/><circle cx="157" cy="166" r="7" fill="#b1e9ed" opacity=".7"/><circle cx="549" cy="271" r="17" fill="#f2b483"/></svg>`;
  const waterfallArt = `<svg viewBox="0 0 620 360" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="fallSky" x2="0" y2="1"><stop stop-color="#b1dce1"/><stop offset="1" stop-color="#eaf4df"/></linearGradient><linearGradient id="fallWater" x2="0" y2="1"><stop stop-color="#efffff"/><stop offset="1" stop-color="#67c2ce"/></linearGradient></defs><rect width="620" height="360" fill="url(#fallSky)"/><circle cx="490" cy="60" r="31" fill="#fff6c8"/><path d="m0 220 145-155 92 118L340 40l145 150 135-108v278H0Z" fill="#91b7a5"/><path d="m0 250 150-119 91 92 106-121 113 102 160-78v234H0Z" fill="#5d927d"/><path d="M260 119h112l-15 25 9 27-11 26 16 75H247l16-75-10-25 15-27Z" fill="#e8f7ef"/><path d="M275 145h83l-9 28 10 27-8 72H262l11-72-9-29Z" fill="url(#fallWater)"/><path d="M287 162v71m27-77-8 83m28-81-3 67" stroke="white" opacity=".65" stroke-width="3"/><ellipse cx="315" cy="292" rx="182" ry="49" fill="#5eb5b2"/><path d="M183 293q44 15 89 0t89 0 90 0" stroke="#d9f6eb" stroke-width="3" fill="none"/><g fill="#285d47"><path d="m28 274 30-126 32 126H72v49H46v-49Zm80 5 23-91 25 91h-15v43h-20v-43Zm384-4 31-131 33 131h-20v51h-26v-51Zm76 7 21-93 25 93h-14v43h-19v-43Z"/></g><path d="M0 332q125-32 235 3t220-1 165-12v38H0Z" fill="#39745c"/></svg>`;

  const horrorArt = `<svg viewBox="0 0 620 360" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect width="620" height="360" fill="#0f0c0e"/><circle cx="480" cy="70" r="38" fill="#3a2f2a"/><path d="M0 210q110-55 210 0 110 55 220 0 110-55 190 0v150H0Z" fill="#1f1918"/><path d="M120 180v90M180 165v105M460 170v95M520 185v80" stroke="#3f2b2a" stroke-width="18"/><g fill="#2c2524"><path d="M210 240l40-60 35 60zM340 245l45-65 30 65z"/></g><circle cx="240" cy="95" r="6" fill="#5c4845"/><circle cx="380" cy="100" r="5" fill="#5c4845"/></svg>`;

  const retroArt = `<svg viewBox="0 0 620 360" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect width="620" height="360" fill="#2a2118"/><rect x="80" y="60" width="460" height="240" rx="12" fill="#3f2f22" stroke="#d4b78a" stroke-width="12"/><rect x="110" y="90" width="400" height="170" rx="4" fill="#1f160f"/><rect x="130" y="110" width="80" height="60" fill="#d4b78a"/><rect x="230" y="110" width="80" height="60" fill="#d4b78a"/><rect x="330" y="110" width="80" height="60" fill="#d4b78a"/><circle cx="310" cy="260" r="18" fill="#d4b78a"/></svg>`;

  const configs = {
    anime: ['THE LITTLE THINGS MATTER', 'Your next chapter', 'A little space for big ideas, quiet plans, and everything in between.', animeArt, 'anime'],
    galaxy: ['MISSION CONTROL  /  YOUR UNIVERSE', 'Make space for ideas.', 'Every bright idea starts somewhere. Explore your personal universe.', galaxyArt, 'galaxy'],
    waterfall: ['TAKE A BREATH  /  FIND YOUR FLOW', 'Let things flow.', 'A quieter place for the things you want to remember.', waterfallArt, 'waterfall'],
    horror: ['THE NIGHT SHIFT', 'Keep your wits about you.', 'Your notes and next steps await in the shadows.', horrorArt, 'horror'],
    retro: ['GOOD IDEAS NEVER GET OLD', 'Press play on your day.', 'Your personal collection of notes and next steps.', retroArt, 'retro']
  };
  const familyCopy = {
    nature: ['FIELD NOTES', 'Grow at your own pace.', 'A little room to think, tend, and begin again.'],
    water: ['THE QUIET TIDE', 'Find your flow.', 'Collect your thoughts and let the rest drift away.'],
    land: ['OPEN HORIZONS', 'Room to wander.', 'Keep the important things close on the way.'],
    space: ['YOUR PERSONAL ORBIT', 'Explore your space.', 'A universe of ideas, all in one place.'],
    magic: ['THE LITTLE BOOK OF IDEAS', 'A little everyday magic.', 'Gather your thoughts, plans, and possibilities.'],
    arcade: ['PLAYER ONE · READY', 'Choose your next move.', 'Your quests, ideas, and wins are right here.'],
    tiles: ['READY PLAYER ONE', 'Build your day.', 'A world of ideas, one block at a time.'],
    tech: ['SYSTEM / ONLINE', 'Your command center.', 'Capture signals. Make decisions. Keep moving.'],
    science: ['THE IDEA LAB', 'Curiosity starts here.', 'Observe, connect, and make your next discovery.'],
    transit: ['YOUR NEXT STOP', 'All aboard.', 'A clear route from ideas to action.'],
    city: ['AROUND THE BLOCK', 'Your day, mapped out.', 'Everything you need, right in your neighborhood.'],
    paper: ['THE DAILY EDITION', 'A place for good ideas.', 'Notes, decisions, and the work worth keeping.'],
    retro: ['GOOD IDEAS NEVER GET OLD', 'Press play on your day.', 'Your personal collection of notes and next steps.'],
    hero: ['YOUR STORY STARTS HERE', 'Make your next move.', 'Every great story begins with a decision.'],
    horror: ['THE NIGHT SHIFT', 'Keep your wits about you.', 'Your notes and next steps await in the shadows.'],
    care: ['YOUR DAILY CHECK-IN', 'A little care goes a long way.', 'A clear and thoughtful place for your day.'],
    abstract: ['THE CREATIVE SPACE', 'Make room to imagine.', 'A canvas for thoughts, plans, and possibilities.'],
    iconic: ['THE BIG PICTURE', 'Ideas in focus.', 'Make a bold start with what matters.'],
    minimal: ['A LITTLE CLARITY', 'Less noise. More meaning.', 'Your thoughts, without the clutter.'],
    minimalicon: ['A LITTLE CLARITY', 'Less noise. More meaning.', 'Your thoughts, without the clutter.'],
    largeicon: ['YOUR SPACE', 'Think big.', 'A bold place for everything that matters.'],
    textonly: ['NOTES / TODAY', 'A space to think.', 'Just the essentials, in your own words.'],
    micro: ['WORKSPACE / 01', 'Everything in its place.', 'A compact home for your ideas.'],
    highcontrast: ['YOUR WORKSPACE', 'Clear by design.', 'Find what matters and move forward.'],
    dark: ['YOUR WORKSPACE', 'Focus on what matters.', 'A calm space for your thoughts.']
  };
  const icons = {
    nature: ['❀', '✿', '❧'],
    water: ['≈', '◌', '◒'],
    land: ['☼', '△', '⌁'],
    space: ['☼', '✦', '☾'],
    magic: ['✧', '✦', '☾'],
    arcade: ['▶', '＋', '★'],
    tiles: ['▦', '＋', '◆'],
    tech: ['⌘', '＋', '⌁'],
    science: ['⚛', '＋', '∑'],
    transit: ['◉', '＋', '↗'],
    city: ['⌂', '＋', '▥'],
    paper: ['01', '02', '03'],
    retro: ['▶', '●', '▣'],
    hero: ['✦', '＋', '⚡'],
    horror: ['☾', '＋', '☠'],
    care: ['♡', '✚', '✓'],
    abstract: ['◉', '＋', '◈'],
    iconic: ['◆', '＋', '●']
  };
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c]));

  function enhance() {
    const mood = document.body.dataset.mood || 'garden';
    const family = document.body.dataset.worldFamily || 'nature';
    const world = document.getElementById('themeWorld');
    if (!world || ['windows', 'tiles'].includes(family) && mood === 'nokia' || family === 'windows') return;
    const special = configs[mood];
    const copy = special || familyCopy[family] || ['YOUR PERSONAL SPACE', 'Make it yours.', 'A home for your thoughts and ideas.'];
    const existingArt = world.querySelector('.world-art')?.innerHTML || '';
    const art = special ? special[3] : existingArt;
    const style = special ? special[4] : family;
    const symbols = icons[family] || ['◷', '＋', '✓'];
    world.classList.add('experience', `experience-${style}`);
    world.innerHTML = `<div class="experience-art">${art}</div><div class="experience-content"><div class="experience-label"><span>✦</span> ${escape(copy[0])}</div><h2>${escape(copy[1])}</h2><p>${escape(copy[2])}</p><div class="experience-actions"><button type="button" data-world-view="Today"><span>${symbols[0]}</span><b>Today</b></button><button type="button" data-world-capture><span>${symbols[1]}</span><b>Capture</b></button><button type="button" data-world-view="Decisions"><span>${symbols[2]}</span><b>Ledger</b></button></div></div><div class="experience-signature">${escape(mood.toUpperCase())} <span> / </span> YOUR SPACE</div>`;
  }
  window.addEventListener('taskmeet-theme-change', enhance);
  // The illustrations are a few thousand SVG nodes. Rendering them before first paint
  // put them on the critical path — the CPU profile showed the cost sitting in layout
  // and paint, not in a function — so the first paint happens without them and the
  // art arrives as soon as the main thread is free.
  const whenIdle = window.requestIdleCallback
    ? callback => window.requestIdleCallback(callback, { timeout: 1200 })
    : callback => window.setTimeout(callback, 60);
  whenIdle(() => {
    document.body.classList.add('art-ready');
    enhance();
  });
})();
