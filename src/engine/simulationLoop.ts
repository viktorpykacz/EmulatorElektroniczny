import {
  ComponentDefinition,
  PlacedComponent,
  SerialLogEntry,
  SimulationSnapshot,
  Wire,
} from '../types/electronics';
import { audioEngine } from './audioEngine';
import { solveCircuit } from './circuitSolver';
import { getBoardSpec } from './mcu/boards';
import { McuVirtualMachine } from './mcu/interpreter';

export class SimulationEngine {
  private vms = new Map<string, McuVirtualMachine>();
  private capacitorVoltages: Record<string, number> = {};
  private inductorCurrents: Record<string, number> = {};
  private timeMs = 0;
  private onSerialLog: (entry: SerialLogEntry) => void;
  private serialSeq = 0;

  constructor(onSerialLog: (entry: SerialLogEntry) => void) {
    this.onSerialLog = onSerialLog;
  }

  public init(
    components: PlacedComponent[],
    definitionsById: Record<string, ComponentDefinition>
  ): void {
    this.vms.clear();
    this.capacitorVoltages = {};
    this.inductorCurrents = {};
    this.timeMs = 0;
    audioEngine.stopTone();

    for (const comp of components) {
      const def = definitionsById[comp.definitionId];
      if (!def) continue;
      if (def.modelType === 'capacitor') {
        this.capacitorVoltages[comp.id] = 0;
      } else if (def.modelType === 'inductor') {
        this.inductorCurrents[comp.id] = 0;
      }
      const spec = getBoardSpec(def.modelType);
      if (!spec) continue;

      const code = comp.code ?? def.defaultCode ?? '';
      const vm = new McuVirtualMachine(spec, code, (line) => {
        this.serialSeq++;
        this.onSerialLog({
          id: `ser-${this.serialSeq}-${Date.now()}`,
          componentId: comp.id,
          componentLabel: comp.label,
          timeMs: Math.floor(this.timeMs),
          text: line,
        });
      });
      this.vms.set(comp.id, vm);
    }
  }

  public sendSerialInput(componentId: string, text: string): void {
    const vm = this.vms.get(componentId);
    if (vm) {
      vm.pushSerialInput(text);
    }
  }

  public tick(
    dtMs: number,
    speed: number,
    components: PlacedComponent[],
    wires: Wire[],
    definitionsById: Record<string, ComponentDefinition>
  ): SimulationSnapshot {
    const scaledDt = Math.min(dtMs, 100) * speed;
    this.timeMs += scaledDt;

    // 1. Step all MCU VMs
    const mcuStates: Record<
      string,
      { hw: McuVirtualMachine['hw']; error: string | null; variables: Record<string, string> }
    > = {};
    for (const [compId, vm] of this.vms.entries()) {
      vm.step(this.timeMs, 1500);
      mcuStates[compId] = {
        hw: vm.hw,
        error: vm.error,
        variables: vm.getUserVariables(),
      };
    }

    // 2. Solve electrical circuit (MNA + Backward Euler transient capacitors + AC sub-stepping)
    const hasAc = components.some((c) => definitionsById[c.definitionId]?.modelType === 'ac_source');
    const subSteps = hasAc ? 5 : 1;
    const subDtMs = scaledDt / subSteps;
    const startTimeMs = this.timeMs - scaledDt;

    let solved = solveCircuit(components, wires, definitionsById, mcuStates, {
      dtSec: Math.max(0.0005, subDtMs / 1000),
      timeMs: startTimeMs + subDtMs,
      capacitorVoltages: this.capacitorVoltages,
      inductorCurrents: this.inductorCurrents,
    });
    this.capacitorVoltages = solved.nextCapacitorVoltages;
    this.inductorCurrents = solved.nextInductorCurrents;

    for (let s = 1; s < subSteps; s++) {
      solved = solveCircuit(components, wires, definitionsById, mcuStates, {
        dtSec: Math.max(0.0005, subDtMs / 1000),
        timeMs: startTimeMs + subDtMs * (s + 1),
        capacitorVoltages: this.capacitorVoltages,
        inductorCurrents: this.inductorCurrents,
      });
      this.capacitorVoltages = solved.nextCapacitorVoltages;
      this.inductorCurrents = solved.nextInductorCurrents;
    }

    // 3. Drive Web Audio buzzer synthesizer
    let activeBuzzerFreq = 0;
    for (const st of Object.values(solved.componentStates)) {
      if (st.buzzerFreq && st.buzzerFreq > 0) {
        activeBuzzerFreq = st.buzzerFreq;
        break;
      }
    }
    audioEngine.updateTone(activeBuzzerFreq);

    // 4. Feed solved pin voltages back into MCU input pins (for digitalRead & analogRead)
    for (const comp of components) {
      const vm = this.vms.get(comp.id);
      const def = definitionsById[comp.definitionId];
      if (!vm || !def) continue;
      for (const pin of def.pins) {
        if (pin.gpio === undefined) continue;
        const v = solved.pinVoltages[`${comp.id}:${pin.id}`] ?? 0;
        vm.setPinVoltage(pin.gpio, v);
      }
    }

    return {
      running: true,
      paused: false,
      timeMs: this.timeMs,
      speed,
      pinVoltages: solved.pinVoltages,
      wireCurrents: solved.wireCurrents,
      componentStates: solved.componentStates,
      diagnostics: solved.diagnostics,
    };
  }

  public reset(): void {
    this.vms.clear();
    this.capacitorVoltages = {};
    this.inductorCurrents = {};
    this.timeMs = 0;
    audioEngine.stopTone();
  }
}
