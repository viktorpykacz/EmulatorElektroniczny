import { create } from 'zustand';
import { EXAMPLE_PROJECTS } from '../data/exampleProjects';
import {
  AppView,
  CircuitProject,
  ComponentDefinition,
  ComponentProperties,
  PlacedComponent,
  Wire,
} from '../types/electronics';
import { snapToGrid } from '../utils/geometry';

interface HistorySnapshot {
  components: PlacedComponent[];
  wires: Wire[];
}

export interface WireDraft {
  fromComponentId: string;
  fromPinId: string;
  mouseX: number;
  mouseY: number;
}

interface CircuitState {
  projectId: string;
  projectName: string;
  components: PlacedComponent[];
  wires: Wire[];
  selectedComponentId: string | null;
  selectedComponentIds: string[];
  selectedWireId: string | null;
  activeView: AppView;
  activeMcuId: string | null;
  activeWireColor: string;
  showPinVoltages: boolean;
  clipboard: PlacedComponent[];
  wireDraft: WireDraft | null;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];

  setActiveView: (view: AppView) => void;
  setActiveMcuId: (id: string | null) => void;
  setProjectName: (name: string) => void;
  setActiveWireColor: (color: string) => void;
  toggleShowPinVoltages: () => void;
  selectComponent: (id: string | null, additive?: boolean) => void;
  selectComponents: (ids: string[]) => void;
  selectWire: (id: string | null) => void;

  startWireDraft: (compId: string, pinId: string, x: number, y: number) => void;
  updateWireDraft: (x: number, y: number) => void;
  cancelWireDraft: () => void;
  completeWireDraft: (toCompId: string, toPinId: string) => void;

  addPlacedComponent: (def: ComponentDefinition, x: number, y: number) => PlacedComponent;
  moveComponent: (id: string, x: number, y: number) => void;
  moveSelectedBy: (dx: number, dy: number) => void;
  rotateComponent: (id: string) => void;
  updateComponentProps: (id: string, propsPatch: Partial<ComponentProperties>, recordHistory?: boolean) => void;
  updateComponentCode: (id: string, code: string) => void;
  updateComponentLabel: (id: string, label: string) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  duplicateSelected: () => void;
  deleteSelected: () => void;
  deleteWire: (id: string) => void;

  undo: () => void;
  redo: () => void;
  newProject: () => void;
  loadProject: (project: CircuitProject) => void;
  serializeProject: () => string;
}

function cloneState(components: PlacedComponent[], wires: Wire[]): HistorySnapshot {
  return {
    components: components.map((c) => ({ ...c, props: { ...c.props } })),
    wires: wires.map((w) => ({ ...w })),
  };
}

const initialProject = EXAMPLE_PROJECTS[0];

