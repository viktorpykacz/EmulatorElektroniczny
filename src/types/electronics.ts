export type ComponentCategory =
  | 'microcontrollers'
  | 'power'
  | 'passive'
  | 'transistors'
  | 'logic'
  | 'indicators'
  | 'actuators'
  | 'inputs'
  | 'instruments'
  | 'custom';

export const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  microcontrollers: 'Mikrokontrolery',
  power: 'Zasilanie',
  passive: 'Pasywne',
  transistors: 'Tranzystory',
  logic: 'Bramki logiczne',
  indicators: 'Diody i wyświetlacze',
  actuators: 'Aktuatory',
  inputs: 'Wejścia i czujniki',
  instruments: 'Przyrządy pomiarowe',
  custom: 'Własne',
};

export type PinType = 'power' | 'ground' | 'digital' | 'analog' | 'passive' | 'anode' | 'cathode';

export type PinSide = 'top' | 'bottom' | 'left' | 'right';

export interface PinDefinition {
  id: string;
  name: string;
  type: PinType;
  x: number;
  y: number;
  side?: PinSide;
  pwm?: boolean;
  adc?: boolean;
  gpio?: number;
  voltage?: number;
}

export type ElectricalModelType =
  | 'mcu_arduino_uno'
  | 'mcu_esp32'
  | 'voltage_source'
  | 'ac_source'
  | 'transformer'
  | 'bridge_rectifier'
  | 'zener_diode'
  | 'voltage_regulator'
  | 'ground'
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'potentiometer'
  | 'transistor_npn'
  | 'transistor_pnp'
  | 'transistor_nmos'
  | 'transistor_pmos'
  | 'logic_and'
  | 'logic_or'
  | 'logic_not'
  | 'logic_nand'
  | 'logic_xor'
  | 'led'
  | 'rgb_led'
  | 'seven_segment'
  | 'lcd_16x2'
  | 'dc_motor'
  | 'servo'
  | 'relay'
  | 'pushbutton'
  | 'switch'
  | 'buzzer'
  | 'analog_sensor'
  | 'multimeter'
  | 'passive_custom';

export const MODEL_TYPE_LABELS: Record<ElectricalModelType, string> = {
  mcu_arduino_uno: 'Mikrokontroler Arduino Uno',
  mcu_esp32: 'Mikrokontroler ESP32',
  voltage_source: 'Źródło napięcia DC',
  ac_source: 'Źródło napięcia przemiennego AC',
  transformer: 'Transformator (obniżający/podwyższający)',
  bridge_rectifier: 'Mostek prostowniczy Graetza',
  zener_diode: 'Dioda Zenera',
  voltage_regulator: 'Stabilizator napięcia (7805 / 3.3V / 12V)',
  ground: 'Masa (GND)',
  resistor: 'Rezystor / obciążenie rezystancyjne',
  capacitor: 'Kondensator (fizyka ładowania RC)',
  inductor: 'Cewka / Dławik (fizyka RL)',
  diode: 'Dioda prostownicza (1N4007)',
  potentiometer: 'Potencjometr (dzielnik napięcia)',
  transistor_npn: 'Tranzystor bipolarny NPN (BJT)',
  transistor_pnp: 'Tranzystor bipolarny PNP (BJT)',
  transistor_nmos: 'Tranzystor polowy N-MOSFET',
  transistor_pmos: 'Tranzystor polowy P-MOSFET',
  logic_and: 'Bramka logiczna AND',
  logic_or: 'Bramka logiczna OR',
  logic_not: 'Bramka logiczna NOT (inwerter)',
  logic_nand: 'Bramka logiczna NAND',
  logic_xor: 'Bramka logiczna XOR',
  led: 'Dioda LED / wskaźnik świetlny',
  rgb_led: 'Dioda RGB (3 kanały)',
  seven_segment: 'Wyświetlacz 7-segmentowy',
  lcd_16x2: 'Wyświetlacz LCD 16×2 (I2C)',
  dc_motor: 'Silnik DC / aktuator obrotowy',
  servo: 'Serwomechanizm (SG90 0°–180°)',
  relay: 'Przekaźnik elektromagnetyczny 5V',
  pushbutton: 'Przycisk chwilowy',
  switch: 'Przełącznik dwustanowy',
  buzzer: 'Brzęczyk (Buzzer)',
  analog_sensor: 'Czujnik analogowy (suwak)',
  multimeter: 'Multimetr cyfrowy (V / mA)',
  passive_custom: 'Element pasywny / blok opisowy',
};

