import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

let mainWindow: BrowserWindow | null = null;

function getCustomComponentsPath(): string {
  return path.join(app.getPath('userData'), 'custom-components.json');
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0d1117',
    title: 'Emulator Elektroniczny',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC: Save circuit project to file
ipcMain.handle('project:save', async (_event, payload: { content: string; defaultName?: string }) => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Zapisz projekt obwodu',
    defaultPath: payload.defaultName || 'moj-obwod.elec.json',
    filters: [
      { name: 'Projekt Emulatora Elektronicznego', extensions: ['elec.json', 'json'] },
      { name: 'Wszystkie pliki', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }
  try {
    fs.writeFileSync(result.filePath, payload.content, 'utf-8');
  } catch (err) {
    return { canceled: false, error: `Nie udało się zapisać projektu: ${errorMessage(err)}` };
  }
  return { canceled: false, filePath: result.filePath };
});

// IPC: Open circuit project from file
ipcMain.handle('project:open', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Otwórz projekt obwodu',
    properties: ['openFile'],
    filters: [
      { name: 'Projekt Emulatora Elektronicznego', extensions: ['json'] },
      { name: 'Wszystkie pliki', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  const filePath = result.filePaths[0];
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { canceled: false, filePath, content };
  } catch (err) {
    return { canceled: false, filePath, error: `Nie udało się odczytać pliku: ${errorMessage(err)}` };
  }
});

// IPC: Load custom components from userData
ipcMain.handle('library:load', async () => {
  const filePath = getCustomComponentsPath();
  if (!fs.existsSync(filePath)) {
    return { ok: true, content: '[]' };
  }
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return { ok: true, content };
  } catch (err) {
    return { ok: false, error: String(err), content: '[]' };
  }
});

// IPC: Save custom components to userData
ipcMain.handle('library:save', async (_event, content: string) => {
  const filePath = getCustomComponentsPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf-8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

// IPC: Export custom library JSON
ipcMain.handle('library:export', async (_event, content: string) => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Eksportuj bibliotekę komponentów',
    defaultPath: 'biblioteka-komponentow.json',
    filters: [{ name: 'Plik JSON', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }
  try {
    fs.writeFileSync(result.filePath, content, 'utf-8');
  } catch (err) {
    return { canceled: false, error: `Nie udało się wyeksportować biblioteki: ${errorMessage(err)}` };
  }
  return { canceled: false, filePath: result.filePath };
});

// IPC: Import custom library JSON
ipcMain.handle('library:import', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importuj bibliotekę komponentów',
    properties: ['openFile'],
    filters: [{ name: 'Plik JSON', extensions: ['json'] }],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  try {
    const content = fs.readFileSync(result.filePaths[0], 'utf-8');
    return { canceled: false, content };
  } catch (err) {
    return { canceled: false, error: `Nie udało się odczytać pliku: ${errorMessage(err)}` };
  }
});
