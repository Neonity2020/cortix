import {
  app,
  BrowserWindow,
  Menu,
  nativeTheme,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  startCortixDesktopServer,
  type CortixDesktopServer,
} from './server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let desktopServer: CortixDesktopServer | null = null;

function resolveWebDistDir(): string {
  const candidates = [
    path.join(process.resourcesPath, 'web-dist'),
    path.resolve(__dirname, '../../web/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error(
    `Cortix web build not found. Checked: ${candidates.join(', ')}. Run "pnpm --filter @cortix/web build" first.`,
  );
}

function sendSyntheticShortcut(
  win: BrowserWindow | null,
  keyCode: string,
  modifiers: Array<'meta' | 'shift'>,
): void {
  if (!win || win.isDestroyed()) return;
  win.webContents.sendInputEvent({
    type: 'keyDown',
    keyCode,
    modifiers,
  });
  win.webContents.sendInputEvent({
    type: 'keyUp',
    keyCode,
    modifiers,
  });
}

function buildAppMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendSyntheticShortcut(mainWindow, ',', ['meta']),
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Today’s Daily Note',
          accelerator: 'CmdOrCtrl+Shift+D',
          click: () => sendSyntheticShortcut(mainWindow, 'D', ['meta', 'shift']),
        },
        {
          label: 'Pi AI Assistant',
          accelerator: 'CmdOrCtrl+J',
          click: () => sendSyntheticShortcut(mainWindow, 'J', ['meta']),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [
              { type: 'separator' as const },
              { role: 'front' as const },
            ]
          : [{ role: 'close' as const }]),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow(): Promise<BrowserWindow> {
  if (!desktopServer) {
    const webDistDir = resolveWebDistDir();
    desktopServer = await startCortixDesktopServer(webDistDir);
  }

  const isSmokeTest = process.env.CORTIX_DESKTOP_SMOKE_TEST === '1';

  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: 'Cortix',
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1C1B18' : '#FFFFFF',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  const appOrigin = desktopServer.url;

  // Allow opening local attachments (e.g. PDFs) in a viewer window;
  // open external links in default system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${appOrigin}/attachments/`) || url.startsWith(`blob:${appOrigin}/`)) {
      return { action: 'allow' };
    }
    if (/^https?:\/\//i.test(url) && !url.startsWith(appOrigin)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(appOrigin) && /^https?:\/\//i.test(targetUrl)) {
      event.preventDefault();
      void shell.openExternal(targetUrl);
    }
  });

  win.once('ready-to-show', () => {
    if (!isSmokeTest) {
      win.show();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  await win.loadURL(appOrigin);
  mainWindow = win;

  if (isSmokeTest) {
    const readyInfo = await win.webContents.executeJavaScript(`
      new Promise((resolve) => {
        const deadline = Date.now() + 12000;
        const poll = () => {
          const hasAside = Boolean(document.querySelector('aside'));
          const hasRows = document.querySelectorAll('table tbody tr').length;
          if (hasAside && hasRows > 0) {
            resolve({
              ok: true,
              title: document.title,
              rows: hasRows,
              url: window.location.href,
            });
            return;
          }
          if (Date.now() > deadline) {
            resolve({
              ok: false,
              title: document.title,
              rows: hasRows,
              url: window.location.href,
            });
            return;
          }
          setTimeout(poll, 100);
        };
        poll();
      });
    `);
    console.log(
      'CORTIX_ELECTRON_SMOKE:',
      JSON.stringify({
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        serverUrl: appOrigin,
        ...readyInfo,
      }),
    );
    app.quit();
  }

  return win;
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setName('Cortix');
    buildAppMenu();
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (desktopServer) {
      const srv = desktopServer;
      desktopServer = null;
      void srv.close();
    }
  });
}