export interface ComponentProperties {
  voltage?: number;
  resistance?: number;
  capacitanceUf?: number; // microfarads for capacitor
  inductanceMh?: number; // millihenries for inductor
  forwardVoltage?: number;
  maxCurrentMa?: number;
  ledColor?: string;
  nominalVoltage?: number;
  motorResistance?: number;
  position?: number; // 0..1 for potentiometer
  closed?: boolean; // for switch / pushbutton
  sensorValue?: number; // 0..1 for analog sensor
  frequency?: number; // Hz for buzzer
  gain?: number; // hFE for BJT transistors
  thresholdVoltage?: number; // Vth for MOSFET transistors
  rdsOn?: number; // Rds(on) in ohms for MOSFET
  meterMode?: 'voltmeter' | 'ammeter'; // for multimeter
  primaryVoltage?: number; // transformer nominal primary Vrms
  secondaryVoltage?: number; // transformer nominal secondary Vrms
  outputVoltage?: number; // linear voltage regulator target Vout
  dropoutVoltage?: number; // linear voltage regulator dropout V
  zenerVoltage?: number; // Zener breakdown voltage V
}

export interface ComponentDefinition {
  id: string;
  name: string;
  shortName?: string;
  category: ComponentCategory;
  description: string;
  builtIn: boolean;
  width: number;
  height: number;
  color: string;
  modelType: ElectricalModelType;
  pins: PinDefinition[];
  defaultProps: ComponentProperties;
  defaultCode?: string;
}

export interface PlacedComponent {
  id: string;
  definitionId: string;
  label: string;
  x: number;
  y: number;
  rotation: number; // 0, 90, 180, 270
  props: ComponentProperties;
  code?: string;
}

export interface Wire {
  id: string;
  fromComponentId: string;
  fromPinId: string;
  toComponentId: string;
  toPinId: string;
  color: string;
}

export interface CircuitProject {
  id: string;
  name: string;
  version: number;
  components: PlacedComponent[];
  wires: Wire[];
}

export interface SimulationDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  componentId?: string;
}

export interface ComponentSimState {
  voltageDiff: number;
  currentMa: number;
  powerMw: number;
  brightness?: number; // 0..1 for LED
  burnedOut?: boolean;
  rpm?: number;
  direction?: number; // -1, 0, 1
  active?: boolean;
  conducting?: boolean;
  controlVoltage?: number; // Vbe / Veb / Vgs / Vsg for transistors
  rgbColor?: { r: number; g: number; b: number };
  servoAngle?: number; // 0..180 deg
  segments?: Record<string, boolean>; // a..g for 7-segment
  lcdLines?: [string, string];
  relayEnergized?: boolean;
  meterReading?: string;
  buzzerFreq?: number;
  pinVoltages: Record<string, number>;
  mcuPinModes?: Record<string, string>;
  mcuPinOutputs?: Record<string, number>;
  mcuBuiltInLed?: boolean;
  mcuError?: string | null;
  mcuVariables?: Record<string, string>;
}

export interface OscilloscopeProbe {
  id: string;
  componentId: string;
  pinId: string;
  label: string;
  color: string;
}

export interface OscilloscopeSample {
  timeMs: number;
  values: Record<string, number>; // probeId -> voltage
}

export interface SerialLogEntry {
  id: string;
  componentId: string;
  componentLabel: string;
  timeMs: number;
  text: string;
}

export interface SimulationSnapshot {
  running: boolean;
  paused: boolean;
  timeMs: number;
  speed: number;
  pinVoltages: Record<string, number>; // key: `${componentId}:${pinId}`
  wireCurrents: Record<string, number>; // mA
  componentStates: Record<string, ComponentSimState>;
  diagnostics: SimulationDiagnostic[];
}

export type AppView = 'designer' | 'code' | 'library';

export interface ElectronAPI {
  saveProject: (content: string, defaultName?: string) => Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  openProject: () => Promise<{ canceled: boolean; filePath?: string; content?: string; error?: string }>;
  loadCustomLibrary: () => Promise<{ ok: boolean; content: string; error?: string }>;
  saveCustomLibrary: (content: string) => Promise<{ ok: boolean; error?: string }>;
  exportLibrary: (content: string) => Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  importLibrary: () => Promise<{ canceled: boolean; content?: string; error?: string }>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
