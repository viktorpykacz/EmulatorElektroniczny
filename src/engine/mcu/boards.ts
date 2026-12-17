export interface McuBoardSpec {
  id: 'mcu_arduino_uno' | 'mcu_esp32';
  name: string;
  logicVoltage: number;
  adcMax: number;
  /** Width of `int` / `unsigned int`: 16 on AVR (Uno), 32 on ESP32. */
  intBits: 16 | 32;
  builtInLedPin: number;
  pinAliases: Record<string, number>;
  gpioToPinId: Record<number, string>;
  gndPinIds: string[];
  powerPins: { pinId: string; voltage: number }[];
}

export const ARDUINO_UNO_SPEC: McuBoardSpec = {
  id: 'mcu_arduino_uno',
  name: 'Arduino Uno',
  logicVoltage: 5.0,
  adcMax: 1023,
  intBits: 16,
  builtInLedPin: 13,
  pinAliases: {
    LED_BUILTIN: 13,
    A0: 14,
    A1: 15,
    A2: 16,
    A3: 17,
    A4: 18,
    A5: 19,
    D2: 2,
    D3: 3,
    D4: 4,
    D5: 5,
    D6: 6,
    D7: 7,
    D8: 8,
    D9: 9,
    D10: 10,
    D11: 11,
    D12: 12,
    D13: 13,
  },
  gpioToPinId: {
    2: 'D2',
    3: 'D3',
    4: 'D4',
    5: 'D5',
    6: 'D6',
    7: 'D7',
    8: 'D8',
    9: 'D9',
    10: 'D10',
    11: 'D11',
    12: 'D12',
    13: 'D13',
    14: 'A0',
    15: 'A1',
    16: 'A2',
    17: 'A3',
    18: 'A4',
    19: 'A5',
  },
  gndPinIds: ['GND1', 'GND2'],
  powerPins: [
    { pinId: '5V', voltage: 5.0 },
    { pinId: '3V3', voltage: 3.3 },
  ],
};

export const ESP32_SPEC: McuBoardSpec = {
  id: 'mcu_esp32',
  name: 'ESP32 DevKit V1',
  logicVoltage: 3.3,
  intBits: 32,
  adcMax: 4095,
  builtInLedPin: 2,
  pinAliases: {
    LED_BUILTIN: 2,
    GPIO2: 2,
    GPIO4: 4,
    GPIO5: 5,
    GPIO12: 12,
    GPIO13: 13,
    GPIO14: 14,
    GPIO15: 15,
    GPIO18: 18,
    GPIO19: 19,
    GPIO21: 21,
    GPIO22: 22,
    GPIO23: 23,
    GPIO25: 25,
    GPIO26: 26,
    GPIO27: 27,
    GPIO32: 32,
    GPIO33: 33,
    GPIO34: 34,
  },
  gpioToPinId: {
    2: 'GPIO2',
    4: 'GPIO4',
    5: 'GPIO5',
    12: 'GPIO12',
    13: 'GPIO13',
    14: 'GPIO14',
    15: 'GPIO15',
    18: 'GPIO18',
    19: 'GPIO19',
    21: 'GPIO21',
    22: 'GPIO22',
    23: 'GPIO23',
    25: 'GPIO25',
    26: 'GPIO26',
    27: 'GPIO27',
    32: 'GPIO32',
    33: 'GPIO33',
    34: 'GPIO34',
  },
  gndPinIds: ['GND1', 'GND2'],
  powerPins: [
    { pinId: '3V3', voltage: 3.3 },
    { pinId: 'VIN', voltage: 5.0 },
  ],
};

export function getBoardSpec(modelType: string): McuBoardSpec | null {
  if (modelType === 'mcu_arduino_uno') return ARDUINO_UNO_SPEC;
  if (modelType === 'mcu_esp32') return ESP32_SPEC;
  return null;
}