export const useCircuitStore = create<CircuitState>((set, get) => ({
  projectId: initialProject.id,
  projectName: initialProject.name,
  components: initialProject.components.map((c) => ({ ...c, props: { ...c.props } })),
  wires: initialProject.wires.map((w) => ({ ...w })),
  selectedComponentId: initialProject.components[0]?.id ?? null,
  selectedComponentIds: initialProject.components[0] ? [initialProject.components[0].id] : [],
  selectedWireId: null,
  activeView: 'designer',
  activeMcuId: initialProject.components[0]?.id ?? null,
  activeWireColor: '#ef4444',
  showPinVoltages: false,
  clipboard: [],
  wireDraft: null,
  undoStack: [],
  redoStack: [],

  setActiveView: (view) => set({ activeView: view }),
  setActiveMcuId: (id) => set({ activeMcuId: id }),
  setProjectName: (name) => set({ projectName: name }),
  setActiveWireColor: (color) => set({ activeWireColor: color }),
  toggleShowPinVoltages: () => set((s) => ({ showPinVoltages: !s.showPinVoltages })),

  selectComponent: (id, additive = false) => {
    if (!id) {
      set({ selectedComponentId: null, selectedComponentIds: [], selectedWireId: null });
      return;
    }
    if (additive) {
      const cur = get().selectedComponentIds;
      const exists = cur.includes(id);
      const next = exists ? cur.filter((x) => x !== id) : [...cur, id];
      set({
        selectedComponentIds: next,
        selectedComponentId: next[next.length - 1] ?? null,
        selectedWireId: null,
      });
    } else {
      set({ selectedComponentId: id, selectedComponentIds: [id], selectedWireId: null });
    }
  },
  selectComponents: (ids) =>
    set({
      selectedComponentIds: ids,
      selectedComponentId: ids[ids.length - 1] ?? null,
      selectedWireId: null,
    }),
  selectWire: (id) => set({ selectedWireId: id, selectedComponentId: null, selectedComponentIds: [] }),

  startWireDraft: (compId, pinId, x, y) =>
    set({ wireDraft: { fromComponentId: compId, fromPinId: pinId, mouseX: x, mouseY: y } }),

  updateWireDraft: (x, y) => {
    const draft = get().wireDraft;
    if (!draft) return;
    set({ wireDraft: { ...draft, mouseX: x, mouseY: y } });
  },

  cancelWireDraft: () => set({ wireDraft: null }),

  completeWireDraft: (toCompId, toPinId) => {
    const { wireDraft, wires, components, activeWireColor, undoStack } = get();
    if (!wireDraft) return;
    if (wireDraft.fromComponentId === toCompId && wireDraft.fromPinId === toPinId) {
      set({ wireDraft: null });
      return;
    }
    const duplicate = wires.some(
      (w) =>
        (w.fromComponentId === wireDraft.fromComponentId &&
          w.fromPinId === wireDraft.fromPinId &&
          w.toComponentId === toCompId &&
          w.toPinId === toPinId) ||
        (w.toComponentId === wireDraft.fromComponentId &&
          w.toPinId === wireDraft.fromPinId &&
          w.fromComponentId === toCompId &&
          w.fromPinId === toPinId)
    );
    if (duplicate) {
      set({ wireDraft: null });
      return;
    }
    const newWire: Wire = {
      id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fromComponentId: wireDraft.fromComponentId,
      fromPinId: wireDraft.fromPinId,
      toComponentId: toCompId,
      toPinId: toPinId,
      color: activeWireColor,
    };
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      wires: [...wires, newWire],
      wireDraft: null,
      selectedWireId: newWire.id,
      selectedComponentId: null,
    });
  },

  addPlacedComponent: (def, x, y) => {
    const { components, wires, undoStack } = get();
    const prefix = def.shortName || 'U';
    const count = components.filter((c) => c.definitionId === def.id).length + 1;
    const placed: PlacedComponent = {
      id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      definitionId: def.id,
      label: def.modelType.startsWith('mcu_') ? `${def.name} #${count}` : `${prefix}${count}`,
      x: snapToGrid(x),
      y: snapToGrid(y),
      rotation: 0,
      props: { ...def.defaultProps },
      code: def.defaultCode,
    };
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      components: [...components, placed],
      selectedComponentId: placed.id,
      selectedWireId: null,
      activeMcuId: def.modelType.startsWith('mcu_') ? placed.id : get().activeMcuId,
    });
    return placed;
  },

  moveComponent: (id, x, y) => {
    set({
      components: get().components.map((c) =>
        c.id === id ? { ...c, x: snapToGrid(x), y: snapToGrid(y) } : c
      ),
    });
  },

  moveSelectedBy: (dx, dy) => {
    const ids = new Set(get().selectedComponentIds);
    if (ids.size === 0) return;
    set({
      components: get().components.map((c) =>
        ids.has(c.id) ? { ...c, x: snapToGrid(c.x + dx), y: snapToGrid(c.y + dy) } : c
      ),
    });
  },

  copySelected: () => {
    const { components, selectedComponentIds } = get();
    const ids = new Set(selectedComponentIds);
    const copied = components
      .filter((c) => ids.has(c.id))
      .map((c) => ({ ...c, props: { ...c.props } }));
    if (copied.length > 0) set({ clipboard: copied });
  },

  pasteClipboard: () => {
    const { clipboard, components, wires, undoStack } = get();
    if (clipboard.length === 0) return;
    const pasted: PlacedComponent[] = clipboard.map((c, idx) => ({
      ...c,
      id: `c_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      label: `${c.label}_kopia`,
      x: snapToGrid(c.x + 40),
      y: snapToGrid(c.y + 40),
      props: { ...c.props },
    }));
    const newIds = pasted.map((p) => p.id);
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      components: [...components, ...pasted],
      selectedComponentIds: newIds,
      selectedComponentId: newIds[newIds.length - 1] ?? null,
      selectedWireId: null,
    });
  },

  duplicateSelected: () => {
    get().copySelected();
    get().pasteClipboard();
  },

  rotateComponent: (id) => {
    const { components, wires, undoStack } = get();
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      components: components.map((c) =>
        c.id === id ? { ...c, rotation: (c.rotation + 90) % 360 } : c
      ),
    });
  },

  updateComponentProps: (id, propsPatch, recordHistory = false) => {
    const { components, wires, undoStack } = get();
    set({
      ...(recordHistory
        ? { undoStack: [...undoStack.slice(-29), cloneState(components, wires)], redoStack: [] }
        : {}),
      components: components.map((c) =>
        c.id === id ? { ...c, props: { ...c.props, ...propsPatch } } : c
      ),
    });
  },

  updateComponentCode: (id, code) => {
    set({
      components: get().components.map((c) => (c.id === id ? { ...c, code } : c)),
    });
  },

  updateComponentLabel: (id, label) => {
    set({
      components: get().components.map((c) => (c.id === id ? { ...c, label } : c)),
    });
  },

  deleteSelected: () => {
    const { selectedComponentId, selectedComponentIds, selectedWireId, components, wires, undoStack } = get();
    const compIds = new Set(
      selectedComponentIds.length > 0
        ? selectedComponentIds
        : selectedComponentId
        ? [selectedComponentId]
        : []
    );
    if (compIds.size === 0 && !selectedWireId) return;
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      components: compIds.size > 0 ? components.filter((c) => !compIds.has(c.id)) : components,
      wires:
        compIds.size > 0
          ? wires.filter((w) => !compIds.has(w.fromComponentId) && !compIds.has(w.toComponentId))
          : wires.filter((w) => w.id !== selectedWireId),
      selectedComponentId: null,
      selectedComponentIds: [],
      selectedWireId: null,
    });
  },

  deleteWire: (id) => {
    const { components, wires, undoStack } = get();
    set({
      undoStack: [...undoStack.slice(-29), cloneState(components, wires)],
      redoStack: [],
      wires: wires.filter((w) => w.id !== id),
      selectedWireId: get().selectedWireId === id ? null : get().selectedWireId,
    });
  },

  undo: () => {
    const { undoStack, redoStack, components, wires } = get();
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, cloneState(components, wires)],
      components: prev.components,
      wires: prev.wires,
      selectedComponentId: null,
      selectedWireId: null,
    });
  },

  redo: () => {
    const { undoStack, redoStack, components, wires } = get();
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, cloneState(components, wires)],
      components: next.components,
      wires: next.wires,
      selectedComponentId: null,
      selectedWireId: null,
    });
  },

  newProject: () =>
    set({
      projectId: `proj_${Date.now()}`,
      projectName: 'Nowy projekt obwodu',
      components: [],
      wires: [],
      selectedComponentId: null,
      selectedWireId: null,
      activeMcuId: null,
      wireDraft: null,
      undoStack: [],
      redoStack: [],
    }),

  loadProject: (project) => {
    const firstMcu = project.components.find(
      (c) => c.definitionId === 'arduino_uno' || c.definitionId === 'esp32_devkit'
    );
    set({
      projectId: project.id || `proj_${Date.now()}`,
      projectName: project.name || 'Wczytany projekt',
      components: project.components.map((c) => ({ ...c, props: { ...c.props } })),
      wires: project.wires.map((w) => ({ ...w })),
      selectedComponentId: null,
      selectedWireId: null,
      activeMcuId: firstMcu?.id ?? null,
      wireDraft: null,
      undoStack: [],
      redoStack: [],
    });
  },

  serializeProject: () => {
    const { projectId, projectName, components, wires } = get();
    const data: CircuitProject = {
      id: projectId,
      name: projectName,
      version: 1,
      components,
      wires,
    };
    return JSON.stringify(data, null, 2);
  },
}));
