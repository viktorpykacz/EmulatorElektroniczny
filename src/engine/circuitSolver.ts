import {
  ComponentDefinition,
  ComponentSimState,
  PlacedComponent,
  SimulationDiagnostic,
  Wire,
} from '../types/electronics';
import { getBoardSpec } from './mcu/boards';
import { McuHardwareState } from './mcu/interpreter';

interface LinearResistor {
  n1: number;
  n2: number;
  r: number;
}

interface VoltageSource {
  nPos: number;
  nNeg: number;
  voltage: number;
}

interface IdealTransformer {
  nP1: number;
  nP2: number;
  nS1: number;
  nS2: number;
  ratio: number; // Vsec / Vpri
  compId: string;
}

export interface CircuitSolveResult {
  pinVoltages: Record<string, number>;
  wireCurrents: Record<string, number>;
  componentStates: Record<string, ComponentSimState>;
  diagnostics: SimulationDiagnostic[];
  nextCapacitorVoltages: Record<string, number>;
  nextInductorCurrents: Record<string, number>;
}

export interface TransientContext {
  dtSec: number;
  timeMs?: number;
  capacitorVoltages: Record<string, number>;
  inductorCurrents?: Record<string, number>;
}

class UnionFind {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = row;
      }
    }

    if (maxVal < 1e-12) {
      continue;
    }

    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      if (Math.abs(factor) < 1e-15) continue;
      for (let k = col; k <= n; k++) {
        M[row][k] -= factor * M[col][k];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = Math.abs(M[i][i]) > 1e-12 ? sum / M[i][i] : 0;
  }
  return x;
}

function pinKey(compId: string, pinId: string): string {
  return `${compId}:${pinId}`;
}

