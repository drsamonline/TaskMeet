/* Theme worlds: local inline illustrations and themed controls; no external image requests. */
(() => {
  'use strict';
  const glyphs = {
    garden: '❀',
    ocean: '≈',
    clay: '☼',
    night: '☾',
    win11: '⊞',
    win10: '▦',
    aero: '✧',
    xp: '▣',
    nokia: '◆',
    galaxy: '✦',
    anime: '桜',
    gamer: '♜',
    tech: '⌘',
    professional: '▤',
    doctor: '✚',
    teacher: '▣',
    abstract: '◉',
    iconic: '◈',
    nature: '❧',
    waterfall: '⌁',
    beach: '☼',
    sunset: '◒',
    forest: '♣',
    desert: '△',
    sakura: '❀',
    cyberpunk: 'ϟ',
    retro: '▤',
    pastel: '◌',
    minimal: '○',
    coffee: '☕',
    lavender: '✿',
    arctic: '❄',
    aurora: '✧',
    oceanic: '◉',
    highcontrast: '◐',
    newsroom: '▤',
    studio: '✳',
    wellness: '❋',
    blueprint: '⌗',
    arcade: '▣',
    minimalicon: '◉',
    largeicon: '✹',
    textonly: 'Aa',
    micro: '▪',
    programmer: '</>',
    hacker: '⌁',
    wizard: '✦',
    superpower: 'ϟ',
    villain: '♟',
    dark: '◐',
    horror: '☠',
    zombie: '☣',
    apocalypse: '☄',
    bolt: 'ϟ',
    atoms: '⚛',
    physics: '∑',
    maths: 'π',
    home: '⌂',
    village: '⌂',
    town: '▥',
    city: '▥',
    train: '↝',
    bus: '▰',
    car: '⌁',
    rocket: '↗',
    globe: '◎',
    moon: '☾',
    samurai: '⚔',
    ninja: '忍',
    mortalkombat: '龍',
    streetfighter: '拳',
    pixel: '▦',
    retrobw: '◧',
    minecraft: '▧',
    roblox: '⬡',
    cod: '✚'
  };
  const families = {
    garden: 'nature',
    nature: 'nature',
    forest: 'nature',
    village: 'nature',
    home: 'nature',
    wellness: 'nature',
    doctor: 'care',
    waterfall: 'water',
    beach: 'water',
    ocean: 'water',
    oceanic: 'water',
    arctic: 'water',
    sunset: 'land',
    desert: 'land',
    sakura: 'nature',
    anime: 'anime',
    galaxy: 'space',
    night: 'space',
    moon: 'space',
    aurora: 'space',
    rocket: 'space',
    globe: 'space',
    wizard: 'magic',
    abstract: 'abstract',
    studio: 'abstract',
    pastel: 'abstract',
    lavender: 'abstract',
    iconic: 'iconic',
    professional: 'paper',
    newsroom: 'paper',
    teacher: 'paper',
    coffee: 'paper',
    clay: 'paper',
    retro: 'retro',
    retrobw: 'retro',
    nokia: 'tiles',
    pixel: 'tiles',
    minecraft: 'tiles',
    roblox: 'tiles',
    arcade: 'tiles',
    gamer: 'arcade',
    cyberpunk: 'arcade',
    superpower: 'hero',
    villain: 'hero',
    samurai: 'hero',
    ninja: 'hero',
    mortalkombat: 'hero',
    streetfighter: 'hero',
    horror: 'horror',
    zombie: 'horror',
    apocalypse: 'horror',
    cod: 'horror',
         atoms: 'science',
    physics: 'science',
    maths: 'science',
    blueprint: 'science',
    tech: 'tech',
    programmer: 'tech',
    hacker: 'tech',
    bolt: 'tech',
    minimal: 'minimal',
    minimalicon: 'minimalicon',
    largeicon: 'largeicon',
    textonly: 'textonly',
    micro: 'micro',
    highcontrast: 'highcontrast',
    dark: 'dark',
    train: 'transit',
    bus: 'transit',
    car: 'transit',
    city: 'city',
    town: 'city',
    win11: 'windows',
    win10: 'windows',
    aero: 'windows',
    xp: 'windows'
  };
  const appLinks = [
    ['Today', '◷'],
    ['Decisions', '✓'],
    ['Inbox', '▤'],
    ['Story', '✳'],
    ['Projects', '▦'],
    ['People', '♙'],
    ['Procedures', '⌁'],
    ['Search', '⌕'],
    ['Settings', '⚙']
  ];
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [char]));

  function scenery(family, glyph) {
    const opening = '<svg viewBox="0 0 520 150" role="img" aria-label="Theme illustration" xmlns="http://www.w3.org/2000/svg">';
    const scenes = {
      nature: '<circle cx="433" cy="32" r="19" fill="var(--world-sun)"/><path d="M0 117 101 44l74 62 91-86 101 98 77-66 76 58v40H0Z" fill="var(--world-land)"/><path d="m0 135 120-61 94 62 87-50 101 43 78-30 40 26v25H0Z" fill="var(--world-land2)"/><g fill="var(--world-leaf)"><path d="m62 124 18-53 18 53H86v22H74v-22Zm367 0 20-59 20 59h-14v22h-12v-22Z"/><circle cx="139" cy="89" r="22"/><circle cx="381" cy="95" r="25"/></g><path d="M265 45h30l-5 20 9 39h-39l10-39Z" fill="var(--world-water)"/>',
      water: '<circle cx="427" cy="34" r="20" fill="var(--world-sun)"/><path d="M0 90q70-30 140 0t140 0 140 0 140 0v60H0Z" fill="var(--world-water)"/><path d="M0 111q70-30 140 0t140 0 140 0 140 0" fill="none" stroke="var(--world-foam)" stroke-width="7"/><path d="M0 130q70-25 140 0t140 0 140 0 140 0v20H0Z" fill="var(--world-water2)"/>',
      space: '<circle cx="425" cy="35" r="27" fill="var(--world-planet)"/><ellipse cx="425" cy="35" rx="44" ry="12" transform="rotate(-22 425 35)" fill="none" stroke="var(--world-star)" stroke-width="3"/><circle cx="65" cy="30" r="2" fill="var(--world-star)"/><circle cx="146" cy="72" r="3" fill="var(--world-star)"/><circle cx="350" cy="96" r="2" fill="var(--world-star)"/><path d="m236 25 5 13 13 5-13 5-5 13-5-13-13-5 13-5Z" fill="var(--world-star)"/><circle cx="280" cy="104" r="30" fill="var(--world-planet2)"/>',
      anime: '<path d="M93 150c2-37 21-57 50-57s48 20 50 57" fill="var(--world-character)"/><ellipse cx="143" cy="73" rx="33" ry="39" fill="var(--world-skin)"/><path d="M111 66q-4-44 31-48 37 3 36 49l-13-18-10 13-13-19-15 22-13-11Z" fill="var(--world-hair)"/><path d="M127 78h7m25 0h7" stroke="var(--world-ink)" stroke-width="4" stroke-linecap="round"/><path d="M136 94q8 6 16 0" fill="none" stroke="var(--world-ink)" stroke-width="2" stroke-linecap="round"/><path d="m212 34 6 16 16 6-16 6-6 16-6-16-16-6 16-6Z" fill="var(--world-star)"/><circle cx="266" cy="36" r="5" fill="var(--world-star)"/><circle cx="52" cy="58" r="4" fill="var(--world-star)"/>',
      tech: '<path d="M0 34h105l23 24h84m54 52h84l28-28h142M44 150v-32l38-38h46m232-80v37l-30 30h-66" fill="none" stroke="var(--world-line)" stroke-width="3"/><g fill="var(--world-signal)"><circle cx="105" cy="34" r="5"/><circle cx="266" cy="58" r="5"/><circle cx="340" cy="110" r="5"/><circle cx="232" cy="80" r="5"/><circle cx="387" cy="30" r="5"/></g><rect x="165" y="34" width="128" height="82" rx="9" fill="var(--world-device)" stroke="var(--world-line)" stroke-width="3"/><path d="m207 59-15 15 15 15m41-30 15 15-15 15m-10-20-9 25" fill="none" stroke="var(--world-signal)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
      science: '<ellipse cx="260" cy="75" rx="83" ry="30" fill="none" stroke="var(--world-line)" stroke-width="4"/><ellipse cx="260" cy="75" rx="83" ry="30" transform="rotate(60 260 75)" fill="none" stroke="var(--world-signal)" stroke-width="4"/><ellipse cx="260" cy="75" rx="83" ry="30" transform="rotate(-60 260 75)" fill="none" stroke="var(--world-line)" stroke-width="4"/><circle cx="260" cy="75" r="12" fill="var(--world-signal)"/><circle cx="337" cy="75" r="7" fill="var(--world-planet)"/>',
      transit: '<path d="M76 94V50q0-21 21-21h119q21 0 21 21v44Z" fill="var(--world-device)" stroke="var(--world-line)" stroke-width="4"/><path d="M92 49h63v30H92Zm75 0h53v30h-53Z" fill="var(--world-glass)"/><circle cx="112" cy="98" r="13" fill="var(--world-ink)"/><circle cx="212" cy="98" r="13" fill="var(--world-ink)"/><path d="M257 110h225M286 83h151" stroke="var(--world-line)" stroke-width="4" stroke-linecap="round"/><path d="m407 75 15 8-15 8" fill="none" stroke="var(--world-signal)" stroke-width="4"/>',
      city: '<path d="M0 135h520" stroke="var(--world-line)" stroke-width="4"/><path d="M48 135V70h70v65m18 0V42h82v93m24 0V81h57v54m17 0V26h92v109m18 0V61h67v74" fill="var(--world-building)" stroke="var(--world-line)" stroke-width="3"/><g fill="var(--world-window)"><path d="M62 84h12v12H62zm29 0h12v12H91zm-29 24h12v12H62zm65-39h13v13h-13zm32 0h13v13h-13zm-32 26h13v13h-13zm32 0h13v13h-13zm123 18h10v12h-10zm115-72h13v13h-13zm33 0h13v13h-13zm-33 27h13v13h-13z"/></g>',
      tiles: '<rect x="62" y="27" width="76" height="76" fill="var(--world-tile1)"/><rect x="146" y="27" width="76" height="76" fill="var(--world-tile2)"/><rect x="230" y="27" width="76" height="76" fill="var(--world-tile3)"/><rect x="314" y="27" width="76" height="76" fill="var(--world-tile4)"/><rect x="398" y="27" width="60" height="76" fill="var(--world-tile2)"/><path d="M62 111h396" stroke="var(--world-line)" stroke-width="6"/>',
      paper: '<path d="M141 26h174l67 65v63H141Z" fill="var(--world-paper)" stroke="var(--world-line)" stroke-width="3"/><path d="M315 27v64h65M170 63h104m-104 23h79m-79 23h149m-149 23h120" stroke="var(--world-signal)" stroke-width="4" stroke-linecap="round"/><path d="M113 51v89q0 15 17 15h215" fill="none" stroke="var(--world-line)" stroke-width="3"/>',
      hero: '<path d="m260 19 18 38 42 6-30 30 7 43-37-20-37 20 7-43-30-30 42-6Z" fill="var(--world-signal)"/><path d="M92 137c7-37 30-56 67-56 35 0 56 19 63 56" fill="var(--world-device)"/><circle cx="159" cy="67" r="31" fill="var(--world-planet)"/><path d="M355 145c5-33 23-50 51-50s46 17 51 50" fill="var(--world-character)"/><circle cx="406" cy="67" r="27" fill="var(--world-skin)"/><path d="m379 65q3-36 29-36t27 37l-16-12-12 12-11-11Z" fill="var(--world-hair)"/>',
      horror: '<path d="M0 120q85-43 170 0t170 0 180 0v30H0Z" fill="var(--world-land)"/><circle cx="392" cy="49" r="31" fill="var(--world-moon)"/><path d="M182 146V91q0-51 40-51t40 51v55" fill="var(--world-building)"/><path d="M198 94h12v15h-12zm34 0h12v15h-12z" fill="var(--world-signal)"/><path d="M0 37h95m-45-9v18m285-19h90m-45-9v18" stroke="var(--world-fog)" stroke-width="3"/>',
      windows: '<rect x="96" y="31" width="137" height="44" rx="8" fill="var(--world-device)"/><rect x="251" y="31" width="137" height="44" rx="8" fill="var(--world-device)"/><rect x="96" y="83" width="137" height="44" rx="8" fill="var(--world-device)"/><rect x="251" y="83" width="137" height="44" rx="8" fill="var(--world-device)"/><path d="m154 40 29-4v15h-29Zm35-5 34-5v21h-34Zm-35 20h29v16l-29-4Zm35 0h34v21l-34-4Z" fill="var(--world-signal)"/>',
      care: '<path d="M260 124s-64-36-64-72c0-36 49-43 64-11 15-32 64-25 64 11 0 36-64 72-64 72Z" fill="var(--world-signal)"/><path d="M244 65h12V53h12v12h12v12h-12v12h-12V77h-12Z" fill="var(--world-paper)"/>',
      abstract: '<circle cx="188" cy="77" r="49" fill="var(--world-signal)"/><rect x="247" y="34" width="92" height="92" rx="26" transform="rotate(18 247 34)" fill="var(--world-planet)"/><path d="m374 122 44-83 46 83Z" fill="var(--world-land)"/>',
      retro: '<rect x="151" y="22" width="218" height="124" rx="12" fill="var(--world-device)" stroke="var(--world-line)" stroke-width="5"/><rect x="168" y="38" width="184" height="82" rx="5" fill="var(--world-glass)"/><path d="M182 95h21V70h22V52h24v42h22V63h24v32h37" fill="none" stroke="var(--world-signal)" stroke-width="5" stroke-linejoin="round"/><circle cx="334" cy="132" r="5" fill="var(--world-signal)"/>',
      minimal: '<circle cx="260" cy="75" r="44" fill="none" stroke="var(--world-line)" stroke-width="2"/><circle cx="260" cy="75" r="4" fill="var(--world-signal)"/>',
      land: '<circle cx="400" cy="36" r="24" fill="var(--world-sun)"/><path d="m0 140 95-78 75 65 98-92 85 79 74-51 93 58v29H0Z" fill="var(--world-land)"/><path d="m0 145 155-46 98 42 104-39 78 35 85-28v41H0Z" fill="var(--world-land2)"/>',
      arcade: '<path d="M121 92q4-53 52-53h174q48 0 52 53l-13 39q-7 18-25 8l-55-35H214l-55 35q-18 10-25-8Z" fill="var(--world-device)" stroke="var(--world-line)" stroke-width="4"/><path d="M180 75v32m-16-16h32" stroke="var(--world-signal)" stroke-width="7" stroke-linecap="round"/><circle cx="330" cy="75" r="7" fill="var(--world-signal)"/><circle cx="350" cy="94" r="7" fill="var(--world-planet)"/>',
      iconic: '<path d="M260 20 312 50v51l-52 30-52-30V50Z" fill="var(--world-signal)"/><circle cx="260" cy="75" r="21" fill="var(--world-paper)"/><path d="M260 55v40m-20-20h40" stroke="var(--world-signal)" stroke-width="5"/>',
      transit2: '<path d="M80 123h360M130 123V61l60-34 60 34v62m35 0V48l55-24 55 24v75" fill="none" stroke="var(--world-line)" stroke-width="8"/><circle cx="190" cy="119" r="12" fill="var(--world-signal)"/><circle cx="335" cy="119" r="12" fill="var(--world-signal)"/>'
    };
    const scene = scenes[family] || scenes.abstract;
    return `${opening}<g>${scene}</g><circle cx="468" cy="119" r="22" fill="var(--world-badge)"/><text x="468" y="127" text-anchor="middle" font-size="23" font-family="sans-serif" fill="var(--world-badge-ink)">${escape(glyph || '✳')}</text></svg>`;
  }

  function makeWorld(mood) {
    const old = document.querySelector('#themeWorld');
    old?.remove();
    if (!document.querySelector('#workspace')) return;
    const choice = document.querySelector(`.mood-choice[data-mood="${CSS.escape(mood)}"]`);
    const title = choice?.querySelector('strong')?.textContent.trim() || mood.replace(/([a-z])([A-Z])/g, '$1 $2');
    const description = choice?.querySelector('small')?.textContent.trim() || 'A workspace in your own style';
    const family = families[mood] || 'abstract';
    const world = document.createElement('section');
    world.id = 'themeWorld';
    world.className = `theme-world world-${family} world-mood-${mood}`;
    world.setAttribute('aria-label', `${title} theme home panel`);
    world.innerHTML = `<div class="world-copy"><span class="world-kicker"><i></i> YOUR SPACE · ${escape(title.toUpperCase())}</span><h2>${escape(title)} <span>world</span></h2><p>${escape(description)} · Your notes and actions stay right here.</p><div class="world-actions"><button type="button" data-world-view="Today"><b>◷</b> Focus</button><button type="button" data-world-capture><b>＋</b> Capture</button><button type="button" data-world-view="Decisions"><b>✓</b> Ledger</button></div></div><div class="world-art" aria-hidden="true">${scenery(family, glyphs[mood] || '✳')}</div><span class="world-index">01 <i>—</i> PERSONAL WORKSPACE</span></section>`;
    document.querySelector('#workspace').prepend(world);
  }

  function makeLauncher() {
    document.querySelector('.nokia-launcher')?.remove();
    if (document.body.dataset.mood !== 'nokia') return;
    const bar = document.createElement('section');
    bar.className = 'nokia-launcher';
    bar.setAttribute('aria-label', 'Nokia X app launcher');
    bar.innerHTML = `<div class="nokia-status"><span>09:41 · Wednesday</span><span>●●● ▰</span></div><div class="nokia-welcome"><div class="nokia-eyebrow">YOUR PERSONAL VAULT</div><h2>Make today<br>count<span>.</span></h2><p>Everything important, one tap away.</p></div><div class="nokia-tiles">${appLinks.map(([view, icon], index) => `<button type="button" class="nokia-tile tile-${index % 6}" data-launch-view="${view}"><span class="nokia-tile-icon">${icon}</span><span>${view}</span></button>`).join('')}<button type="button" class="nokia-tile tile-capture" data-launch-capture><span class="nokia-tile-icon">＋</span><span>Capture</span></button></div>`;
    document.querySelector('#workspace')?.prepend(bar);
  }

  function ensureWindowsChrome(mood) {
    document.querySelector('.desktop-taskbar')?.remove();
    document.querySelector('.desktop-start-menu')?.remove();
    if (!['win11', 'win10', 'aero', 'xp'].includes(mood)) return;
    const bar = document.createElement('div');
    bar.className = `desktop-taskbar taskbar-${mood}`;
         bar.innerHTML = `<button type="button" class="desktop-start" aria-expanded="false" aria-controls="desktopStartMenu" aria-label="Open Start menu">${mood === 'xp' ? 'start' : '⊞'}</button><div class="taskbar-pins"><button data-desktop-view="Today">▣</button><button data-desktop-view="Decisions">✓</button><button data-desktop-view="Inbox">▤</button><button data-desktop-view="Search">⌕</button></div><span class="taskbar-clock">09:41　 Wed</span>`;
    const menu = document.createElement('div');
         menu.id = 'desktopStartMenu';
     menu.className = `desktop-start-menu start-${mood}`;
    menu.innerHTML = `<div class="start-user"><span class="start-avatar">A</span><span>Alex's workspace</span></div><div class="start-label">Pinned</div><div class="start-apps">${appLinks.map(([view, icon]) => `<button type="button" data-desktop-view="${view}"><span>${icon}</span>${view}</button>`).join('')}</div><button type="button" class="start-all" data-desktop-view="Settings">⚙　Personalize your workspace <span>›</span></button>`;
    document.body.append(menu, bar);
    bar.querySelector('.desktop-start').addEventListener('click', () => {
      const open = menu.classList.toggle('is-open');
      bar.querySelector('.desktop-start').setAttribute('aria-expanded', String(open));
    });
  }

  function applyTheme(mood) {
    if (!mood) mood = 'garden';
    document.body.dataset.mood = mood;
    const family = families[mood] || 'abstract';
    document.body.dataset.worldFamily = family;
    makeWorld(mood);
    makeLauncher();
    ensureWindowsChrome(mood);
    document.body.classList.toggle('desktop-shell', ['win11', 'win10', 'aero', 'xp'].includes(mood));
    document.body.classList.toggle('nature-shell', ['garden', 'nature', 'forest', 'village', 'home', 'wellness'].includes(mood));
    document.body.classList.toggle('waterfall-shell', mood === 'waterfall');
    document.querySelector('.theme-scenery')?.remove();
    if (['garden', 'nature', 'forest', 'village', 'home', 'wellness', 'waterfall'].includes(mood)) {
      const sceneryLayer = document.createElement('div');
      sceneryLayer.className = `theme-scenery scenery-${mood}`;
      sceneryLayer.setAttribute('aria-hidden', 'true');
      const scene = document.createElement('div');
      scene.innerHTML = '<svg class="landscape-art" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="worldSky" x2="0" y2="1"><stop stop-color="#d9f1df"/><stop offset="1" stop-color="#f6f5df"/></linearGradient><linearGradient id="worldFalls" x2="0" y2="1"><stop stop-color="#efffff"/><stop offset=".55" stop-color="#8bd5e4"/><stop offset="1" stop-color="#39a6bb"/></linearGradient></defs><rect width="1440" height="420" fill="url(#worldSky)"/><circle cx="1180" cy="78" r="41" fill="#fff4c5" opacity=".8"/><path d="M0 260 180 105l175 160 195-198 250 218 180-179 245 190 215-160v284H0Z" fill="#91b99a"/><path d="m0 292 224-156 151 173 202-168 225 160 196-130 233 139 209-133v243H0Z" fill="#5f9271"/><path d="M596 123h151l-20 33 23 34-18 24 11 92H582l24-79-14-33 18-32Z" fill="#e8f6f4"/><path class="waterfall-flow" d="M616 165h104l-11 29 14 24-15 88H603l18-76-13-32Z" fill="url(#worldFalls)"/><ellipse cx="661" cy="330" rx="220" ry="49" fill="#3c9995"/><g fill="#234f3d"><path d="M71 300 112 162l42 138h-25v57H96v-57Zm125 4 35-113 36 113h-21v51h-30v-51Zm1018-16 45-144 45 144h-28v72h-34v-72Z"/></g></svg>';
      sceneryLayer.append(scene.firstElementChild);
      document.body.prepend(sceneryLayer);
    }
  }
     document.addEventListener('click', event => {
     const startMenu = document.querySelector('.desktop-start-menu');
     const startButton = document.querySelector('.desktop-start');
     if (startMenu?.classList.contains('is-open') && !event.target.closest('.desktop-start-menu, .desktop-start')) {
       startMenu.classList.remove('is-open');
       startButton?.setAttribute('aria-expanded', 'false');
     }
     const viewButton = event.target.closest('[data-desktop-view], [data-launch-view], [data-world-view]');
    if (viewButton) {
      const view = viewButton.dataset.desktopView || viewButton.dataset.launchView || viewButton.dataset.worldView;
      document.querySelector(`.sidebar-link[data-view="${view}"]`)?.click();
      document.querySelector('.desktop-start-menu')?.classList.remove('is-open');
      document.querySelector('.desktop-start')?.setAttribute('aria-expanded', 'false');
    }
    if (event.target.closest('[data-launch-capture], [data-world-capture]')) document.querySelector('#captureBtn, #headerCapture')?.click();
  });
     document.addEventListener('keydown', event => {
     if (event.key !== 'Escape') return;
     const menu = document.querySelector('.desktop-start-menu.is-open');
     if (!menu) return;
     menu.classList.remove('is-open');
     document.querySelector('.desktop-start')?.setAttribute('aria-expanded', 'false');
   });
   window.addEventListener('taskmeet-theme-change', event => applyTheme(event.detail?.mood || 'garden'));
  applyTheme(document.body.dataset.mood || 'garden');
})();
