import { create } from 'zustand';
import { audioEngine } from '../engine/audioEngine';
import { SimulationEngine } from '../engine/simulationLoop';
import {
  OscilloscopeProbe,
  OscilloscopeSample,
  SerialLogEntry,
  SimulationSnapshot,
} from '../types/electronics';
import { useCircuitStore } from './circuitStore';
import { useLibraryStore } from './libraryStore';

const EMPTY_SNAPSHOT: SimulationSnapshot = {
  running: false,
  paused: false,
  timeMs: 0,
  speed: 1,
  pinVoltages: {},
  wireCurrents: {},
  componentStates: {},
  diagnostics: [],
};

const PROBE_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#ec4899'];

interface SimulationState {
  running: boolean;
  paused: boolean;
  speed: number;
  muted: boolean;
  snapshot: SimulationSnapshot;
  serialLogs: SerialLogEntry[];
  probes: OscilloscopeProbe[];
  oscHistory: OscilloscopeSample[];
  start: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  setSpeed: (speed: number) => void;
  toggleMute: () => void;
  clearSerialLogs: () => void;
  sendSerialInput: (componentId: string, text: string) => void;
  addProbe: (componentId: string, pinId: string, label: string) => void;
  removeProbe: (probeId: string) => void;
  clearOscHistory: () => void;
}

let engine: SimulationEngine | null = null;
let rafId: number | null = null;
let lastFrameTs = 0;

export const useSimulationStore = create<SimulationState>((set, get) => {
  const recordSample = (snap: SimulationSnapshot) => {
    const probes = get().probes;
    if (probes.length === 0) return;
    const values: Record<string, number> = {};
    for (const p of probes) {
      values[p.id] = snap.pinVoltages[`${p.componentId}:${p.pinId}`] ?? 0;
    }
    set((s) => ({
      oscHistory: [...s.oscHistory.slice(-299), { timeMs: snap.timeMs, values }],
    }));
  };

  const loop = (ts: number) => {
    const state = get();
    if (!state.running || state.paused || !engine) return;

    const dt = lastFrameTs ? ts - lastFrameTs : 16;
    lastFrameTs = ts;

    const { components, wires } = useCircuitStore.getState();
    const defsMap = useLibraryStore.getState().getDefinitionsMap();
    const snap = engine.tick(dt, state.speed, components, wires, defsMap);
    set({ snapshot: snap });
    recordSample(snap);

    rafId = requestAnimationFrame(loop);
  };

  return {
    running: false,
    paused: false,
    speed: 1,
    muted: false,
    snapshot: EMPTY_SNAPSHOT,
    serialLogs: [],
    probes: [],
    oscHistory: [],

    start: () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      const { components, wires } = useCircuitStore.getState();
      const defsMap = useLibraryStore.getState().getDefinitionsMap();

      set({ serialLogs: [], oscHistory: [], running: true, paused: false });

      engine = new SimulationEngine((entry) => {
        set((s) => ({
          serialLogs: [...s.serialLogs.slice(-249), entry],
        }));
      });
      engine.init(components, defsMap);

      const initialSnap = engine.tick(16, get().speed, components, wires, defsMap);
      set({ snapshot: initialSnap });
      recordSample(initialSnap);

      lastFrameTs = performance.now();
      rafId = requestAnimationFrame(loop);
    },

    pause: () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      audioEngine.stopTone();
      set((s) => ({
        paused: true,
        snapshot: { ...s.snapshot, paused: true },
      }));
    },

    resume: () => {
      if (!get().running) return;
      set((s) => ({
        paused: false,
        snapshot: { ...s.snapshot, paused: false },
      }));
      lastFrameTs = performance.now();
      rafId = requestAnimationFrame(loop);
    },

    stop: () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (engine) {
        engine.reset();
        engine = null;
      }
      audioEngine.stopTone();
      set({
        running: false,
        paused: false,
        snapshot: { ...EMPTY_SNAPSHOT, speed: get().speed },
      });
    },

    setSpeed: (speed) => set({ speed }),

    toggleMute: () => {
      const next = !get().muted;
      audioEngine.setMuted(next);
      set({ muted: next });
    },

    clearSerialLogs: () => set({ serialLogs: [] }),

    sendSerialInput: (componentId, text) => {
      if (engine) {
        engine.sendSerialInput(componentId, text);
      }
    },

    addProbe: (componentId, pinId, label) => {
      const existing = get().probes;
      if (existing.some((p) => p.componentId === componentId && p.pinId === pinId)) return;
      if (existing.length >= 4) return;
      const color = PROBE_COLORS[existing.length % PROBE_COLORS.length];
      set({
        probes: [
          ...existing,
          { id: `pr_${componentId}_${pinId}`, componentId, pinId, label, color },
        ],
      });
    },

    removeProbe: (probeId) =>
      set((s) => ({
        probes: s.probes.filter((p) => p.id !== probeId),
      })),

    clearOscHistory: () => set({ oscHistory: [] }),
  };
});