export function solveCircuit(
  components: PlacedComponent[],
  wires: Wire[],
  definitionsById: Record<string, ComponentDefinition>,
  mcuStates: Record<
    string,
    { hw: McuHardwareState; error: string | null; variables?: Record<string, string> }
  >,
  transient?: TransientContext
): CircuitSolveResult {
  const uf = new UnionFind();
  const allPinKeys: string[] = [];

  for (const comp of components) {
    const def = definitionsById[comp.definitionId];
    if (!def) continue;
    for (const pin of def.pins) {
      const k = pinKey(comp.id, pin.id);
      allPinKeys.push(k);
      uf.find(k);
    }
    // Tie internal GND pins of the same MCU together
    const spec = getBoardSpec(def.modelType);
    if (spec && spec.gndPinIds.length > 1) {
      const firstGnd = pinKey(comp.id, spec.gndPinIds[0]);
      for (let i = 1; i < spec.gndPinIds.length; i++) {
        uf.union(firstGnd, pinKey(comp.id, spec.gndPinIds[i]));
      }
    }
  }

  for (const w of wires) {
    uf.union(pinKey(w.fromComponentId, w.fromPinId), pinKey(w.toComponentId, w.toPinId));
  }

  // Determine ground reference roots
  const groundRoots = new Set<string>();
  for (const comp of components) {
    const def = definitionsById[comp.definitionId];
    if (!def) continue;
    if (def.modelType === 'ground' && def.pins[0]) {
      groundRoots.add(uf.find(pinKey(comp.id, def.pins[0].id)));
    }
    const spec = getBoardSpec(def.modelType);
    if (spec && spec.gndPinIds[0]) {
      groundRoots.add(uf.find(pinKey(comp.id, spec.gndPinIds[0])));
    }
  }

  // Fallback reference: negative pin of first voltage/AC source if no explicit ground exists
  if (groundRoots.size === 0) {
    for (const comp of components) {
      const def = definitionsById[comp.definitionId];
      if (!def) continue;
      if ((def.modelType === 'voltage_source' || def.modelType === 'ac_source') && def.pins.length >= 2) {
        const negPin = def.pins.find((p) => p.type === 'ground') ?? def.pins[1];
        groundRoots.add(uf.find(pinKey(comp.id, negPin.id)));
        break;
      }
    }
  }

  // Map each net root to node index (0 = GND, 1..N = unknown voltage nodes)
  const rootToNode = new Map<string, number>();
  let nextNode = 1;
  for (const k of allPinKeys) {
    const r = uf.find(k);
    if (groundRoots.has(r)) {
      rootToNode.set(r, 0);
    } else if (!rootToNode.has(r)) {
      rootToNode.set(r, nextNode++);
    }
  }
  const numNodes = nextNode - 1;

  const getNode = (compId: string, pinId: string): number => {
    return rootToNode.get(uf.find(pinKey(compId, pinId))) ?? 0;
  };

  // Track nonlinear states across iterations (LEDs, diodes, zener, bridges, regulators, transistors, relays, logic gates)
  const ledConducting = new Map<string, boolean>();
  const diodeConducting = new Map<string, boolean>();
  const zenerState = new Map<string, 'off' | 'forward' | 'breakdown'>();
  const bridgeDiodes = new Map<string, [boolean, boolean, boolean, boolean]>();
  const regulatorVout = new Map<string, number>();
  // Regulator output current (A): drawn from IN as well, so the input side (filter capacitor) sees the load
  const regulatorIout = new Map<string, number>();
  // Secondary-side branch current of each ideal transformer (A), from the MNA solution
  const transformerCurrents = new Map<string, number>();
  const transistorConducting = new Map<string, boolean>();
  const relayEnergized = new Map<string, boolean>();
  const logicOutputHigh = new Map<string, boolean>();

  for (const comp of components) {
    const def = definitionsById[comp.definitionId];
    if (!def) continue;
    if (def.modelType === 'led') {
      ledConducting.set(comp.id, false);
    } else if (def.modelType === 'diode') {
      diodeConducting.set(comp.id, false);
    } else if (def.modelType === 'zener_diode') {
      zenerState.set(comp.id, 'off');
    } else if (def.modelType === 'bridge_rectifier') {
      bridgeDiodes.set(comp.id, [false, false, false, false]);
    } else if (def.modelType === 'voltage_regulator') {
      regulatorVout.set(comp.id, 0);
    } else if (
      def.modelType === 'transistor_npn' ||
      def.modelType === 'transistor_pnp' ||
      def.modelType === 'transistor_nmos' ||
      def.modelType === 'transistor_pmos'
    ) {
      transistorConducting.set(comp.id, false);
    } else if (def.modelType === 'relay') {
      relayEnergized.set(comp.id, false);
    } else if (def.modelType.startsWith('logic_')) {
      logicOutputHigh.set(comp.id, false);
    }
  }

  const dtSec = transient?.dtSec ?? 0.016;
  const timeSec = (transient?.timeMs ?? 0) / 1000;
  const prevCapV = transient?.capacitorVoltages ?? {};
  const prevIndI = transient?.inductorCurrents ?? {};

  let nodeVoltages = new Array<number>(numNodes + 1).fill(0);
  const maxIterations = 14;

  for (let iter = 0; iter < maxIterations; iter++) {
    const resistors: LinearResistor[] = [];
    const vSources: VoltageSource[] = [];
    const transformers: IdealTransformer[] = [];

    for (const comp of components) {
      const def = definitionsById[comp.definitionId];
      if (!def) continue;
      const props = { ...def.defaultProps, ...comp.props };

      switch (def.modelType) {
        case 'voltage_source': {
          if (def.pins.length >= 2) {
            const pPos = def.pins.find((p) => p.type === 'power') ?? def.pins[0];
            const pNeg = def.pins.find((p) => p.type === 'ground') ?? def.pins[1];
            vSources.push({
              nPos: getNode(comp.id, pPos.id),
              nNeg: getNode(comp.id, pNeg.id),
              voltage: props.voltage ?? 5,
            });
          }
          break;
        }

        case 'ac_source': {
          if (def.pins.length >= 2) {
            const pL = def.pins.find((p) => p.id === 'L') ?? def.pins[0];
            const pN = def.pins.find((p) => p.id === 'N') ?? def.pins[1];
            const vRms = props.voltage ?? 230;
            const freq = Math.max(0.1, props.frequency ?? 50);
            const vInst = vRms * Math.SQRT2 * Math.sin(2 * Math.PI * freq * timeSec);
            const nL = getNode(comp.id, pL.id);
            const nN = getNode(comp.id, pN.id);
            vSources.push({ nPos: nL, nNeg: nN, voltage: vInst });
            // Soft reference for isolated AC primary neutral
            if (nN > 0) resistors.push({ n1: nN, n2: 0, r: 1e6 });
          }
          break;
        }

        case 'transformer': {
          if (def.pins.length >= 4) {
            const pP1 = def.pins.find((p) => p.id === 'P1') ?? def.pins[0];
            const pP2 = def.pins.find((p) => p.id === 'P2') ?? def.pins[1];
            const pS1 = def.pins.find((p) => p.id === 'S1') ?? def.pins[2];
            const pS2 = def.pins.find((p) => p.id === 'S2') ?? def.pins[3];
            const nP1 = getNode(comp.id, pP1.id);
            const nP2 = getNode(comp.id, pP2.id);
            const nS1 = getNode(comp.id, pS1.id);
            const nS2 = getNode(comp.id, pS2.id);
            const vPri = Math.max(1, props.primaryVoltage ?? 230);
            const vSec = Math.max(0.1, props.secondaryVoltage ?? 9);
            transformers.push({ nP1, nP2, nS1, nS2, ratio: vSec / vPri, compId: comp.id });
            resistors.push({ n1: nP1, n2: nP2, r: 1e5 });
            resistors.push({ n1: nS1, n2: nS2, r: 1e5 });
          }
          break;
        }

        case 'zener_diode': {
          if (def.pins.length >= 2 && zenerState.get(comp.id) === 'off') {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: 1e7,
            });
          }
          break;
        }

        case 'bridge_rectifier': {
          if (def.pins.length >= 4) {
            const pAc1 = def.pins.find((p) => p.id === 'AC1') ?? def.pins[0];
            const pAc2 = def.pins.find((p) => p.id === 'AC2') ?? def.pins[1];
            const pPos = def.pins.find((p) => p.id === 'POS') ?? def.pins[2];
            const pNeg = def.pins.find((p) => p.id === 'NEG') ?? def.pins[3];
            const nAc1 = getNode(comp.id, pAc1.id);
            const nAc2 = getNode(comp.id, pAc2.id);
            const nPos = getNode(comp.id, pPos.id);
            const nNeg = getNode(comp.id, pNeg.id);
            const states = bridgeDiodes.get(comp.id) ?? [false, false, false, false];
            const pairs: [number, number][] = [
              [nAc1, nPos],
              [nAc2, nPos],
              [nNeg, nAc1],
              [nNeg, nAc2],
            ];
            for (let i = 0; i < 4; i++) {
              if (!states[i]) {
                resistors.push({ n1: pairs[i][0], n2: pairs[i][1], r: 1e7 });
              }
            }
          }
          break;
        }

        case 'voltage_regulator': {
          if (def.pins.length >= 3) {
            const pIn = def.pins.find((p) => p.id === 'IN') ?? def.pins[0];
            const pGnd = def.pins.find((p) => p.id === 'GND') ?? def.pins[1];
            resistors.push({
              n1: getNode(comp.id, pIn.id),
              n2: getNode(comp.id, pGnd.id),
              r: 5000,
            });
          }
          break;
        }

        case 'resistor': {
          if (def.pins.length >= 2) {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: Math.max(0.1, props.resistance ?? 220),
            });
          }
          break;
        }

        case 'diode': {
          if (def.pins.length >= 2 && !diodeConducting.get(comp.id)) {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: 1e7,
            });
          }
          break;
        }

        case 'multimeter': {
          if (def.pins.length >= 2) {
            const isAmmeter = props.meterMode === 'ammeter';
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: isAmmeter ? 0.05 : 1e7,
            });
          }
          break;
        }

        case 'relay': {
          if (def.pins.length >= 5) {
            const pCp = def.pins.find((p) => p.id === 'COIL_P') ?? def.pins[0];
            const pCn = def.pins.find((p) => p.id === 'COIL_N') ?? def.pins[1];
            const pCom = def.pins.find((p) => p.id === 'COM') ?? def.pins[2];
            const pNo = def.pins.find((p) => p.id === 'NO') ?? def.pins[3];
            const pNc = def.pins.find((p) => p.id === 'NC') ?? def.pins[4];
            resistors.push({
              n1: getNode(comp.id, pCp.id),
              n2: getNode(comp.id, pCn.id),
              r: Math.max(20, props.resistance ?? 100),
            });
            const energized = relayEnergized.get(comp.id) ?? false;
            if (energized) {
              resistors.push({ n1: getNode(comp.id, pCom.id), n2: getNode(comp.id, pNo.id), r: 0.05 });
            } else {
              resistors.push({ n1: getNode(comp.id, pCom.id), n2: getNode(comp.id, pNc.id), r: 0.05 });
            }
          }
          break;
        }

        case 'rgb_led': {
          if (def.pins.length >= 4) {
            const pGnd = def.pins.find((p) => p.id === 'GND') ?? def.pins[3];
            const nGnd = getNode(comp.id, pGnd.id);
            for (const ch of ['R', 'G', 'B']) {
              const pCh = def.pins.find((p) => p.id === ch);
              if (pCh) {
                resistors.push({ n1: getNode(comp.id, pCh.id), n2: nGnd, r: 150 });
              }
            }
          }
          break;
        }

        case 'seven_segment': {
          const pGnd = def.pins.find((p) => p.id === 'GND');
          if (pGnd) {
            const nGnd = getNode(comp.id, pGnd.id);
            for (const pin of def.pins) {
              if (pin.id !== 'GND') {
                resistors.push({ n1: getNode(comp.id, pin.id), n2: nGnd, r: 330 });
              }
            }
          }
          break;
        }

        case 'servo': {
          const pVcc = def.pins.find((p) => p.id === 'VCC');
          const pGnd = def.pins.find((p) => p.id === 'GND');
          if (pVcc && pGnd) {
            resistors.push({ n1: getNode(comp.id, pVcc.id), n2: getNode(comp.id, pGnd.id), r: 200 });
          }
          break;
        }

        case 'potentiometer':
        case 'analog_sensor': {
          if (def.pins.length >= 3) {
            const totalR = Math.max(10, props.resistance ?? 10000);
            const alpha = Math.max(
              0.005,
              Math.min(
                0.995,
                def.modelType === 'analog_sensor' ? (props.sensorValue ?? 0.5) : (props.position ?? 0.5)
              )
            );
            const nVcc = getNode(comp.id, def.pins[0].id);
            const nOut = getNode(comp.id, def.pins[1].id);
            const nGnd = getNode(comp.id, def.pins[2].id);
            // Higher alpha -> closer to VCC (higher output voltage)
            resistors.push({ n1: nVcc, n2: nOut, r: totalR * (1 - alpha) });
            resistors.push({ n1: nOut, n2: nGnd, r: totalR * alpha });
          }
          break;
        }

        case 'pushbutton':
        case 'switch': {
          if (def.pins.length >= 2 && props.closed) {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: 0.05,
            });
          }
          break;
        }

        case 'dc_motor': {
          if (def.pins.length >= 2) {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: Math.max(1, props.motorResistance ?? 25),
            });
          }
          break;
        }

        case 'buzzer': {
          if (def.pins.length >= 2) {
            resistors.push({
              n1: getNode(comp.id, def.pins[0].id),
              n2: getNode(comp.id, def.pins[1].id),
              r: Math.max(10, props.resistance ?? 120),
            });
          }
          break;
        }

        case 'led': {
          if (def.pins.length >= 2) {
            const pA = def.pins.find((p) => p.type === 'anode') ?? def.pins[0];
            const pK = def.pins.find((p) => p.type === 'cathode') ?? def.pins[1];
            const nA = getNode(comp.id, pA.id);
            const nK = getNode(comp.id, pK.id);
            const vf = props.forwardVoltage ?? 2.0;

            if (ledConducting.get(comp.id)) {
              // Handled in dedicated LED Norton loop below.
              void vf;
            } else {
              resistors.push({ n1: nA, n2: nK, r: 1e7 });
            }
          }
          break;
        }

        case 'transistor_npn':
        case 'transistor_pnp': {
          if (def.pins.length >= 3) {
            const isNpn = def.modelType === 'transistor_npn';
            const pB = def.pins.find((p) => p.id === 'B') ?? def.pins[0];
            const pC = def.pins.find((p) => p.id === 'C') ?? def.pins[isNpn ? 1 : 2];
            const pE = def.pins.find((p) => p.id === 'E') ?? def.pins[isNpn ? 2 : 1];
            const nB = getNode(comp.id, pB.id);
            const nC = getNode(comp.id, pC.id);
            const nE = getNode(comp.id, pE.id);
            const conducting = transistorConducting.get(comp.id) ?? false;

            if (conducting) {
              // Collector-Emitter conducting channel (saturation / active switch)
              resistors.push({ n1: nC, n2: nE, r: 2.0 });
            } else {
              // Off-state high impedance
              resistors.push({ n1: nB, n2: nE, r: 1e6 });
              resistors.push({ n1: nC, n2: nE, r: 1e8 });
            }
          }
          break;
        }

        case 'transistor_nmos':
        case 'transistor_pmos': {
          if (def.pins.length >= 3) {
            const isNmos = def.modelType === 'transistor_nmos';
            const pG = def.pins.find((p) => p.id === 'G') ?? def.pins[0];
            const pD = def.pins.find((p) => p.id === 'D') ?? def.pins[isNmos ? 1 : 2];
            const pS = def.pins.find((p) => p.id === 'S') ?? def.pins[isNmos ? 2 : 1];
            const nG = getNode(comp.id, pG.id);
            const nD = getNode(comp.id, pD.id);
            const nS = getNode(comp.id, pS.id);
            const conducting = transistorConducting.get(comp.id) ?? false;
            const rdsOn = Math.max(0.05, props.rdsOn ?? 0.2);

            // Insulated gate: very high impedance
            resistors.push({ n1: nG, n2: nS, r: 1e8 });
            // Drain-Source channel
            resistors.push({ n1: nD, n2: nS, r: conducting ? rdsOn : 1e8 });
          }
          break;
        }

        case 'mcu_arduino_uno':
        case 'mcu_esp32': {
          const spec = getBoardSpec(def.modelType);
          if (!spec) break;
          const nGnd = getNode(comp.id, spec.gndPinIds[0]);

          // Power rails (5V / 3.3V)
          for (const rail of spec.powerPins) {
            vSources.push({
              nPos: getNode(comp.id, rail.pinId),
              nNeg: nGnd,
              voltage: rail.voltage,
            });
          }

          const mcu = mcuStates[comp.id];
          if (mcu) {
            for (const pin of def.pins) {
              if (pin.gpio === undefined) continue;
              const nPin = getNode(comp.id, pin.id);
              const mode = mcu.hw.pinModes[pin.gpio] ?? 'INPUT';
              if (mode === 'OUTPUT') {
                const duty = Math.max(0, Math.min(1, mcu.hw.pinOutputs[pin.gpio] ?? 0));
                const vOut = duty * spec.logicVoltage;
                // Output driver with 20 ohm realistic internal impedance (Norton equivalent stamped below)
                // We store as resistor + Norton current below
                void nPin;
                void vOut;
              } else if (mode === 'INPUT_PULLUP') {
                // 30k pullup to V_logic via Norton equivalent
              } else {
                resistors.push({ n1: nPin, n2: nGnd, r: 1e7 });
              }
            }
          }
          break;
        }

        default:
          break;
      }
    }

    const numV = vSources.length;
    const numTr = transformers.length;
    const size = numNodes + numV + numTr;
    const A: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const b = new Array<number>(size).fill(0);

    // Small conductance to GND for every node to prevent floating singular matrices
    for (let i = 0; i < numNodes; i++) {
      A[i][i] += 1e-9;
    }

    const stampResistor = (n1: number, n2: number, r: number) => {
      const g = 1 / r;
      if (n1 > 0) A[n1 - 1][n1 - 1] += g;
      if (n2 > 0) A[n2 - 1][n2 - 1] += g;
      if (n1 > 0 && n2 > 0) {
        A[n1 - 1][n2 - 1] -= g;
        A[n2 - 1][n1 - 1] -= g;
      }
    };

    const stampNorton = (nPos: number, nNeg: number, voltage: number, rSeries: number) => {
      stampResistor(nPos, nNeg, rSeries);
      const iNorton = voltage / rSeries;
      if (nPos > 0) b[nPos - 1] += iNorton;
      if (nNeg > 0) b[nNeg - 1] -= iNorton;
    };

    for (const r of resistors) {
      stampResistor(r.n1, r.n2, r.r);
    }

    // Stamp conducting LEDs (Vf in series with 12 ohm dynamic resistance: V_A - V_K = Vf + I*Rd)
    for (const comp of components) {
      const def = definitionsById[comp.definitionId];
      if (!def) continue;
      const props = { ...def.defaultProps, ...comp.props };

      if (def.modelType === 'led' && ledConducting.get(comp.id) && def.pins.length >= 2) {
        const pA = def.pins.find((p) => p.type === 'anode') ?? def.pins[0];
        const pK = def.pins.find((p) => p.type === 'cathode') ?? def.pins[1];
        const nA = getNode(comp.id, pA.id);
        const nK = getNode(comp.id, pK.id);
        const vf = props.forwardVoltage ?? 2.0;
        const rd = 12;
        stampResistor(nA, nK, rd);
        const iSrc = vf / rd;
        if (nA > 0) b[nA - 1] += iSrc;
        if (nK > 0) b[nK - 1] -= iSrc;
      }

      // Stamp conducting Silicon Diode (1N4007: Vf=0.7V, Rd=5 ohm)
      if (def.modelType === 'diode' && diodeConducting.get(comp.id) && def.pins.length >= 2) {
        const nA = getNode(comp.id, def.pins[0].id);
        const nK = getNode(comp.id, def.pins[1].id);
        const vf = props.forwardVoltage ?? 0.7;
        const rd = 5;
        stampResistor(nA, nK, rd);
        const iSrc = vf / rd;
        if (nA > 0) b[nA - 1] += iSrc;
        if (nK > 0) b[nK - 1] -= iSrc;
      }

      // Stamp Zener Diode (forward or reverse breakdown)
      if (def.modelType === 'zener_diode' && def.pins.length >= 2) {
        const st = zenerState.get(comp.id) ?? 'off';
        const nA = getNode(comp.id, def.pins[0].id);
        const nK = getNode(comp.id, def.pins[1].id);
        if (st === 'forward') {
          const vf = props.forwardVoltage ?? 0.7;
          stampResistor(nA, nK, 5);
          if (nA > 0) b[nA - 1] += vf / 5;
          if (nK > 0) b[nK - 1] -= vf / 5;
        } else if (st === 'breakdown') {
          const vz = props.zenerVoltage ?? 5.1;
          stampResistor(nK, nA, 5);
          if (nK > 0) b[nK - 1] += vz / 5;
          if (nA > 0) b[nA - 1] -= vz / 5;
        }
      }

      // Stamp conducting diodes inside Bridge Rectifier
      if (def.modelType === 'bridge_rectifier' && def.pins.length >= 4) {
        const pAc1 = def.pins.find((p) => p.id === 'AC1') ?? def.pins[0];
        const pAc2 = def.pins.find((p) => p.id === 'AC2') ?? def.pins[1];
        const pPos = def.pins.find((p) => p.id === 'POS') ?? def.pins[2];
        const pNeg = def.pins.find((p) => p.id === 'NEG') ?? def.pins[3];
        const nAc1 = getNode(comp.id, pAc1.id);
        const nAc2 = getNode(comp.id, pAc2.id);
        const nPos = getNode(comp.id, pPos.id);
        const nNeg = getNode(comp.id, pNeg.id);
        const vf = props.forwardVoltage ?? 0.7;
        const rd = 2;
        const states = bridgeDiodes.get(comp.id) ?? [false, false, false, false];
        const pairs: [number, number][] = [
          [nAc1, nPos],
          [nAc2, nPos],
          [nNeg, nAc1],
          [nNeg, nAc2],
        ];
        for (let i = 0; i < 4; i++) {
          if (states[i]) {
            const [nA, nK] = pairs[i];
            stampResistor(nA, nK, rd);
            const iSrc = vf / rd;
            if (nA > 0) b[nA - 1] += iSrc;
            if (nK > 0) b[nK - 1] -= iSrc;
          }
        }
      }

      // Stamp Linear Voltage Regulator output stage (Norton source OUT -> GND, 0.1 ohm)
      if (def.modelType === 'voltage_regulator' && def.pins.length >= 3) {
        const pGnd = def.pins.find((p) => p.id === 'GND') ?? def.pins[1];
        const pOut = def.pins.find((p) => p.id === 'OUT') ?? def.pins[2];
        const nGnd = getNode(comp.id, pGnd.id);
        const nOut = getNode(comp.id, pOut.id);
        const vOut = regulatorVout.get(comp.id) ?? 0;
        stampNorton(nOut, nGnd, vOut, 0.1);
        // Linear regulator: input current = output current (current source IN -> GND)
        const pIn = def.pins.find((p) => p.id === 'IN') ?? def.pins[0];
        const nIn = getNode(comp.id, pIn.id);
        const iLoad = regulatorIout.get(comp.id) ?? 0;
        if (nIn > 0) b[nIn - 1] -= iLoad;
        if (nGnd > 0) b[nGnd - 1] += iLoad;
      }

      // Stamp Capacitor (Backward Euler companion model: Geq = C/dt, Ieq = Geq * Vprev)
      if (def.modelType === 'capacitor' && def.pins.length >= 2) {
        const cFarads = Math.max(1e-9, (props.capacitanceUf ?? 470) * 1e-6);
        const nPos = getNode(comp.id, def.pins[0].id);
        const nNeg = getNode(comp.id, def.pins[1].id);
        const rEq = Math.max(0.5, dtSec / cFarads);
        const vPrev = prevCapV[comp.id] ?? 0;
        stampNorton(nPos, nNeg, vPrev, rEq);
      }

      // Stamp Inductor (Backward Euler companion model with 1 ohm copper winding resistance)
      // I = (Va - Vb) / (Rw + L/dt) + ((L/dt) / (Rw + L/dt)) * Iprev
      if (def.modelType === 'inductor' && def.pins.length >= 2) {
        const lHenries = Math.max(1e-6, (props.inductanceMh ?? 100) * 1e-3);
        const n1 = getNode(comp.id, def.pins[0].id);
        const n2 = getNode(comp.id, def.pins[1].id);
        const rw = 1.0;
        const lOverDt = lHenries / dtSec;
        const rEq = rw + lOverDt;
        const iPrev = prevIndI[comp.id] ?? 0;
        const iHistory = (lOverDt / rEq) * iPrev;
        stampResistor(n1, n2, rEq);
        // History current flows from n1 -> n2
        if (n1 > 0) b[n1 - 1] -= iHistory;
        if (n2 > 0) b[n2 - 1] += iHistory;
      }

      // Stamp Logic Gates output driver (5V HIGH / 0V LOW through 20 ohm)
      if (def.modelType.startsWith('logic_')) {
        const pY = def.pins.find((p) => p.id === 'Y') ?? def.pins[def.pins.length - 1];
        if (pY) {
          const nY = getNode(comp.id, pY.id);
          const vOut = logicOutputHigh.get(comp.id) ? 5.0 : 0.0;
          stampNorton(nY, 0, vOut, 20);
        }
      }

      // Stamp conducting BJT Base-Emitter diode junction (Vbe ~ 0.7V + 100 ohm)
      if (
        (def.modelType === 'transistor_npn' || def.modelType === 'transistor_pnp') &&
        transistorConducting.get(comp.id) &&
        def.pins.length >= 3
      ) {
        const isNpn = def.modelType === 'transistor_npn';
        const pB = def.pins.find((p) => p.id === 'B') ?? def.pins[0];
        const pE = def.pins.find((p) => p.id === 'E') ?? def.pins[isNpn ? 2 : 1];
        const nAnode = isNpn ? getNode(comp.id, pB.id) : getNode(comp.id, pE.id);
        const nCathode = isNpn ? getNode(comp.id, pE.id) : getNode(comp.id, pB.id);
        const vbe = props.forwardVoltage ?? 0.7;
        const rbe = 100;
        stampResistor(nAnode, nCathode, rbe);
        const iSrc = vbe / rbe;
        if (nAnode > 0) b[nAnode - 1] += iSrc;
        if (nCathode > 0) b[nCathode - 1] -= iSrc;
      }

      if (def.modelType === 'mcu_arduino_uno' || def.modelType === 'mcu_esp32') {
        const spec = getBoardSpec(def.modelType);
        const mcu = mcuStates[comp.id];
        if (!spec || !mcu) continue;
        const nGnd = getNode(comp.id, spec.gndPinIds[0]);

        for (const pin of def.pins) {
          if (pin.gpio === undefined) continue;
          const nPin = getNode(comp.id, pin.id);
          const mode = mcu.hw.pinModes[pin.gpio] ?? 'INPUT';
          if (mode === 'OUTPUT') {
            const duty = Math.max(0, Math.min(1, mcu.hw.pinOutputs[pin.gpio] ?? 0));
            const vOut = duty * spec.logicVoltage;
            stampNorton(nPin, nGnd, vOut, 20);
          } else if (mode === 'INPUT_PULLUP') {
            stampNorton(nPin, nGnd, spec.logicVoltage, 30000);
          }
        }
      }
    }

    // Stamp ideal voltage sources
    for (let k = 0; k < numV; k++) {
      const vs = vSources[k];
      const row = numNodes + k;
      if (vs.nPos > 0) {
        A[vs.nPos - 1][row] += 1;
        A[row][vs.nPos - 1] += 1;
      }
      if (vs.nNeg > 0) {
        A[vs.nNeg - 1][row] -= 1;
        A[row][vs.nNeg - 1] -= 1;
      }
      b[row] = vs.voltage;
    }

    // Stamp ideal transformers: (V_S1 - V_S2) - ratio*(V_P1 - V_P2) = 0
    for (let t = 0; t < numTr; t++) {
      const tr = transformers[t];
      const row = numNodes + numV + t;
      const k = tr.ratio;
      if (tr.nP1 > 0) {
        A[tr.nP1 - 1][row] -= k;
        A[row][tr.nP1 - 1] -= k;
      }
      if (tr.nP2 > 0) {
        A[tr.nP2 - 1][row] += k;
        A[row][tr.nP2 - 1] += k;
      }
      if (tr.nS1 > 0) {
        A[tr.nS1 - 1][row] += 1;
        A[row][tr.nS1 - 1] += 1;
      }
      if (tr.nS2 > 0) {
        A[tr.nS2 - 1][row] -= 1;
        A[row][tr.nS2 - 1] -= 1;
      }
      b[row] = 0;
    }

    const sol = solveLinearSystem(A, b);
    nodeVoltages = [0, ...sol.slice(0, numNodes)];
    for (let t = 0; t < numTr; t++) {
      // The branch variable is the current flowing into S1 through the transformer; the winding delivers its negative.
      transformerCurrents.set(transformers[t].compId, -(sol[numNodes + numV + t] ?? 0));
    }

    // Check LED & Transistor conducting state convergence
    let changed = false;
    for (const comp of components) {
      const def = definitionsById[comp.definitionId];
      if (!def) continue;
      const props = { ...def.defaultProps, ...comp.props };

      if (def.modelType === 'led' && def.pins.length >= 2) {
        const pA = def.pins.find((p) => p.type === 'anode') ?? def.pins[0];
        const pK = def.pins.find((p) => p.type === 'cathode') ?? def.pins[1];
        const vDiff = nodeVoltages[getNode(comp.id, pA.id)] - nodeVoltages[getNode(comp.id, pK.id)];
        const vf = props.forwardVoltage ?? 2.0;
        const wasConducting = ledConducting.get(comp.id) ?? false;
        const shouldConduct = vDiff >= vf - 0.01;
        if (shouldConduct !== wasConducting) {
          ledConducting.set(comp.id, shouldConduct);
          changed = true;
        }
      } else if (
        (def.modelType === 'transistor_npn' || def.modelType === 'transistor_pnp') &&
        def.pins.length >= 3
      ) {
        const isNpn = def.modelType === 'transistor_npn';
        const pB = def.pins.find((p) => p.id === 'B') ?? def.pins[0];
        const pE = def.pins.find((p) => p.id === 'E') ?? def.pins[isNpn ? 2 : 1];
        const vB = nodeVoltages[getNode(comp.id, pB.id)];
        const vE = nodeVoltages[getNode(comp.id, pE.id)];
        const vCtrl = isNpn ? vB - vE : vE - vB;
        const vOn = (props.forwardVoltage ?? 0.7) - 0.05;
        const was = transistorConducting.get(comp.id) ?? false;
        const should = vCtrl >= vOn;
        if (should !== was) {
          transistorConducting.set(comp.id, should);
          changed = true;
        }
      } else if (
        (def.modelType === 'transistor_nmos' || def.modelType === 'transistor_pmos') &&
        def.pins.length >= 3
      ) {
        const isNmos = def.modelType === 'transistor_nmos';
        const pG = def.pins.find((p) => p.id === 'G') ?? def.pins[0];
        const pS = def.pins.find((p) => p.id === 'S') ?? def.pins[isNmos ? 2 : 1];
        const vG = nodeVoltages[getNode(comp.id, pG.id)];
        const vS = nodeVoltages[getNode(comp.id, pS.id)];
        const vCtrl = isNmos ? vG - vS : vS - vG;
        const vTh = props.thresholdVoltage ?? 2.0;
        const was = transistorConducting.get(comp.id) ?? false;
        const should = vCtrl >= vTh;
        if (should !== was) {
          transistorConducting.set(comp.id, should);
          changed = true;
        }
      } else if (def.modelType === 'diode' && def.pins.length >= 2) {
        const vDiff =
          nodeVoltages[getNode(comp.id, def.pins[0].id)] -
          nodeVoltages[getNode(comp.id, def.pins[1].id)];
        const vf = props.forwardVoltage ?? 0.7;
        const was = diodeConducting.get(comp.id) ?? false;
        const should = vDiff >= vf - 0.01;
        if (should !== was) {
          diodeConducting.set(comp.id, should);
          changed = true;
        }
      } else if (def.modelType === 'zener_diode' && def.pins.length >= 2) {
        const vDiff =
          nodeVoltages[getNode(comp.id, def.pins[0].id)] -
          nodeVoltages[getNode(comp.id, def.pins[1].id)];
        const vf = props.forwardVoltage ?? 0.7;
        const vz = props.zenerVoltage ?? 5.1;
        const nextSt: 'off' | 'forward' | 'breakdown' =
          vDiff >= vf - 0.01 ? 'forward' : -vDiff >= vz - 0.01 ? 'breakdown' : 'off';
        if (nextSt !== (zenerState.get(comp.id) ?? 'off')) {
          zenerState.set(comp.id, nextSt);
          changed = true;
        }
      } else if (def.modelType === 'bridge_rectifier' && def.pins.length >= 4) {
        const pAc1 = def.pins.find((p) => p.id === 'AC1') ?? def.pins[0];
        const pAc2 = def.pins.find((p) => p.id === 'AC2') ?? def.pins[1];
        const pPos = def.pins.find((p) => p.id === 'POS') ?? def.pins[2];
        const pNeg = def.pins.find((p) => p.id === 'NEG') ?? def.pins[3];
        const vAc1 = nodeVoltages[getNode(comp.id, pAc1.id)];
        const vAc2 = nodeVoltages[getNode(comp.id, pAc2.id)];
        const vPos = nodeVoltages[getNode(comp.id, pPos.id)];
        const vNeg = nodeVoltages[getNode(comp.id, pNeg.id)];
        const vf = props.forwardVoltage ?? 0.7;
        const prev = bridgeDiodes.get(comp.id) ?? [false, false, false, false];
        const diffs = [vAc1 - vPos, vAc2 - vPos, vNeg - vAc1, vNeg - vAc2];
        const next: [boolean, boolean, boolean, boolean] = [
          diffs[0] >= vf - 0.01,
          diffs[1] >= vf - 0.01,
          diffs[2] >= vf - 0.01,
          diffs[3] >= vf - 0.01,
        ];
        if (next.some((s, idx) => s !== prev[idx])) {
          bridgeDiodes.set(comp.id, next);
          changed = true;
        }
      } else if (def.modelType === 'voltage_regulator' && def.pins.length >= 3) {
        const pIn = def.pins.find((p) => p.id === 'IN') ?? def.pins[0];
        const pGnd = def.pins.find((p) => p.id === 'GND') ?? def.pins[1];
        const vIn = nodeVoltages[getNode(comp.id, pIn.id)] - nodeVoltages[getNode(comp.id, pGnd.id)];
        const vTarget = props.outputVoltage ?? 5.0;
        const vDrop = props.dropoutVoltage ?? 2.0;
        const nextV = vIn <= 0.5 ? 0 : vIn >= vTarget + vDrop ? vTarget : Math.max(0, vIn - vDrop);
        const prevV = regulatorVout.get(comp.id) ?? 0;
        if (Math.abs(nextV - prevV) > 0.02) {
          regulatorVout.set(comp.id, nextV);
          changed = true;
        }
        const pOut = def.pins.find((p) => p.id === 'OUT') ?? def.pins[2];
        const vOutNode = nodeVoltages[getNode(comp.id, pOut.id)] - nodeVoltages[getNode(comp.id, pGnd.id)];
        // Only sourcing (the 7805 cannot sink current); clamp to a sane maximum
        const nextI = Math.min(5, Math.max(0, (prevV - vOutNode) / 0.1));
        if (Math.abs(nextI - (regulatorIout.get(comp.id) ?? 0)) > 0.0005) {
          regulatorIout.set(comp.id, nextI);
          changed = true;
        }
      } else if (def.modelType === 'relay' && def.pins.length >= 2) {
        const pCp = def.pins.find((p) => p.id === 'COIL_P') ?? def.pins[0];
        const pCn = def.pins.find((p) => p.id === 'COIL_N') ?? def.pins[1];
        const vCoil = Math.abs(
          nodeVoltages[getNode(comp.id, pCp.id)] - nodeVoltages[getNode(comp.id, pCn.id)]
        );
        const was = relayEnergized.get(comp.id) ?? false;
        const should = vCoil >= 3.5;
        if (should !== was) {
          relayEnergized.set(comp.id, should);
          changed = true;
        }
      } else if (def.modelType.startsWith('logic_')) {
        const pA = def.pins.find((p) => p.id === 'A') ?? def.pins[0];
        const pB = def.pins.find((p) => p.id === 'B') ?? def.pins[1];
        const inA = pA ? nodeVoltages[getNode(comp.id, pA.id)] >= 2.0 : false;
        const inB = pB ? nodeVoltages[getNode(comp.id, pB.id)] >= 2.0 : false;
        let out = false;
        if (def.modelType === 'logic_and') out = inA && inB;
        else if (def.modelType === 'logic_or') out = inA || inB;
        else if (def.modelType === 'logic_not') out = !inA;
        else if (def.modelType === 'logic_nand') out = !(inA && inB);
        else if (def.modelType === 'logic_xor') out = inA !== inB;

        const was = logicOutputHigh.get(comp.id) ?? false;
        if (out !== was) {
          logicOutputHigh.set(comp.id, out);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  // Build pinVoltages map
  // pinVoltages are rounded for display; currents and transient state use exactPinVoltages,
  // otherwise a 0.05 Ω switch quantizes to 20 mA steps and capacitor state to 1 mV steps.
  const pinVoltages: Record<string, number> = {};
  const exactPinVoltages: Record<string, number> = {};
  for (const k of allPinKeys) {
    const node = rootToNode.get(uf.find(k)) ?? 0;
    exactPinVoltages[k] = nodeVoltages[node] ?? 0;
    pinVoltages[k] = Number(exactPinVoltages[k].toFixed(3));
  }

  // Compute component states & diagnostics
  const componentStates: Record<string, ComponentSimState> = {};
  const diagnostics: SimulationDiagnostic[] = [];
  const netCurrents = new Map<number, number>();
  const nextCapacitorVoltages: Record<string, number> = {};
  const nextInductorCurrents: Record<string, number> = {};

  // Build map of active MCU tone frequencies and servo angles by electrical node
  const nodeToneFreq = new Map<number, number>();
  const nodeServoAngle = new Map<number, number>();
  let activeLcdLines: [string, string] | null = null;
  for (const comp of components) {
    const def = definitionsById[comp.definitionId];
    const mcu = mcuStates[comp.id];
    if (!def || !mcu) continue;
    if (mcu.hw.lcdLines) {
      const hasContent = mcu.hw.lcdLines[0].trim() || mcu.hw.lcdLines[1].trim();
      if (hasContent || !activeLcdLines) activeLcdLines = mcu.hw.lcdLines;
    }
    for (const pin of def.pins) {
      if (pin.gpio === undefined) continue;
      const n = getNode(comp.id, pin.id);
      const toneF = mcu.hw.pinTones?.[pin.gpio];
      if (toneF && toneF > 0) nodeToneFreq.set(n, toneF);
      const srvA = mcu.hw.servoAngles?.[pin.gpio];
      if (srvA !== undefined) nodeServoAngle.set(n, srvA);
    }
  }

  for (const comp of components) {
    const def = definitionsById[comp.definitionId];
    if (!def) continue;
    const props = { ...def.defaultProps, ...comp.props };
    const compPinV: Record<string, number> = {};
    for (const p of def.pins) {
      compPinV[p.id] = exactPinVoltages[pinKey(comp.id, p.id)] ?? 0;
    }

    let voltageDiff = 0;
    let currentMa = 0;
    let brightness: number | undefined;
    let burnedOut: boolean | undefined;
    let rpm: number | undefined;
    let direction: number | undefined;
    let active: boolean | undefined;
    let conducting: boolean | undefined;
    let controlVoltage: number | undefined;
    let rgbColor: { r: number; g: number; b: number } | undefined;
    let servoAngle: number | undefined;
    let segments: Record<string, boolean> | undefined;
    let lcdLines: [string, string] | undefined;
    let relayEnergizedState: boolean | undefined;
    let meterReading: string | undefined;
    let buzzerFreq: number | undefined;
    let mcuPinModes: Record<string, string> | undefined;
    let mcuPinOutputs: Record<string, number> | undefined;
    let mcuBuiltInLed: boolean | undefined;
    let mcuError: string | null | undefined;
    let mcuVariables: Record<string, string> | undefined;

    if (def.modelType === 'resistor' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const r = Math.max(0.1, props.resistance ?? 220);
      currentMa = (voltageDiff / r) * 1000;
      const n1 = getNode(comp.id, def.pins[0].id);
      const n2 = getNode(comp.id, def.pins[1].id);
      netCurrents.set(n1, Math.max(netCurrents.get(n1) ?? 0, Math.abs(currentMa)));
      netCurrents.set(n2, Math.max(netCurrents.get(n2) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'led' && def.pins.length >= 2) {
      const pA = def.pins.find((p) => p.type === 'anode') ?? def.pins[0];
      const pK = def.pins.find((p) => p.type === 'cathode') ?? def.pins[1];
      voltageDiff = compPinV[pA.id] - compPinV[pK.id];
      const vf = props.forwardVoltage ?? 2.0;
      const maxMa = props.maxCurrentMa ?? 30;
      if (ledConducting.get(comp.id) && voltageDiff > vf - 0.05) {
        currentMa = Math.max(0, ((voltageDiff - vf) / 12) * 1000);
      } else {
        currentMa = 0;
      }
      brightness = Math.max(0, Math.min(1, currentMa / 15));
      burnedOut = currentMa > maxMa * 1.15;
      if (burnedOut) {
        diagnostics.push({
          id: `led-overcurrent-${comp.id}`,
          severity: 'warning',
          componentId: comp.id,
          message: `Przeciążenie diody ${comp.label}: prąd ${currentMa.toFixed(1)} mA przekracza limit ${maxMa} mA! Dodaj rezystor szeregowy.`,
        });
      }
      const nA = getNode(comp.id, pA.id);
      const nK = getNode(comp.id, pK.id);
      netCurrents.set(nA, Math.max(netCurrents.get(nA) ?? 0, currentMa));
      netCurrents.set(nK, Math.max(netCurrents.get(nK) ?? 0, currentMa));
    } else if (def.modelType === 'dc_motor' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const r = Math.max(1, props.motorResistance ?? 25);
      currentMa = (voltageDiff / r) * 1000;
      const nomV = Math.max(1, props.nominalVoltage ?? 5);
      rpm = Math.round((Math.abs(voltageDiff) / nomV) * 3000);
      direction = Math.abs(voltageDiff) < 0.25 ? 0 : voltageDiff > 0 ? 1 : -1;
      active = direction !== 0;
      const n1 = getNode(comp.id, def.pins[0].id);
      const n2 = getNode(comp.id, def.pins[1].id);
      netCurrents.set(n1, Math.max(netCurrents.get(n1) ?? 0, Math.abs(currentMa)));
      netCurrents.set(n2, Math.max(netCurrents.get(n2) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'buzzer' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const r = Math.max(10, props.resistance ?? 120);
      currentMa = (voltageDiff / r) * 1000;
      const nPos = getNode(comp.id, def.pins[0].id);
      const toneF = nodeToneFreq.get(nPos);
      active = voltageDiff >= 1.8 || (toneF !== undefined && toneF > 0);
      buzzerFreq = active ? toneF || props.frequency || 880 : 0;
    } else if (def.modelType === 'capacitor' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      nextCapacitorVoltages[comp.id] = voltageDiff;
      const cFarads = Math.max(1e-9, (props.capacitanceUf ?? 470) * 1e-6);
      const vPrev = prevCapV[comp.id] ?? 0;
      // Same companion resistance as stamped in the matrix (clamped to 0.5 ohm)
      currentMa = ((voltageDiff - vPrev) / Math.max(0.5, dtSec / cFarads)) * 1000;
      const n1 = getNode(comp.id, def.pins[0].id);
      const n2 = getNode(comp.id, def.pins[1].id);
      netCurrents.set(n1, Math.max(netCurrents.get(n1) ?? 0, Math.abs(currentMa)));
      netCurrents.set(n2, Math.max(netCurrents.get(n2) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'inductor' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const lHenries = Math.max(1e-6, (props.inductanceMh ?? 100) * 1e-3);
      const rw = 1.0;
      const lOverDt = lHenries / dtSec;
      const rEq = rw + lOverDt;
      const iPrev = prevIndI[comp.id] ?? 0;
      const iNext = (voltageDiff + lOverDt * iPrev) / rEq;
      nextInductorCurrents[comp.id] = iNext;
      currentMa = iNext * 1000;
      const n1 = getNode(comp.id, def.pins[0].id);
      const n2 = getNode(comp.id, def.pins[1].id);
      netCurrents.set(n1, Math.max(netCurrents.get(n1) ?? 0, Math.abs(currentMa)));
      netCurrents.set(n2, Math.max(netCurrents.get(n2) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'ac_source' && def.pins.length >= 2) {
      const pL = def.pins.find((p) => p.id === 'L') ?? def.pins[0];
      const pN = def.pins.find((p) => p.id === 'N') ?? def.pins[1];
      voltageDiff = compPinV[pL.id] - compPinV[pN.id];
      active = true;
    } else if (def.modelType === 'transformer' && def.pins.length >= 4) {
      const pS1 = def.pins.find((p) => p.id === 'S1') ?? def.pins[2];
      const pS2 = def.pins.find((p) => p.id === 'S2') ?? def.pins[3];
      voltageDiff = compPinV[pS1.id] - compPinV[pS2.id];
      active = Math.abs(voltageDiff) > 0.05;
      currentMa = (transformerCurrents.get(comp.id) ?? 0) * 1000;
    } else if (def.modelType === 'bridge_rectifier' && def.pins.length >= 4) {
      const pPos = def.pins.find((p) => p.id === 'POS') ?? def.pins[2];
      const pNeg = def.pins.find((p) => p.id === 'NEG') ?? def.pins[3];
      voltageDiff = compPinV[pPos.id] - compPinV[pNeg.id];
      const st = bridgeDiodes.get(comp.id) ?? [false, false, false, false];
      conducting = st.some(Boolean);
      active = conducting;
      // DC output current = sum of the two upper diodes (AC1->POS, AC2->POS), Vf in series with 2 ohm
      const vfBridge = props.forwardVoltage ?? 0.7;
      const pAc1 = def.pins.find((p) => p.id === 'AC1') ?? def.pins[0];
      const pAc2 = def.pins.find((p) => p.id === 'AC2') ?? def.pins[1];
      const upper = [compPinV[pAc1.id] - compPinV[pPos.id], compPinV[pAc2.id] - compPinV[pPos.id]];
      currentMa = upper.reduce((sum, v, i) => sum + (st[i] ? Math.max(0, (v - vfBridge) / 2) : 0), 0) * 1000;
    } else if (def.modelType === 'zener_diode' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const st = zenerState.get(comp.id) ?? 'off';
      conducting = st !== 'off';
      active = conducting;
    } else if (def.modelType === 'voltage_regulator' && def.pins.length >= 3) {
      const pIn = def.pins.find((p) => p.id === 'IN') ?? def.pins[0];
      const pGnd = def.pins.find((p) => p.id === 'GND') ?? def.pins[1];
      const pOut = def.pins.find((p) => p.id === 'OUT') ?? def.pins[2];
      const vIn = compPinV[pIn.id] - compPinV[pGnd.id];
      voltageDiff = compPinV[pOut.id] - compPinV[pGnd.id];
      active = voltageDiff >= 0.5;
      currentMa = (regulatorIout.get(comp.id) ?? 0) * 1000;
      if (vIn > 35) {
        diagnostics.push({
          id: `reg-overvoltage-${comp.id}`,
          severity: 'warning',
          componentId: comp.id,
          message: `Przekroczone napięcie wejściowe stabilizatora ${comp.label}: ${vIn.toFixed(1)}V > 35V!`,
        });
      }
    } else if (def.modelType === 'diode' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      const vf = props.forwardVoltage ?? 0.7;
      conducting = diodeConducting.get(comp.id) ?? false;
      currentMa = conducting && voltageDiff > vf - 0.05 ? ((voltageDiff - vf) / 5) * 1000 : 0;
      const n1 = getNode(comp.id, def.pins[0].id);
      const n2 = getNode(comp.id, def.pins[1].id);
      netCurrents.set(n1, Math.max(netCurrents.get(n1) ?? 0, Math.abs(currentMa)));
      netCurrents.set(n2, Math.max(netCurrents.get(n2) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'multimeter' && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      if (props.meterMode === 'ammeter') {
        currentMa = (voltageDiff / 0.05) * 1000;
        meterReading =
          Math.abs(currentMa) >= 1000
            ? `${(currentMa / 1000).toFixed(2)} A`
            : `${currentMa.toFixed(1)} mA`;
      } else {
        currentMa = 0;
        meterReading = `${voltageDiff.toFixed(2)} V`;
      }
    } else if (def.modelType === 'rgb_led' && def.pins.length >= 4) {
      const vGnd = compPinV['GND'] ?? 0;
      const vr = Math.max(0, (compPinV['R'] ?? 0) - vGnd);
      const vg = Math.max(0, (compPinV['G'] ?? 0) - vGnd);
      const vb = Math.max(0, (compPinV['B'] ?? 0) - vGnd);
      rgbColor = {
        r: Math.min(255, Math.round((vr / 3.3) * 255)),
        g: Math.min(255, Math.round((vg / 3.3) * 255)),
        b: Math.min(255, Math.round((vb / 3.3) * 255)),
      };
      active = rgbColor.r > 20 || rgbColor.g > 20 || rgbColor.b > 20;
      currentMa = ((vr + vg + vb) / 150) * 1000;
    } else if (def.modelType === 'seven_segment') {
      const vGnd = compPinV['GND'] ?? 0;
      segments = {};
      for (const s of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
        segments[s] = (compPinV[s] ?? 0) - vGnd >= 1.8;
      }
      active = Object.values(segments).some(Boolean);
    } else if (def.modelType === 'lcd_16x2') {
      const vDiff = (compPinV['VCC'] ?? 0) - (compPinV['GND'] ?? 0);
      active = vDiff >= 2.5 || activeLcdLines !== null;
      lcdLines = active ? activeLcdLines ?? ['Emulator LCD    ', 'Gotowy...       '] : ['                ', '                '];
    } else if (def.modelType === 'servo') {
      const pSig = def.pins.find((p) => p.id === 'SIG');
      const nSig = pSig ? getNode(comp.id, pSig.id) : 0;
      const directAngle = nodeServoAngle.get(nSig);
      if (directAngle !== undefined) {
        servoAngle = Math.round(directAngle);
      } else {
        const vSig = Math.max(0, Math.min(5, compPinV['SIG'] ?? 0));
        servoAngle = Math.round((vSig / 5) * 180);
      }
      active = (compPinV['VCC'] ?? 0) - (compPinV['GND'] ?? 0) >= 2.5 || directAngle !== undefined;
    } else if (def.modelType === 'relay') {
      const vCoil = (compPinV['COIL_P'] ?? 0) - (compPinV['COIL_N'] ?? 0);
      voltageDiff = vCoil;
      currentMa = (vCoil / Math.max(20, props.resistance ?? 100)) * 1000;
      relayEnergizedState = relayEnergized.get(comp.id) ?? false;
      active = relayEnergizedState;
    } else if (def.modelType.startsWith('logic_')) {
      active = logicOutputHigh.get(comp.id) ?? false;
      voltageDiff = active ? 5.0 : 0.0;
    } else if ((def.modelType === 'pushbutton' || def.modelType === 'switch') && def.pins.length >= 2) {
      voltageDiff = compPinV[def.pins[0].id] - compPinV[def.pins[1].id];
      active = Boolean(props.closed);
      currentMa = active ? (voltageDiff / 0.05) * 1000 : 0;
    } else if (
      (def.modelType === 'transistor_npn' || def.modelType === 'transistor_pnp') &&
      def.pins.length >= 3
    ) {
      const isNpn = def.modelType === 'transistor_npn';
      const pB = def.pins.find((p) => p.id === 'B') ?? def.pins[0];
      const pC = def.pins.find((p) => p.id === 'C') ?? def.pins[isNpn ? 1 : 2];
      const pE = def.pins.find((p) => p.id === 'E') ?? def.pins[isNpn ? 2 : 1];
      controlVoltage = Number(
        (isNpn ? compPinV[pB.id] - compPinV[pE.id] : compPinV[pE.id] - compPinV[pB.id]).toFixed(3)
      );
      voltageDiff = isNpn ? compPinV[pC.id] - compPinV[pE.id] : compPinV[pE.id] - compPinV[pC.id];
      conducting = transistorConducting.get(comp.id) ?? false;
      active = conducting;
      currentMa = conducting ? (voltageDiff / 2.0) * 1000 : 0;
      const nC = getNode(comp.id, pC.id);
      const nE = getNode(comp.id, pE.id);
      netCurrents.set(nC, Math.max(netCurrents.get(nC) ?? 0, Math.abs(currentMa)));
      netCurrents.set(nE, Math.max(netCurrents.get(nE) ?? 0, Math.abs(currentMa)));
    } else if (
      (def.modelType === 'transistor_nmos' || def.modelType === 'transistor_pmos') &&
      def.pins.length >= 3
    ) {
      const isNmos = def.modelType === 'transistor_nmos';
      const pG = def.pins.find((p) => p.id === 'G') ?? def.pins[0];
      const pD = def.pins.find((p) => p.id === 'D') ?? def.pins[isNmos ? 1 : 2];
      const pS = def.pins.find((p) => p.id === 'S') ?? def.pins[isNmos ? 2 : 1];
      controlVoltage = Number(
        (isNmos ? compPinV[pG.id] - compPinV[pS.id] : compPinV[pS.id] - compPinV[pG.id]).toFixed(3)
      );
      voltageDiff = isNmos ? compPinV[pD.id] - compPinV[pS.id] : compPinV[pS.id] - compPinV[pD.id];
      conducting = transistorConducting.get(comp.id) ?? false;
      active = conducting;
      const rdsOn = Math.max(0.05, props.rdsOn ?? 0.2);
      currentMa = conducting ? (voltageDiff / rdsOn) * 1000 : 0;
      const nD = getNode(comp.id, pD.id);
      const nS = getNode(comp.id, pS.id);
      netCurrents.set(nD, Math.max(netCurrents.get(nD) ?? 0, Math.abs(currentMa)));
      netCurrents.set(nS, Math.max(netCurrents.get(nS) ?? 0, Math.abs(currentMa)));
    } else if (def.modelType === 'mcu_arduino_uno' || def.modelType === 'mcu_esp32') {
      const spec = getBoardSpec(def.modelType);
      const mcu = mcuStates[comp.id];
      if (spec && mcu) {
        mcuPinModes = {};
        mcuPinOutputs = {};
        for (const pin of def.pins) {
          if (pin.gpio !== undefined) {
            mcuPinModes[pin.id] = mcu.hw.pinModes[pin.gpio] ?? 'INPUT';
            mcuPinOutputs[pin.id] = mcu.hw.pinOutputs[pin.gpio] ?? 0;
          }
        }
        mcuBuiltInLed = (mcu.hw.pinOutputs[spec.builtInLedPin] ?? 0) > 0.5;
        mcuError = mcu.error;
        mcuVariables = mcu.variables;
        if (mcu.error) {
          diagnostics.push({
            id: `mcu-err-${comp.id}`,
            severity: 'error',
            componentId: comp.id,
            message: `Błąd programu w ${comp.label}: ${mcu.error}`,
          });
        }
      }
    }

    componentStates[comp.id] = {
      voltageDiff: Number(voltageDiff.toFixed(3)),
      currentMa: Number(currentMa.toFixed(2)),
      powerMw: Number((Math.abs(voltageDiff * currentMa)).toFixed(2)),
      brightness,
      burnedOut,
      rpm,
      direction,
      active,
      conducting,
      controlVoltage,
      rgbColor,
      servoAngle,
      segments,
      lcdLines,
      relayEnergized: relayEnergizedState,
      meterReading,
      buzzerFreq,
      pinVoltages: Object.fromEntries(Object.entries(compPinV).map(([k, v]) => [k, Number(v.toFixed(3))])),
      mcuPinModes,
      mcuPinOutputs,
      mcuBuiltInLed,
      mcuError,
      mcuVariables,
    };
  }

  // Approximate wire currents from connected net activity
  const wireCurrents: Record<string, number> = {};
  for (const w of wires) {
    const node = getNode(w.fromComponentId, w.fromPinId);
    wireCurrents[w.id] = Number((netCurrents.get(node) ?? 0).toFixed(2));
  }

  return {
    pinVoltages,
    wireCurrents,
    componentStates,
    diagnostics,
    nextCapacitorVoltages,
    nextInductorCurrents,
  };
}
