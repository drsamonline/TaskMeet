/*
 * TaskMeet — desktop shell.
 *
 * The app itself is unchanged: this is a window around docs/play, with the same
 * origin-less, offline-first behaviour. No node integration, no remote content, and
 * a context isolation boundary that exposes exactly one thing: where the app is.
 */
'use strict';

const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('node:path');

// In development the app is two directories up; in a packaged build electron-builder
// copies docs/play into resources/app.
const APP_ROOT = app.isPackaged
  ? path.join(process.resourcesPath, 'app')
  : path.join(__dirname, '..', 'docs', 'play');

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#f4f6f2',
    title: 'TaskMeet',
    show: false,
    webPreferences: {
      // The renderer is a plain web page: it gets no Node, no preload bridge, and no
      // ability to reach the file system beyond its own bundle.
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  });

  window.once('ready-to-show', () => window.show());
  window.loadFile(path.join(APP_ROOT, 'index.html'));

  // Anything that is not the app itself opens in the real browser, never in a window
  // that has no address bar.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  return window;
}

app.whenReady().then(() => {
  // No default menu: it advertises features this app does not have.
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
