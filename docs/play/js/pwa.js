/*
 * TaskMeet — install and update plumbing.
 * Kept out of app.js so the app logic stays readable: this file only registers
 * the service worker, surfaces "install app" when the browser offers it, and
 * tells you when a newer build is waiting.
 */
(() => {
  'use strict';

  const state = { deferredPrompt: null, registration: null, offlineReady: false };

  function toast(message, actionLabel, onAction) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.replaceChildren(document.createTextNode(message));
    if (actionLabel && typeof onAction === 'function') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ml-3 shrink-0 font-semibold underline underline-offset-2';
      button.textContent = actionLabel;
      button.onclick = () => { el.classList.add('hidden'); onAction(); };
      el.append(button);
    }
    el.classList.remove('hidden');
    window.clearTimeout(toast._timer);
    toast._timer = window.setTimeout(() => el.classList.add('hidden'), 6000);
  }

  function register() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return; // service workers need http(s)
    window.addEventListener('load', async () => {
      try {
        const registration = await navigator.serviceWorker.register('sw.js', { scope: './' });
        state.registration = registration;
        if (registration.waiting) offerUpdate(registration);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(registration);
          });
        });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!state.offlineReady) {
            state.offlineReady = true;
            document.dispatchEvent(new CustomEvent('taskmeet-offline-ready'));
          }
        });
      } catch (error) {
        // Registration failing is not fatal: the app is still a normal web page.
        console.warn('TaskMeet: offline cache unavailable —', error && error.message);
      }
    });
  }

  function offerUpdate(registration) {
    toast('A newer TaskMeet is ready.', 'Reload', () => {
      registration.waiting?.postMessage({ type: 'skip-waiting' });
      window.location.reload();
    });
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    state.deferredPrompt = event;
    document.dispatchEvent(new CustomEvent('taskmeet-installable'));
  });

  window.addEventListener('appinstalled', () => {
    state.deferredPrompt = null;
    toast('TaskMeet is installed. It opens offline from now on.');
  });

  async function install() {
    if (!state.deferredPrompt) return false;
    state.deferredPrompt.prompt();
    try {
      await state.deferredPrompt.userChoice;
    } finally {
      state.deferredPrompt = null;
    }
    return true;
  }

  window.TaskMeetPWA = {
    install,
    canInstall: () => Boolean(state.deferredPrompt),
    isStandalone: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    toast
  };

  register();
})();
