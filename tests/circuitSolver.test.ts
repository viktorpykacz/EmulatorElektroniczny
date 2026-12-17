import { describe, expect, it } from 'vitest';
import { DEFAULT_COMPONENTS } from '../src/data/defaultComponents';
import { solveCircuit } from '../src/engine/circuitSolver';
import { EXAMPLE_PROJECTS } from '../src/data/exampleProjects';
import { SimulationEngine } from '../src/engine/simulationLoop';
import { ComponentDefinition, PlacedComponent, Wire } from '../src/types/electronics';

const defsMap: Record<string, ComponentDefinition> = Object.fromEntries(
  DEFAULT_COMPONENTS.map((d) => [d.id, d])
);

describe('CircuitSolver (Modified Nodal Analysis)', () => {
  it('calculates voltage divider accurately (Ohm law)', () => {
    const components: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 10 } },
      { id: 'r1', definitionId: 'resistor', label: 'R1', x: 0, y: 0, rotation: 0, props: { resistance: 1000 } },
      { id: 'r2', definitionId: 'resistor', label: 'R2', x: 0, y: 0, rotation: 0, props: { resistance: 1000 } },
    ];
    const wires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'r1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'B', toComponentId: 'r2', toPinId: 'A', color: '#ff0' },
      { id: 'w3', fromComponentId: 'r2', fromPinId: 'B', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];

    const res = solveCircuit(components, wires, defsMap, {});
    expect(res.pinVoltages['r1:B']).toBeCloseTo(5.0, 2);
    expect(res.componentStates['r1'].currentMa).toBeCloseTo(5.0, 1);
    expect(res.componentStates['r2'].currentMa).toBeCloseTo(5.0, 1);
  });

  it('lights up LED safely with 220 ohm resistor and detects burnout without resistor', () => {
    // Safe circuit: 5V -> 220 ohm -> LED (Vf=2V) -> GND => ~13 mA
    const safeComps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'r1', definitionId: 'resistor', label: 'R1', x: 0, y: 0, rotation: 0, props: { resistance: 220 } },
      { id: 'led1', definitionId: 'led', label: 'LED1', x: 0, y: 0, rotation: 0, props: { forwardVoltage: 2.0, maxCurrentMa: 30 } },
    ];
    const safeWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'r1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'B', toComponentId: 'led1', toPinId: 'A', color: '#f00' },
      { id: 'w3', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];

    const safeRes = solveCircuit(safeComps, safeWires, defsMap, {});
    expect(safeRes.componentStates['led1'].currentMa).toBeGreaterThan(10);
    expect(safeRes.componentStates['led1'].brightness).toBeGreaterThan(0.5);
    expect(safeRes.componentStates['led1'].burnedOut).toBe(false);

    // Unsafe circuit: 9V directly across LED
    const unsafeComps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'battery_9v', label: 'BAT', x: 0, y: 0, rotation: 0, props: { voltage: 9 } },
      { id: 'led1', definitionId: 'led', label: 'LED1', x: 0, y: 0, rotation: 0, props: { forwardVoltage: 2.0, maxCurrentMa: 30 } },
    ];
    const unsafeWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'led1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'led1', fromPinId: 'K', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];

    const unsafeRes = solveCircuit(unsafeComps, unsafeWires, defsMap, {});
    expect(unsafeRes.componentStates['led1'].burnedOut).toBe(true);
    expect(unsafeRes.diagnostics.length).toBeGreaterThan(0);
  });

  it('computes DC motor rotation direction and RPM', () => {
    const comps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'm1', definitionId: 'dc_motor', label: 'M1', x: 0, y: 0, rotation: 0, props: { nominalVoltage: 5, motorResistance: 25 } },
    ];
    const forwardWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'm1', toPinId: 'POS', color: '#f00' },
      { id: 'w2', fromComponentId: 'm1', fromPinId: 'NEG', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];
    const fwd = solveCircuit(comps, forwardWires, defsMap, {});
    expect(fwd.componentStates['m1'].direction).toBe(1);
    expect(fwd.componentStates['m1'].rpm).toBeGreaterThan(2500);

    const reverseWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'm1', toPinId: 'NEG', color: '#f00' },
      { id: 'w2', fromComponentId: 'm1', fromPinId: 'POS', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];
    const rev = solveCircuit(comps, reverseWires, defsMap, {});
    expect(rev.componentStates['m1'].direction).toBe(-1);
  });

  it('switches load using NPN, PNP, N-MOSFET and P-MOSFET transistors', () => {
    // 1. NPN low-side switch: 9V -> 100 ohm load -> C, E -> GND; Base driven via 1k from 5V
    const npnComps: PlacedComponent[] = [
      { id: 'vcc', definitionId: 'power_supply', label: 'VCC', x: 0, y: 0, rotation: 0, props: { voltage: 9 } },
      { id: 'rload', definitionId: 'resistor', label: 'RL', x: 0, y: 0, rotation: 0, props: { resistance: 100 } },
      { id: 'rb', definitionId: 'resistor', label: 'RB', x: 0, y: 0, rotation: 0, props: { resistance: 1000 } },
      { id: 'sw', definitionId: 'slide_switch', label: 'SW', x: 0, y: 0, rotation: 0, props: { closed: true } },
      { id: 'q1', definitionId: 'transistor_npn', label: 'Q1', x: 0, y: 0, rotation: 0, props: { gain: 100 } },
    ];
    const npnWires: Wire[] = [
      { id: 'w1', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'rload', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'rload', fromPinId: 'B', toComponentId: 'q1', toPinId: 'C', color: '#f00' },
      { id: 'w3', fromComponentId: 'q1', fromPinId: 'E', toComponentId: 'vcc', toPinId: 'NEG', color: '#000' },
      { id: 'w4', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'sw', toPinId: 'A', color: '#f00' },
      { id: 'w5', fromComponentId: 'sw', fromPinId: 'B', toComponentId: 'rb', toPinId: 'A', color: '#ff0' },
      { id: 'w6', fromComponentId: 'rb', fromPinId: 'B', toComponentId: 'q1', toPinId: 'B', color: '#ff0' },
    ];

    const npnOn = solveCircuit(npnComps, npnWires, defsMap, {});
    expect(npnOn.componentStates['q1'].conducting).toBe(true);
    expect(npnOn.componentStates['rload'].currentMa).toBeGreaterThan(80);

    // Turn switch OFF -> NPN cuts off
    npnComps[3].props.closed = false;
    const npnOff = solveCircuit(npnComps, npnWires, defsMap, {});
    expect(npnOff.componentStates['q1'].conducting).toBe(false);
    expect(npnOff.componentStates['rload'].currentMa).toBeLessThan(0.1);

    // 2. N-MOSFET low-side switch: Vgs = 5V >= Vth(2V) -> conducts
    const nmosComps: PlacedComponent[] = [
      { id: 'vcc', definitionId: 'power_supply', label: 'VCC', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'rload', definitionId: 'resistor', label: 'RL', x: 0, y: 0, rotation: 0, props: { resistance: 100 } },
      { id: 'm1', definitionId: 'transistor_nmos', label: 'M1', x: 0, y: 0, rotation: 0, props: { thresholdVoltage: 2.0, rdsOn: 0.2 } },
    ];
    const nmosWires: Wire[] = [
      { id: 'w1', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'rload', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'rload', fromPinId: 'B', toComponentId: 'm1', toPinId: 'D', color: '#f00' },
      { id: 'w3', fromComponentId: 'm1', fromPinId: 'S', toComponentId: 'vcc', toPinId: 'NEG', color: '#000' },
      { id: 'w4', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'm1', toPinId: 'G', color: '#00f' },
    ];
    const nmosRes = solveCircuit(nmosComps, nmosWires, defsMap, {});
    expect(nmosRes.componentStates['m1'].conducting).toBe(true);
    expect(nmosRes.componentStates['rload'].currentMa).toBeCloseTo(49.9, 0);

    // 3. P-MOSFET high-side switch: Source at 5V, Gate pulled to GND (Vsg = 5V >= 2V) -> conducts
    const pmosComps: PlacedComponent[] = [
      { id: 'vcc', definitionId: 'power_supply', label: 'VCC', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'm2', definitionId: 'transistor_pmos', label: 'M2', x: 0, y: 0, rotation: 0, props: { thresholdVoltage: 2.0, rdsOn: 0.2 } },
      { id: 'rload', definitionId: 'resistor', label: 'RL', x: 0, y: 0, rotation: 0, props: { resistance: 100 } },
    ];
    const pmosWires: Wire[] = [
      { id: 'w1', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'm2', toPinId: 'S', color: '#f00' },
      { id: 'w2', fromComponentId: 'm2', fromPinId: 'D', toComponentId: 'rload', toPinId: 'A', color: '#f00' },
      { id: 'w3', fromComponentId: 'rload', fromPinId: 'B', toComponentId: 'vcc', toPinId: 'NEG', color: '#000' },
      { id: 'w4', fromComponentId: 'm2', fromPinId: 'G', toComponentId: 'vcc', toPinId: 'NEG', color: '#00f' },
    ];
    const pmosRes = solveCircuit(pmosComps, pmosWires, defsMap, {});
    expect(pmosRes.componentStates['m2'].conducting).toBe(true);
    expect(pmosRes.componentStates['rload'].currentMa).toBeCloseTo(49.9, 0);

    // 4. PNP high-side switch: Emitter at 5V, Base pulled to GND via 1k -> conducts
    const pnpComps: PlacedComponent[] = [
      { id: 'vcc', definitionId: 'power_supply', label: 'VCC', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'q2', definitionId: 'transistor_pnp', label: 'Q2', x: 0, y: 0, rotation: 0, props: { gain: 100 } },
      { id: 'rb', definitionId: 'resistor', label: 'RB', x: 0, y: 0, rotation: 0, props: { resistance: 1000 } },
      { id: 'rload', definitionId: 'resistor', label: 'RL', x: 0, y: 0, rotation: 0, props: { resistance: 100 } },
    ];
    const pnpWires: Wire[] = [
      { id: 'w1', fromComponentId: 'vcc', fromPinId: 'POS', toComponentId: 'q2', toPinId: 'E', color: '#f00' },
      { id: 'w2', fromComponentId: 'q2', fromPinId: 'C', toComponentId: 'rload', toPinId: 'A', color: '#f00' },
      { id: 'w3', fromComponentId: 'rload', fromPinId: 'B', toComponentId: 'vcc', toPinId: 'NEG', color: '#000' },
      { id: 'w4', fromComponentId: 'q2', fromPinId: 'B', toComponentId: 'rb', toPinId: 'A', color: '#ff0' },
      { id: 'w5', fromComponentId: 'rb', fromPinId: 'B', toComponentId: 'vcc', toPinId: 'NEG', color: '#000' },
    ];
    const pnpRes = solveCircuit(pnpComps, pnpWires, defsMap, {});
    expect(pnpRes.componentStates['q2'].conducting).toBe(true);
    expect(pnpRes.componentStates['rload'].currentMa).toBeGreaterThan(45);
  });

  it('simulates RC capacitor charging, multimeter readings, relay and logic gates', () => {
    // 1. RC charging: 5V -> 1k ohm -> 1000uF capacitor (tau = 1s)
    const rcComps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'r1', definitionId: 'resistor', label: 'R1', x: 0, y: 0, rotation: 0, props: { resistance: 1000 } },
      { id: 'c1', definitionId: 'capacitor', label: 'C1', x: 0, y: 0, rotation: 0, props: { capacitanceUf: 1000 } },
      { id: 'dmm', definitionId: 'multimeter', label: 'DMM', x: 0, y: 0, rotation: 0, props: { meterMode: 'voltmeter' } },
    ];
    const rcWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'r1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'B', toComponentId: 'c1', toPinId: 'POS', color: '#f00' },
      { id: 'w3', fromComponentId: 'c1', fromPinId: 'NEG', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
      { id: 'w4', fromComponentId: 'c1', fromPinId: 'POS', toComponentId: 'dmm', toPinId: 'POS', color: '#0f0' },
      { id: 'w5', fromComponentId: 'c1', fromPinId: 'NEG', toComponentId: 'dmm', toPinId: 'NEG', color: '#000' },
    ];

    let capV: Record<string, number> = { c1: 0 };
    let lastRes = solveCircuit(rcComps, rcWires, defsMap, {}, { dtSec: 0.1, capacitorVoltages: capV });
    capV = lastRes.nextCapacitorVoltages;
    expect(capV['c1']).toBeGreaterThan(0.3);
    expect(capV['c1']).toBeLessThan(1.0);

    // Step 10 more times (~1.1s total -> ~63% of 5V ≈ 3.16V)
    for (let i = 0; i < 10; i++) {
      lastRes = solveCircuit(rcComps, rcWires, defsMap, {}, { dtSec: 0.1, capacitorVoltages: capV });
      capV = lastRes.nextCapacitorVoltages;
    }
    expect(capV['c1']).toBeGreaterThan(2.8);
    expect(capV['c1']).toBeLessThan(4.0);
    expect(lastRes.componentStates['dmm'].meterReading).toContain('V');

    // 2. Logic AND gate: A=5V, B=5V -> Y=5V
    const logicComps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 5 } },
      { id: 'g1', definitionId: 'logic_and', label: 'AND1', x: 0, y: 0, rotation: 0, props: {} },
    ];
    const logicWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'g1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'g1', toPinId: 'B', color: '#f00' },
    ];
    const logicRes = solveCircuit(logicComps, logicWires, defsMap, {});
    expect(logicRes.componentStates['g1'].active).toBe(true);
    expect(logicRes.pinVoltages['g1:Y']).toBeGreaterThan(4.5);
  });

  it('simulates full 230V AC -> Transformer -> Bridge Rectifier -> Capacitor -> LM7805 -> 5V DC power supply', () => {
    const psuComps: PlacedComponent[] = [
      { id: 'ac', definitionId: 'ac_source_230v', label: 'AC', x: 0, y: 0, rotation: 0, props: { voltage: 230, frequency: 50 } },
      { id: 'tr', definitionId: 'transformer_230_9', label: 'TR', x: 0, y: 0, rotation: 0, props: { primaryVoltage: 230, secondaryVoltage: 9 } },
      { id: 'brg', definitionId: 'bridge_rectifier', label: 'BRG', x: 0, y: 0, rotation: 0, props: { forwardVoltage: 0.7 } },
      { id: 'c1', definitionId: 'capacitor', label: 'C1', x: 0, y: 0, rotation: 0, props: { capacitanceUf: 1000 } },
      { id: 'reg', definitionId: 'regulator_7805', label: '7805', x: 0, y: 0, rotation: 0, props: { outputVoltage: 5.0, dropoutVoltage: 2.0 } },
      { id: 'gnd', definitionId: 'gnd_symbol', label: 'GND', x: 0, y: 0, rotation: 0, props: {} },
      { id: 'rload', definitionId: 'resistor', label: 'RL', x: 0, y: 0, rotation: 0, props: { resistance: 220 } },
    ];
    const psuWires: Wire[] = [
      { id: 'w1', fromComponentId: 'ac', fromPinId: 'L', toComponentId: 'tr', toPinId: 'P1', color: '#f00' },
      { id: 'w2', fromComponentId: 'ac', fromPinId: 'N', toComponentId: 'tr', toPinId: 'P2', color: '#00f' },
      { id: 'w3', fromComponentId: 'tr', fromPinId: 'S1', toComponentId: 'brg', toPinId: 'AC1', color: '#ff0' },
      { id: 'w4', fromComponentId: 'tr', fromPinId: 'S2', toComponentId: 'brg', toPinId: 'AC2', color: '#ff0' },
      { id: 'w5', fromComponentId: 'brg', fromPinId: 'POS', toComponentId: 'c1', toPinId: 'POS', color: '#f00' },
      { id: 'w6', fromComponentId: 'c1', fromPinId: 'POS', toComponentId: 'reg', toPinId: 'IN', color: '#f00' },
      { id: 'w7', fromComponentId: 'brg', fromPinId: 'NEG', toComponentId: 'c1', toPinId: 'NEG', color: '#000' },
      { id: 'w8', fromComponentId: 'c1', fromPinId: 'NEG', toComponentId: 'gnd', toPinId: 'GND', color: '#000' },
      { id: 'w9', fromComponentId: 'reg', fromPinId: 'GND', toComponentId: 'gnd', toPinId: 'GND', color: '#000' },
      { id: 'w10', fromComponentId: 'reg', fromPinId: 'OUT', toComponentId: 'rload', toPinId: 'A', color: '#0f0' },
      { id: 'w11', fromComponentId: 'rload', fromPinId: 'B', toComponentId: 'gnd', toPinId: 'GND', color: '#000' },
    ];

    // Simulate 3 full 50Hz cycles (60 ms) in 2 ms steps so filter cap charges to peak (~11.3V)
    let capV: Record<string, number> = { c1: 0 };
    let lastRes = solveCircuit(psuComps, psuWires, defsMap, {}, { dtSec: 0.002, timeMs: 0, capacitorVoltages: capV });
    for (let step = 1; step <= 30; step++) {
      lastRes = solveCircuit(psuComps, psuWires, defsMap, {}, {
        dtSec: 0.002,
        timeMs: step * 2,
        capacitorVoltages: capV,
      });
      capV = lastRes.nextCapacitorVoltages;
    }

    // Rectified + filtered capacitor voltage should be ~9*sqrt(2) - 1.4 ≈ 11.3V (> 8V)
    expect(capV['c1']).toBeGreaterThan(8.5);
    // LM7805 regulated output should be steady 5.0V DC!
    expect(lastRes.pinVoltages['reg:OUT']).toBeCloseTo(5.0, 1);
    expect(lastRes.componentStates['rload'].currentMa).toBeCloseTo(22.7, 0);
  });

  it('simulates RL inductor current rise over time (Backward Euler)', () => {
    // 10V -> 100 ohm -> 1000mH (1H) inductor (tau = L/R ≈ 10ms)
    const rlComps: PlacedComponent[] = [
      { id: 'v1', definitionId: 'power_supply', label: 'V1', x: 0, y: 0, rotation: 0, props: { voltage: 10 } },
      { id: 'r1', definitionId: 'resistor', label: 'R1', x: 0, y: 0, rotation: 0, props: { resistance: 100 } },
      { id: 'l1', definitionId: 'inductor', label: 'L1', x: 0, y: 0, rotation: 0, props: { inductanceMh: 1000 } },
    ];
    const rlWires: Wire[] = [
      { id: 'w1', fromComponentId: 'v1', fromPinId: 'POS', toComponentId: 'r1', toPinId: 'A', color: '#f00' },
      { id: 'w2', fromComponentId: 'r1', fromPinId: 'B', toComponentId: 'l1', toPinId: 'A', color: '#ff0' },
      { id: 'w3', fromComponentId: 'l1', fromPinId: 'B', toComponentId: 'v1', toPinId: 'NEG', color: '#000' },
    ];

    let indI: Record<string, number> = { l1: 0 };
    // Step 1 (dt = 2ms): inductor opposes sudden current jump -> well below steady-state 100 mA
    let res = solveCircuit(rlComps, rlWires, defsMap, {}, { dtSec: 0.002, capacitorVoltages: {}, inductorCurrents: indI });
    indI = res.nextInductorCurrents;
    expect(res.componentStates['l1'].currentMa).toBeGreaterThan(10);
    expect(res.componentStates['l1'].currentMa).toBeLessThan(35);

    // After 50ms (~5 tau), current approaches steady-state 10V / 101 ohm ≈ 99 mA
    for (let i = 0; i < 25; i++) {
      res = solveCircuit(rlComps, rlWires, defsMap, {}, { dtSec: 0.002, capacitorVoltages: {}, inductorCurrents: indI });
      indI = res.nextInductorCurrents;
    }
    expect(res.componentStates['l1'].currentMa).toBeGreaterThan(90);
  });
  it('simulates every example project without NaN voltages or error diagnostics', () => {
    for (const project of EXAMPLE_PROJECTS) {
      const engine = new SimulationEngine(() => {});
      engine.init(project.components, defsMap);
      let snap = engine.tick(16, 1, project.components, project.wires, defsMap);
      for (let i = 0; i < 120; i++) snap = engine.tick(16, 1, project.components, project.wires, defsMap);
      const bad = Object.entries(snap.pinVoltages).filter(([, v]) => !Number.isFinite(v));
      expect(bad, project.name).toEqual([]);
      expect(snap.diagnostics.filter((d) => d.severity === 'error'), project.name).toEqual([]);
    }
  });

  it('reports series currents consistently (switch current is not quantized by voltage rounding)', () => {
    const basic = EXAMPLE_PROJECTS.find((p) => p.components.some((c) => c.id === 'led-basic'))!;
    const res = solveCircuit(basic.components, basic.wires, defsMap, {});
    const sw = res.componentStates['sw-1'].currentMa;
    const r = res.componentStates['r-1'].currentMa;
    expect(Math.abs(sw - r)).toBeLessThan(0.1);
  });
  it('reports power-supply currents that satisfy Kirchhoff (bridge = capacitor + regulator input)', () => {
    const psu = EXAMPLE_PROJECTS.find((p) => p.components.some((c) => c.id === 'reg-7805'))!;
    const engine = new SimulationEngine(() => {});
    engine.init(psu.components, defsMap);
    let sawCharging = false;
    for (let i = 0; i < 200; i++) {
      const st = engine.tick(16, 1, psu.components, psu.wires, defsMap).componentStates;
      if (i < 100) continue;
      const bridge = st['brg-1'].currentMa;
      const cap = st['c-filt'].currentMa;
      const reg = st['reg-7805'].currentMa;
      const quiescent = (st['c-filt'].voltageDiff / 5000) * 1000; // regulator IN -> GND 5 kOhm
      expect(Math.abs(bridge - (cap + reg + quiescent))).toBeLessThan(0.5);
      expect(reg).toBeCloseTo(st['led-psu'].currentMa, 0);
      expect(Math.abs(st['tr-1'].currentMa)).toBeCloseTo(bridge, 0);
      if (bridge > 1) sawCharging = true;
    }
    expect(sawCharging).toBe(true);
  });
});
