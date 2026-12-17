import { describe, expect, it } from 'vitest';
import { ARDUINO_UNO_SPEC, ESP32_SPEC } from '../src/engine/mcu/boards';
import { McuVirtualMachine } from '../src/engine/mcu/interpreter';

describe('MCU Virtual Machine (Arduino Uno & ESP32)', () => {
  it('executes Arduino Uno Blink sketch with non-blocking delay and Serial output', () => {
    const logs: string[] = [];
    const code = `
      const int LED = 13;
      void setup() {
        pinMode(LED, OUTPUT);
        Serial.begin(9600);
        Serial.println("READY");
      }
      void loop() {
        digitalWrite(LED, HIGH);
        delay(500);
        digitalWrite(LED, LOW);
        delay(500);
      }
    `;

    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, code, (line) => logs.push(line));
    expect(vm.error).toBeNull();

    // t = 0: setup runs, loop sets HIGH and hits delay(500)
    vm.step(0);
    expect(logs).toContain('READY');
    expect(vm.hw.pinModes[13]).toBe('OUTPUT');
    expect(vm.hw.pinOutputs[13]).toBe(1);

    // t = 250: still waiting in delay(500)
    vm.step(250);
    expect(vm.hw.pinOutputs[13]).toBe(1);

    // t = 510: delay completes, sets LOW and hits second delay(500)
    vm.step(510);
    expect(vm.hw.pinOutputs[13]).toBe(0);

    // t = 1020: loops back and sets HIGH again
    vm.step(1020);
    expect(vm.hw.pinOutputs[13]).toBe(1);
  });

  it('executes ESP32 ADC analogRead + map + PWM analogWrite', () => {
    const logs: string[] = [];
    const code = `
      void setup() {
        pinMode(18, OUTPUT);
        pinMode(32, INPUT);
      }
      void loop() {
        int raw = analogRead(32);
        int pwm = map(raw, 0, 4095, 0, 255);
        analogWrite(18, pwm);
        Serial.println(pwm);
        delay(100);
      }
    `;
    const vm = new McuVirtualMachine(ESP32_SPEC, code, (line) => logs.push(line));
    expect(vm.error).toBeNull();

    // Feed half of 3.3V (1.65V) into GPIO32 -> ADC ~2048 -> PWM ~127
    vm.setPinVoltage(32, 1.65);
    vm.step(0);
    expect(vm.hw.pinOutputs[18]).toBeCloseTo(127 / 255, 1);
    expect(Number(logs[0])).toBeGreaterThanOrEqual(125);
    expect(Number(logs[0])).toBeLessThanOrEqual(129);
  });

  it('reports syntax errors with Polish message and line number', () => {
    const badCode = `
      void setup() {
        pinMode(13, OUTPUT)
      }
    `;
    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, badCode, () => {});
    expect(vm.error).not.toBeNull();
    expect(vm.error).toContain('Linia');
  });

  it('supports tone(), servo.write(), lcd.print() and live global variables inspection', () => {
    const code = `
      int angle = 90;
      void setup() {
        servo.attach(9);
        servo.write(angle);
        lcd.init();
        lcd.setCursor(0, 0);
        lcd.print("Hello LCD");
        tone(8, 1000);
      }
      void loop() {
        delay(500);
      }
    `;
    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, code, () => {});
    expect(vm.error).toBeNull();
    vm.step(0);

    expect(vm.hw.servoAngles[9]).toBe(90);
    expect(vm.hw.pinTones[8]).toBe(1000);
    expect(vm.hw.lcdLines[0].trim()).toBe('Hello LCD');
    expect(vm.getUserVariables()['angle']).toBe('90');
  });
  it('parses library object declarations, stdint types, casts and multi-declarations', () => {
    const code = `
      #include <Servo.h>
      #include <LiquidCrystal_I2C.h>
      Servo arm;
      LiquidCrystal_I2C display(0x27, 16, 2);
      const uint8_t SERVO_PIN = 9;
      int r = 1, g = 2, b;
      void setup() {
        arm.attach(SERVO_PIN);
        arm.write(120);
        display.init();
        display.setCursor(0, 1);
        display.print(3.5);
        float f = 3.7;
        b = (int)f + r + g;
      }
      void loop() {}
    `;
    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, code, () => {});
    expect(vm.error).toBeNull();
    vm.step(0);
    expect(vm.hw.servoAngles[9]).toBe(120);
    expect(vm.hw.lcdLines[1].trim()).toBe('3.50');
    expect(vm.getUserVariables()['b']).toBe('6');
  });

  it('follows C semantics: integer division, typed storage, Serial.print formatting, switch+continue', () => {
    const logs: string[] = [];
    const code = `
      void setup() {
        Serial.begin(9600);
        int q = 7 / 2;
        Serial.println(q);
        int m = 1;
        m <<= 4;
        m >>= 1;
        Serial.println(m);
        byte c = 250;
        c += 10;
        Serial.println(c);
        float v = 5;
        Serial.println(v / 2);
        Serial.println(3.14159, 3);
        Serial.println(255, HEX);
        char ch = 'A';
        Serial.println(ch);
        for (int i = 0; i < 3; i++) {
          switch (i) {
            case 1: continue;
            default: break;
          }
          Serial.println(i);
        }
      }
      void loop() {}
    `;
    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, code, (line) => logs.push(line));
    expect(vm.error).toBeNull();
    vm.step(0);
    expect(logs).toEqual(['3', '8', '4', '2.50', '3.142', 'FF', 'A', '0', '2']);
  });

  it('stops tone(pin, freq, duration) after the duration', () => {
    const vm = new McuVirtualMachine(ARDUINO_UNO_SPEC, 'void setup(){ tone(8, 440, 100); } void loop(){ delay(50); }', () => {});
    vm.step(0);
    expect(vm.hw.pinTones[8]).toBe(440);
    vm.step(150);
    expect(vm.hw.pinTones[8]).toBe(0);
  });
});
