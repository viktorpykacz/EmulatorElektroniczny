import { create } from 'zustand';
import { DEFAULT_COMPONENTS } from '../data/defaultComponents';
import { ComponentDefinition } from '../types/electronics';

const LOCAL_STORAGE_KEY = 'emulator_elektroniczny_custom_components_v1';

interface LibraryState {
  builtInComponents: ComponentDefinition[];
  customComponents: ComponentDefinition[];
  loaded: boolean;
  getAllComponents: () => ComponentDefinition[];
  getDefinitionById: (id: string) => ComponentDefinition | undefined;
  getDefinitionsMap: () => Record<string, ComponentDefinition>;
  loadCustomLibrary: () => Promise<void>;
  addComponent: (def: Omit<ComponentDefinition, 'id' | 'builtIn'>) => ComponentDefinition;
  updateComponent: (id: string, patch: Partial<Omit<ComponentDefinition, 'id' | 'builtIn'>>) => void;
  deleteComponent: (id: string) => void;
  duplicateComponent: (id: string) => ComponentDefinition | null;
  importCustomComponents: (jsonStr: string) => { added: number; error?: string };
  exportCustomComponentsJson: () => string;
}

async function persistCustom(custom: ComponentDefinition[]): Promise<void> {
  const json = JSON.stringify(custom, null, 2);
  try {
    if (typeof window !== 'undefined' && window.electronAPI) {
      await window.electronAPI.saveCustomLibrary(json);
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, json);
    }
  } catch {
    // Ignore storage errors in non-browser test environments
  }
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  builtInComponents: DEFAULT_COMPONENTS,
  customComponents: [],
  loaded: false,

  getAllComponents: () => [...get().builtInComponents, ...get().customComponents],

  getDefinitionById: (id) => {
    const { builtInComponents, customComponents } = get();
    return (
      builtInComponents.find((c) => c.id === id) ??
      customComponents.find((c) => c.id === id)
    );
  },

  getDefinitionsMap: () => {
    const map: Record<string, ComponentDefinition> = {};
    for (const c of get().builtInComponents) map[c.id] = c;
    for (const c of get().customComponents) map[c.id] = c;
    return map;
  },

  loadCustomLibrary: async () => {
    try {
      let raw = '[]';
      if (typeof window !== 'undefined' && window.electronAPI) {
        const res = await window.electronAPI.loadCustomLibrary();
        if (res.ok && res.content) raw = res.content;
      } else if (typeof localStorage !== 'undefined') {
        raw = localStorage.getItem(LOCAL_STORAGE_KEY) ?? '[]';
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const sanitized: ComponentDefinition[] = parsed
          .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
          .map((item) => ({ ...item, builtIn: false }));
        set({ customComponents: sanitized, loaded: true });
        return;
      }
    } catch {
      // Fallback to empty custom list
    }
    set({ loaded: true });
  },

  addComponent: (def) => {
    const newComp: ComponentDefinition = {
      ...def,
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      builtIn: false,
    };
    const next = [...get().customComponents, newComp];
    set({ customComponents: next });
    void persistCustom(next);
    return newComp;
  },

  updateComponent: (id, patch) => {
    const next = get().customComponents.map((c) =>
      c.id === id ? { ...c, ...patch, id: c.id, builtIn: false } : c
    );
    set({ customComponents: next });
    void persistCustom(next);
  },

  deleteComponent: (id) => {
    const next = get().customComponents.filter((c) => c.id !== id);
    set({ customComponents: next });
    void persistCustom(next);
  },

  duplicateComponent: (id) => {
    const orig = get().getDefinitionById(id);
    if (!orig) return null;
    const copy: ComponentDefinition = {
      ...orig,
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${orig.name} (kopia)`,
      category: orig.builtIn ? 'custom' : orig.category,
      builtIn: false,
      pins: orig.pins.map((p) => ({ ...p })),
      defaultProps: { ...orig.defaultProps },
    };
    const next = [...get().customComponents, copy];
    set({ customComponents: next });
    void persistCustom(next);
    return copy;
  },

  importCustomComponents: (jsonStr) => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!Array.isArray(parsed)) {
        return { added: 0, error: 'Plik JSON musi zawierać tablicę definicji komponentów.' };
      }
      const existingIds = new Set(get().getAllComponents().map((c) => c.id));
      const valid: ComponentDefinition[] = [];
      for (const item of parsed) {
        if (!item || typeof item.name !== 'string' || !Array.isArray(item.pins)) continue;
        let id = typeof item.id === 'string' && !existingIds.has(item.id)
          ? item.id
          : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        existingIds.add(id);
        valid.push({
          ...item,
          id,
          builtIn: false,
          category: item.category || 'custom',
          width: Number(item.width) || 80,
          height: Number(item.height) || 60,
          color: item.color || '#3b82f6',
          modelType: item.modelType || 'passive_custom',
          defaultProps: item.defaultProps || {},
        });
      }
      if (valid.length === 0) {
        return { added: 0, error: 'Nie znaleziono poprawnych komponentów w pliku.' };
      }
      const next = [...get().customComponents, ...valid];
      set({ customComponents: next });
      void persistCustom(next);
      return { added: valid.length };
    } catch {
      return { added: 0, error: 'Błąd parsowania pliku JSON.' };
    }
  },

  exportCustomComponentsJson: () => {
    return JSON.stringify(get().customComponents, null, 2);
  },
}));
