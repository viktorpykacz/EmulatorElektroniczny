import { contextBridge, ipcRenderer } from 'electron';

export interface ElectronAPI {
  saveProject: (content: string, defaultName?: string) => Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  openProject: () => Promise<{ canceled: boolean; filePath?: string; content?: string; error?: string }>;
  loadCustomLibrary: () => Promise<{ ok: boolean; content: string; error?: string }>;
  saveCustomLibrary: (content: string) => Promise<{ ok: boolean; error?: string }>;
  exportLibrary: (content: string) => Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  importLibrary: () => Promise<{ canceled: boolean; content?: string; error?: string }>;
}

const api: ElectronAPI = {
  saveProject: (content, defaultName) => ipcRenderer.invoke('project:save', { content, defaultName }),
  openProject: () => ipcRenderer.invoke('project:open'),
  loadCustomLibrary: () => ipcRenderer.invoke('library:load'),
  saveCustomLibrary: (content) => ipcRenderer.invoke('library:save', content),
  exportLibrary: (content) => ipcRenderer.invoke('library:export', content),
  importLibrary: () => ipcRenderer.invoke('library:import'),
};

contextBridge.exposeInMainWorld('electronAPI', api);
