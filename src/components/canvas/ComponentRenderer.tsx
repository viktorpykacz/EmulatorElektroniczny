import React from 'react';
import {
  ComponentDefinition,
  ComponentSimState,
  PinDefinition,
  PlacedComponent,
} from '../../types/electronics';

interface ComponentRendererProps {
  component: PlacedComponent;
  definition: ComponentDefinition;
  selected: boolean;
  simRunning: boolean;
  simTimeMs: number;
  showPinVoltages?: boolean;
  simState?: ComponentSimState;
  onMouseDown: (e: React.MouseEvent) => void;
  onPinClick: (e: React.MouseEvent, pin: PinDefinition) => void;
  onToggleInteractive?: () => void;
}

function formatResistance(r: number): string {
  if (r >= 1_000_000) return `${(r / 1_000_000).toFixed(1)}MΩ`;
  if (r >= 1_000) return `${(r / 1_000).toFixed(r % 1000 === 0 ? 0 : 1)}kΩ`;
  return `${r}Ω`;
}

function getPinColor(type: PinDefinition['type']): string {
  switch (type) {
    case 'power':
    case 'anode':
      return '#ef4444';
    case 'ground':
    case 'cathode':
      return '#64748b';
    case 'analog':
      return '#a855f7';
    case 'digital':
      return '#38bdf8';
    default:
      return '#f59e0b';
  }
}

export const ComponentRenderer: React.FC<ComponentRendererProps> = ({
  component,
  definition,
  selected,
  simRunning,
  simTimeMs,
  showPinVoltages,
  simState,
  onMouseDown,
  onPinClick,
  onToggleInteractive,
}) => {
  const { width, height, modelType } = definition;
  const props = { ...definition.defaultProps, ...component.props };
  const cx = width / 2;
  const cy = height / 2;

  const renderBody = () => {
    switch (modelType) {
      case 'mcu_arduino_uno':
        return (
          <g>
            <rect
              x={0}
              y={6}
              width={width}
              height={height - 12}
              rx={8}
              fill="#0e7490"
              stroke={selected ? '#60a5fa' : '#155e75'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            {/* USB Port */}
            <rect x={-4} y={34} width={24} height={32} rx={3} fill="#94a3b8" stroke="#475569" />
            {/* Barrel Jack */}
            <rect x={-4} y={100} width={22} height={24} rx={2} fill="#1e293b" stroke="#0f172a" />
            {/* ATmega328P Chip */}
            <rect x={85} y={78} width={110} height={34} rx={3} fill="#111827" stroke="#374151" />
            <text x={140} y={99} textAnchor="middle" fill="#9ca3af" fontSize={9} fontFamily="monospace">
              ATmega328P
            </text>
            {/* Title */}
            <text x={125} y={48} textAnchor="middle" fill="#ecfeff" fontSize={13} fontWeight="bold">
              ARDUINO UNO
            </text>
            {/* Power LED */}
            <circle cx={52} cy={46} r={4} fill={simRunning ? '#22c55e' : '#14532d'} />
            <text x={52} y={59} textAnchor="middle" fill="#cbd5e1" fontSize={7}>
              ON
            </text>
            {/* Built-in LED (Pin 13) */}
            {simRunning && simState?.mcuBuiltInLed && (
              <circle cx={70} cy={46} r={9} fill="#f59e0b" opacity={0.4} />
            )}
            <circle
              cx={70}
              cy={46}
              r={4}
              fill={simRunning && simState?.mcuBuiltInLed ? '#fbbf24' : '#78350f'}
            />
            <text x={70} y={59} textAnchor="middle" fill="#cbd5e1" fontSize={7}>
              L13
            </text>
          </g>
        );

      case 'mcu_esp32':
        return (
          <g>
            <rect
              x={0}
              y={6}
              width={width}
              height={height - 12}
              rx={6}
              fill="#1e293b"
              stroke={selected ? '#60a5fa' : '#475569'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            {/* Wi-Fi Antenna PCB area */}
            <rect x={8} y={32} width={28} height={76} rx={2} fill="#0f172a" stroke="#334155" />
            <path
              d="M 14 42 H 28 V 52 H 14 V 62 H 28 V 72 H 14 V 82 H 28"
              fill="none"
              stroke="#eab308"
              strokeWidth={1.5}
            />
            {/* Metallic Shield */}
            <rect x={44} y={30} width={96} height={80} rx={4} fill="#cbd5e1" stroke="#64748b" />
            <text x={92} y={66} textAnchor="middle" fill="#0f172a" fontSize={11} fontWeight="bold">
              ESP-WROOM-32
            </text>
            <text x={92} y={80} textAnchor="middle" fill="#334155" fontSize={8} fontFamily="monospace">
              WiFi + BLE 3.3V
            </text>
            {/* Micro-USB */}
            <rect x={width - 14} y={54} width={18} height={32} rx={2} fill="#94a3b8" stroke="#475569" />
            {/* Built-in Blue LED GPIO2 */}
            {simRunning && simState?.mcuBuiltInLed && (
              <circle cx={166} cy={52} r={9} fill="#3b82f6" opacity={0.45} />
            )}
            <circle
              cx={166}
              cy={52}
              r={4}
              fill={simRunning && simState?.mcuBuiltInLed ? '#60a5fa' : '#1e3a8a'}
            />
            <text x={166} y={65} textAnchor="middle" fill="#94a3b8" fontSize={7}>
              LED2
            </text>
            {/* Power LED */}
            <circle cx={192} cy={52} r={3.5} fill={simRunning ? '#ef4444' : '#7f1d1d'} />
            <text x={192} y={65} textAnchor="middle" fill="#94a3b8" fontSize={7}>
              PWR
            </text>
          </g>
        );

      case 'resistor':
        return (
          <g>
            <line x1={0} y1={20} x2={16} y2={20} stroke="#94a3b8" strokeWidth={3} />
            <line x1={64} y1={20} x2={80} y2={20} stroke="#94a3b8" strokeWidth={3} />
            <rect
              x={16}
              y={8}
              width={48}
              height={24}
              rx={7}
              fill="#d6b48c"
              stroke={selected ? '#60a5fa' : '#92400e'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            {/* Color bands */}
            <rect x={24} y={8} width={5} height={24} fill="#dc2626" />
            <rect x={34} y={8} width={5} height={24} fill="#dc2626" />
            <rect x={44} y={8} width={5} height={24} fill="#78350f" />
            <rect x={54} y={8} width={4} height={24} fill="#eab308" />
            <text x={40} y={44} textAnchor="middle" fill="#cbd5e1" fontSize={9} fontFamily="monospace">
              {formatResistance(props.resistance ?? 220)}
            </text>
          </g>
        );

      case 'led': {
        const ledColor = props.ledColor || '#ef4444';
        const brightness = simRunning ? simState?.brightness ?? 0 : 0;
        const burnedOut = simRunning && simState?.burnedOut;
        return (
          <g>
            {/* Legs */}
            <line x1={20} y1={42} x2={20} y2={60} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={40} y1={42} x2={40} y2={60} stroke="#94a3b8" strokeWidth={2.5} />
            {/* Glow halo */}
            {brightness > 0.02 && !burnedOut && (
              <circle
                cx={30}
                cy={24}
                r={18 + brightness * 14}
                fill={ledColor}
                opacity={Math.min(0.65, brightness * 0.6)}
              />
            )}
            {/* LED Dome */}
            <path
              d="M 14 40 V 24 A 16 16 0 0 1 46 24 V 40 Z"
              fill={burnedOut ? '#334155' : ledColor}
              fillOpacity={burnedOut ? 0.9 : 0.35 + brightness * 0.65}
              stroke={selected ? '#60a5fa' : burnedOut ? '#f59e0b' : ledColor}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            <rect x={11} y={38} width={38} height={6} rx={2} fill={ledColor} opacity={0.85} />
            {/* Specular highlight */}
            <ellipse cx={24} cy={19} rx={4} ry={6} fill="#ffffff" opacity={0.35} />
            {burnedOut && (
              <text x={30} y={30} textAnchor="middle" fill="#fbbf24" fontSize={14} fontWeight="bold">
                !
              </text>
            )}
          </g>
        );
      }

      case 'dc_motor': {
        const rpm = simRunning ? simState?.rpm ?? 0 : 0;
        const dir = simRunning ? simState?.direction ?? 0 : 0;
        const angle = dir !== 0 ? ((simTimeMs / 1000) * (rpm / 60) * 360 * dir) % 360 : 0;
        return (
          <g>
            <line x1={0} y1={40} x2={12} y2={40} stroke="#ef4444" strokeWidth={3} />
            <line x1={68} y1={40} x2={80} y2={40} stroke="#64748b" strokeWidth={3} />
            <circle
              cx={40}
              cy={40}
              r={28}
              fill="#334155"
              stroke={selected ? '#60a5fa' : '#94a3b8'}
              strokeWidth={selected ? 2.5 : 2}
            />
            <circle cx={40} cy={40} r={20} fill="#1e293b" stroke="#475569" strokeWidth={1.5} />
            {/* Spinning rotor */}
            <g transform={`rotate(${angle}, 40, 40)`}>
              <line x1={40} y1={22} x2={40} y2={58} stroke="#38bdf8" strokeWidth={3.5} strokeLinecap="round" />
              <line x1={22} y1={40} x2={58} y2={40} stroke="#38bdf8" strokeWidth={3.5} strokeLinecap="round" />
              <circle cx={40} cy={40} r={5} fill="#e2e8f0" />
            </g>
            <text x={40} y={84} textAnchor="middle" fill={dir !== 0 ? '#38bdf8' : '#94a3b8'} fontSize={9} fontFamily="monospace">
              {dir !== 0 ? `${rpm} RPM ${dir > 0 ? '↻' : '↺'}` : '0 RPM'}
            </text>
          </g>
        );
      }

      case 'voltage_source':
        return (
          <g>
            <rect
              x={4}
              y={6}
              width={width - 10}
              height={height - 12}
              rx={6}
              fill={definition.color}
              stroke={selected ? '#60a5fa' : '#f8fafc33'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <rect x={4} y={6} width={18} height={height - 12} rx={4} fill="#1e293b" opacity={0.55} />
            <text x={44} y={34} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight="bold">
              {props.voltage ?? 5}V
            </text>
            <text x={44} y={46} textAnchor="middle" fill="#e2e8f0" fontSize={8}>
              DC
            </text>
          </g>
        );

      case 'ac_source':
        return (
          <g>
            <rect
              x={4}
              y={6}
              width={width - 10}
              height={height - 12}
              rx={6}
              fill="#c2410c"
              stroke={selected ? '#60a5fa' : '#fb923c'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <circle cx={26} cy={30} r={12} fill="#0f172a" stroke="#fdba74" strokeWidth={1.5} />
            <path
              d="M 18 30 Q 22 22 26 30 T 34 30"
              fill="none"
              stroke="#fb923c"
              strokeWidth={2}
              strokeLinecap="round"
            />
            <text x={55} y={29} textAnchor="middle" fill="#ffffff" fontSize={10} fontWeight="bold">
              {props.voltage ?? 230}V
            </text>
            <text x={55} y={41} textAnchor="middle" fill="#fed7aa" fontSize={8} fontFamily="monospace">
              {props.frequency ?? 50}Hz
            </text>
          </g>
        );

      case 'transformer':
        return (
          <g>
            <rect
              x={6}
              y={4}
              width={width - 12}
              height={height - 8}
              rx={6}
              fill="#1e293b"
              stroke={selected ? '#60a5fa' : '#b45309'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            {/* Primary coil */}
            <path
              d="M 0 20 H 22 C 32 20 32 30 22 30 C 32 30 32 40 22 40 C 32 40 32 50 22 50 C 32 50 32 60 22 60 H 0"
              fill="none"
              stroke="#f59e0b"
              strokeWidth={2.2}
            />
            {/* Magnetic core lines */}
            <line x1={46} y1={14} x2={46} y2={66} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={54} y1={14} x2={54} y2={66} stroke="#94a3b8" strokeWidth={2.5} />
            {/* Secondary coil */}
            <path
              d="M 100 20 H 78 C 68 20 68 30 78 30 C 68 30 68 40 78 40 C 68 40 68 50 78 50 C 68 50 68 60 78 60 H 100"
              fill="none"
              stroke="#38bdf8"
              strokeWidth={2.2}
            />
            <text x={50} y={89} textAnchor="middle" fill="#cbd5e1" fontSize={8.5} fontFamily="monospace">
              {props.primaryVoltage ?? 230}V→{props.secondaryVoltage ?? 9}V
            </text>
          </g>
        );

      case 'bridge_rectifier':
        return (
          <g>
            <rect
              x={6}
              y={6}
              width={width - 12}
              height={height - 12}
              rx={8}
              fill="#1e293b"
              stroke={selected ? '#60a5fa' : simRunning && simState?.active ? '#22c55e' : '#64748b'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            {/* Diamond bridge icon */}
            <polygon points="40,18 60,40 40,62 20,40" fill="none" stroke="#94a3b8" strokeWidth={1.6} />
            <text x={15} y={24} fill="#fb923c" fontSize={10} fontWeight="bold">~</text>
            <text x={15} y={64} fill="#fb923c" fontSize={10} fontWeight="bold">~</text>
            <text x={63} y={24} fill="#ef4444" fontSize={10} fontWeight="bold">+</text>
            <text x={64} y={64} fill="#94a3b8" fontSize={11} fontWeight="bold">-</text>
            <text x={40} y={43} textAnchor="middle" fill="#e2e8f0" fontSize={8} fontWeight="bold">BRG</text>
          </g>
        );

      case 'zener_diode': {
        const cond = simRunning && Boolean(simState?.conducting);
        return (
          <g>
            <line x1={0} y1={20} x2={26} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={54} y1={20} x2={80} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <polygon
              points="26,8 26,32 50,20"
              fill={cond ? '#14b8a6' : '#475569'}
              stroke={selected ? '#60a5fa' : '#cbd5e1'}
              strokeWidth={1.8}
            />
            {/* Zener bent cathode bar */}
            <path d="M 46 8 H 52 V 32 H 58" fill="none" stroke="#e2e8f0" strokeWidth={2.8} />
            <text x={40} y={45} textAnchor="middle" fill="#5eead4" fontSize={8} fontFamily="monospace">
              {props.zenerVoltage ?? 5.1}V
            </text>
          </g>
        );
      }

      case 'voltage_regulator': {
        const outV = simRunning ? simState?.voltageDiff ?? 0 : props.outputVoltage ?? 5;
        return (
          <g>
            {/* TO-220 Heatsink tab */}
            <rect x={14} y={2} width={width - 28} height={12} rx={2} fill="#94a3b8" stroke="#475569" />
            <circle cx={40} cy={8} r={3} fill="#0d1117" />
            {/* Main IC body */}
            <rect
              x={8}
              y={14}
              width={width - 16}
              height={height - 20}
              rx={4}
              fill="#0f172a"
              stroke={selected ? '#60a5fa' : simRunning && simState?.active ? '#22c55e' : '#475569'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            <text x={40} y={32} textAnchor="middle" fill="#e2e8f0" fontSize={10} fontWeight="bold" fontFamily="monospace">
              {definition.shortName || 'REG'}
            </text>
            <text x={40} y={45} textAnchor="middle" fill={simRunning ? '#4ade80' : '#94a3b8'} fontSize={9} fontFamily="monospace">
              {simRunning ? `${outV.toFixed(2)}V` : `${props.outputVoltage ?? 5}V`}
            </text>
          </g>
        );
      }

      case 'ground':
        return (
          <g>
            <line x1={20} y1={0} x2={20} y2={18} stroke={selected ? '#60a5fa' : '#94a3b8'} strokeWidth={2.5} />
            <line x1={6} y1={18} x2={34} y2={18} stroke={selected ? '#60a5fa' : '#cbd5e1'} strokeWidth={2.5} />
            <line x1={11} y1={25} x2={29} y2={25} stroke={selected ? '#60a5fa' : '#cbd5e1'} strokeWidth={2.5} />
            <line x1={16} y1={32} x2={24} y2={32} stroke={selected ? '#60a5fa' : '#cbd5e1'} strokeWidth={2.5} />
          </g>
        );

      case 'potentiometer':
      case 'analog_sensor': {
        const val = modelType === 'analog_sensor' ? props.sensorValue ?? 0.5 : props.position ?? 0.5;
        const pct = Math.round(val * 100);
        const knobAngle = -135 + val * 270;
        return (
          <g>
            <rect
              x={6}
              y={4}
              width={width - 12}
              height={height - 10}
              rx={6}
              fill={definition.color}
              fillOpacity={0.85}
              stroke={selected ? '#60a5fa' : '#94a3b8'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <circle cx={40} cy={28} r={14} fill="#0f172a" stroke="#cbd5e1" strokeWidth={1.5} />
            <g transform={`rotate(${knobAngle}, 40, 28)`}>
              <line x1={40} y1={28} x2={40} y2={16} stroke="#38bdf8" strokeWidth={3} strokeLinecap="round" />
            </g>
            <text x={40} y={51} textAnchor="middle" fill="#f8fafc" fontSize={8} fontFamily="monospace">
              {pct}%
            </text>
          </g>
        );
      }

      case 'pushbutton':
      case 'switch': {
        const closed = Boolean(props.closed);
        return (
          <g
            onClick={(e) => {
              if (onToggleInteractive) {
                e.stopPropagation();
                onToggleInteractive();
              }
            }}
            className="cursor-pointer"
          >
            <rect
              x={6}
              y={4}
              width={width - 12}
              height={height - 8}
              rx={6}
              fill="#1e293b"
              stroke={selected ? '#60a5fa' : closed ? '#22c55e' : '#64748b'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            {modelType === 'pushbutton' ? (
              <circle cx={30} cy={20} r={9} fill={closed ? '#22c55e' : '#ef4444'} stroke="#e2e8f0" strokeWidth={1.5} />
            ) : (
              <>
                <rect x={14} y={13} width={32} height={14} rx={7} fill="#0f172a" stroke="#475569" />
                <circle cx={closed ? 39 : 21} cy={20} r={5.5} fill={closed ? '#22c55e' : '#94a3b8'} />
              </>
            )}
          </g>
        );
      }

      case 'transistor_npn':
      case 'transistor_pnp': {
        const isNpn = modelType === 'transistor_npn';
        const conducting = simRunning && Boolean(simState?.conducting);
        return (
          <g>
            {/* Outer transistor circle */}
            <circle
              cx={34}
              cy={40}
              r={22}
              fill="#0f172a"
              stroke={selected ? '#60a5fa' : conducting ? '#22c55e' : '#38bdf8'}
              strokeWidth={selected ? 2.5 : conducting ? 2.2 : 1.6}
            />
            {conducting && (
              <circle cx={34} cy={40} r={25} fill="none" stroke="#22c55e" strokeWidth={1.2} opacity={0.45} />
            )}
            {/* Base lead & bar */}
            <line x1={0} y1={40} x2={24} y2={40} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={24} y1={24} x2={24} y2={56} stroke="#e2e8f0" strokeWidth={3} strokeLinecap="round" />
            {/* Top & Bottom leads (C/E for NPN, E/C for PNP) */}
            <line x1={40} y1={0} x2={40} y2={22} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={40} y1={22} x2={24} y2={33} stroke="#e2e8f0" strokeWidth={2.2} />
            <line x1={40} y1={80} x2={40} y2={58} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={40} y1={58} x2={24} y2={47} stroke="#e2e8f0" strokeWidth={2.2} />
            {/* Emitter arrow */}
            {isNpn ? (
              <polygon points="39,57 31,56 35,49" fill={conducting ? '#22c55e' : '#38bdf8'} />
            ) : (
              <polygon points="26,32 34,24 36,31" fill={conducting ? '#22c55e' : '#38bdf8'} />
            )}
            {/* Pin labels */}
            <text x={8} y={34} fill="#94a3b8" fontSize={8} fontFamily="monospace">B</text>
            <text x={46} y={13} fill="#94a3b8" fontSize={8} fontFamily="monospace">{isNpn ? 'C' : 'E'}</text>
            <text x={46} y={73} fill="#94a3b8" fontSize={8} fontFamily="monospace">{isNpn ? 'E' : 'C'}</text>
          </g>
        );
      }

      case 'transistor_nmos':
      case 'transistor_pmos': {
        const isNmos = modelType === 'transistor_nmos';
        const conducting = simRunning && Boolean(simState?.conducting);
        return (
          <g>
            {/* Outer MOSFET circle */}
            <circle
              cx={34}
              cy={40}
              r={22}
              fill="#0f172a"
              stroke={selected ? '#60a5fa' : conducting ? '#22c55e' : '#818cf8'}
              strokeWidth={selected ? 2.5 : conducting ? 2.2 : 1.6}
            />
            {conducting && (
              <circle cx={34} cy={40} r={25} fill="none" stroke="#22c55e" strokeWidth={1.2} opacity={0.45} />
            )}
            {/* Gate lead & insulated gate bar */}
            <line x1={0} y1={40} x2={21} y2={40} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={21} y1={25} x2={21} y2={55} stroke="#e2e8f0" strokeWidth={2.5} strokeLinecap="round" />
            {/* Broken vertical channel segments */}
            <line x1={27} y1={23} x2={27} y2={31} stroke="#e2e8f0" strokeWidth={2.5} />
            <line x1={27} y1={36} x2={27} y2={44} stroke="#e2e8f0" strokeWidth={2.5} />
            <line x1={27} y1={49} x2={27} y2={57} stroke="#e2e8f0" strokeWidth={2.5} />
            {/* Drain & Source leads */}
            <line x1={40} y1={0} x2={40} y2={27} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={27} y1={27} x2={40} y2={27} stroke="#e2e8f0" strokeWidth={2.2} />
            <line x1={40} y1={80} x2={40} y2={53} stroke="#cbd5e1" strokeWidth={2.2} />
            <line x1={27} y1={53} x2={40} y2={53} stroke="#e2e8f0" strokeWidth={2.2} />
            {/* Channel body connection & arrow */}
            <line x1={27} y1={40} x2={40} y2={40} stroke="#e2e8f0" strokeWidth={1.8} />
            <line x1={40} y1={40} x2={40} y2={53} stroke="#e2e8f0" strokeWidth={1.8} />
            {isNmos ? (
              <polygon points="28,40 35,36 35,44" fill={conducting ? '#22c55e' : '#818cf8'} />
            ) : (
              <polygon points="39,40 32,36 32,44" fill={conducting ? '#22c55e' : '#a78bfa'} />
            )}
            {/* Pin labels */}
            <text x={8} y={34} fill="#94a3b8" fontSize={8} fontFamily="monospace">G</text>
            <text x={46} y={13} fill="#94a3b8" fontSize={8} fontFamily="monospace">{isNmos ? 'D' : 'S'}</text>
            <text x={46} y={73} fill="#94a3b8" fontSize={8} fontFamily="monospace">{isNmos ? 'S' : 'D'}</text>
          </g>
        );
      }

      case 'inductor': {
        const indI = simRunning ? simState?.currentMa ?? 0 : 0;
        const mh = props.inductanceMh ?? 100;
        return (
          <g>
            <path
              d="M 0 20 H 14 C 14 6 27 6 27 20 C 27 6 40 6 40 20 C 40 6 53 6 53 20 C 53 6 66 6 66 20 H 80"
              fill="none"
              stroke={selected ? '#60a5fa' : '#f59e0b'}
              strokeWidth={2.6}
              strokeLinecap="round"
            />
            <line x1={16} y1={28} x2={64} y2={28} stroke="#64748b" strokeWidth={1.5} />
            <text x={40} y={44} textAnchor="middle" fill={simRunning ? '#fbbf24' : '#cbd5e1'} fontSize={8.5} fontFamily="monospace">
              {simRunning ? `${indI.toFixed(1)}mA` : `${mh}mH`}
            </text>
          </g>
        );
      }

      case 'capacitor': {
        const capV = simRunning ? simState?.voltageDiff ?? 0 : 0;
        const uf = props.capacitanceUf ?? 470;
        return (
          <g>
            <line x1={0} y1={20} x2={34} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={46} y1={20} x2={80} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={34} y1={6} x2={34} y2={34} stroke={selected ? '#60a5fa' : '#38bdf8'} strokeWidth={3.5} />
            <line x1={46} y1={6} x2={46} y2={34} stroke={selected ? '#60a5fa' : '#0891b2'} strokeWidth={3.5} />
            <text x={24} y={14} fill="#ef4444" fontSize={9} fontWeight="bold">+</text>
            <text x={40} y={46} textAnchor="middle" fill={simRunning ? '#38bdf8' : '#cbd5e1'} fontSize={8.5} fontFamily="monospace">
              {simRunning ? `${capV.toFixed(2)}V` : `${uf}µF`}
            </text>
          </g>
        );
      }

      case 'diode': {
        const cond = simRunning && Boolean(simState?.conducting);
        return (
          <g>
            <line x1={0} y1={20} x2={26} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <line x1={54} y1={20} x2={80} y2={20} stroke="#94a3b8" strokeWidth={2.5} />
            <polygon
              points="26,8 26,32 50,20"
              fill={cond ? '#22c55e' : '#475569'}
              stroke={selected ? '#60a5fa' : '#cbd5e1'}
              strokeWidth={1.8}
            />
            <line x1={52} y1={8} x2={52} y2={32} stroke="#e2e8f0" strokeWidth={3.5} />
            <text x={40} y={44} textAnchor="middle" fill="#94a3b8" fontSize={8} fontFamily="monospace">
              1N4007
            </text>
          </g>
        );
      }

      case 'multimeter': {
        const mode = props.meterMode === 'ammeter' ? 'A' : 'V';
        const reading = simRunning ? simState?.meterReading ?? (mode === 'A' ? '0.0 mA' : '0.00 V') : '---';
        return (
          <g>
            <rect
              x={2}
              y={2}
              width={width - 4}
              height={height - 6}
              rx={8}
              fill="#ca8a04"
              stroke={selected ? '#60a5fa' : '#eab308'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <rect x={10} y={10} width={width - 20} height={32} rx={4} fill="#0f172a" stroke="#334155" />
            <text x={width / 2} y={31} textAnchor="middle" fill="#4ade80" fontSize={13} fontWeight="bold" fontFamily="monospace">
              {reading}
            </text>
            <text x={width / 2} y={56} textAnchor="middle" fill="#1e293b" fontSize={9} fontWeight="bold">
              {mode === 'A' ? 'AMPEROMIERZ' : 'WOLTOMIERZ'}
            </text>
            <text x={20} y={70} textAnchor="middle" fill="#7f1d1d" fontSize={10} fontWeight="bold">+</text>
            <text x={80} y={70} textAnchor="middle" fill="#0f172a" fontSize={10} fontWeight="bold">-</text>
          </g>
        );
      }

      case 'rgb_led': {
        const c = simRunning && simState?.rgbColor ? simState.rgbColor : { r: 60, g: 60, b: 70 };
        const fillRgb = `rgb(${c.r}, ${c.g}, ${c.b})`;
        const isLit = simRunning && simState?.active;
        return (
          <g>
            <line x1={40} y1={0} x2={40} y2={14} stroke="#64748b" strokeWidth={2} />
            <line x1={20} y1={44} x2={20} y2={60} stroke="#ef4444" strokeWidth={2} />
            <line x1={40} y1={44} x2={40} y2={60} stroke="#22c55e" strokeWidth={2} />
            <line x1={60} y1={44} x2={60} y2={60} stroke="#3b82f6" strokeWidth={2} />
            {isLit && <circle cx={40} cy={28} r={24} fill={fillRgb} opacity={0.45} />}
            <circle
              cx={40}
              cy={28}
              r={16}
              fill={fillRgb}
              stroke={selected ? '#60a5fa' : '#cbd5e1'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            <text x={40} y={31} textAnchor="middle" fill="#ffffff" fontSize={8} fontWeight="bold">RGB</text>
          </g>
        );
      }

      case 'seven_segment': {
        const seg = simRunning ? simState?.segments ?? {} : {};
        const segCol = (k: string) => (seg[k] ? '#ef4444' : '#291a1a');
        return (
          <g>
            <rect
              x={6}
              y={8}
              width={width - 12}
              height={height - 16}
              rx={6}
              fill="#111827"
              stroke={selected ? '#60a5fa' : '#374151'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            {/* A (top) */}
            <rect x={30} y={22} width={40} height={7} rx={3} fill={segCol('A')} />
            {/* B (top-right) */}
            <rect x={68} y={28} width={7} height={28} rx={3} fill={segCol('B')} />
            {/* C (bottom-right) */}
            <rect x={68} y={62} width={7} height={28} rx={3} fill={segCol('C')} />
            {/* D (bottom) */}
            <rect x={30} y={88} width={40} height={7} rx={3} fill={segCol('D')} />
            {/* E (bottom-left) */}
            <rect x={24} y={62} width={7} height={28} rx={3} fill={segCol('E')} />
            {/* F (top-left) */}
            <rect x={24} y={28} width={7} height={28} rx={3} fill={segCol('F')} />
            {/* G (middle) */}
            <rect x={30} y={55} width={40} height={7} rx={3} fill={segCol('G')} />
          </g>
        );
      }

      case 'lcd_16x2': {
        const powered = simRunning && Boolean(simState?.active);
        const lines = simRunning && simState?.lcdLines ? simState.lcdLines : ['LCD 16x2 I2C    ', 'Wylaczony       '];
        return (
          <g>
            <rect
              x={4}
              y={4}
              width={width - 8}
              height={height - 8}
              rx={6}
              fill="#14532d"
              stroke={selected ? '#60a5fa' : '#166534'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <rect
              x={14}
              y={14}
              width={width - 28}
              height={height - 28}
              rx={4}
              fill={powered ? '#84cc16' : '#1f2937'}
              stroke="#0f172a"
              strokeWidth={1.5}
            />
            <text x={22} y={36} fill={powered ? '#0f172a' : '#4b5563'} fontSize={12} fontFamily="monospace" fontWeight="bold">
              {lines[0]}
            </text>
            <text x={22} y={56} fill={powered ? '#0f172a' : '#4b5563'} fontSize={12} fontFamily="monospace" fontWeight="bold">
              {lines[1]}
            </text>
          </g>
        );
      }

      case 'servo': {
        const angle = simRunning ? simState?.servoAngle ?? 90 : 90;
        const rotDeg = angle - 90;
        return (
          <g>
            <rect
              x={10}
              y={10}
              width={80}
              height={60}
              rx={6}
              fill="#1d4ed8"
              stroke={selected ? '#60a5fa' : '#3b82f6'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <circle cx={60} cy={40} r={18} fill="#1e293b" stroke="#93c5fd" strokeWidth={1.5} />
            <g transform={`rotate(${rotDeg}, 60, 40)`}>
              <rect x={56} y={14} width={8} height={30} rx={4} fill="#f8fafc" stroke="#94a3b8" />
              <circle cx={60} cy={40} r={4} fill="#38bdf8" />
            </g>
            <text x={28} y={44} textAnchor="middle" fill="#dbeafe" fontSize={9} fontFamily="monospace" fontWeight="bold">
              {angle}°
            </text>
          </g>
        );
      }

      case 'relay': {
        const on = simRunning && Boolean(simState?.relayEnergized);
        return (
          <g>
            <rect
              x={6}
              y={6}
              width={width - 12}
              height={height - 12}
              rx={6}
              fill="#0369a1"
              stroke={selected ? '#60a5fa' : on ? '#22c55e' : '#38bdf8'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            {/* Coil */}
            <rect x={16} y={22} width={22} height={36} rx={3} fill="#0f172a" stroke={on ? '#fbbf24' : '#64748b'} strokeWidth={1.5} />
            <text x={27} y={43} textAnchor="middle" fill="#cbd5e1" fontSize={8}>CEW</text>
            {/* Switch contact */}
            <circle cx={84} cy={20} r={3} fill="#22c55e" />
            <circle cx={84} cy={60} r={3} fill="#94a3b8" />
            <circle cx={84} cy={40} r={3} fill="#f8fafc" />
            <line
              x1={60}
              y1={40}
              x2={84}
              y2={on ? 20 : 60}
              stroke={on ? '#22c55e' : '#e2e8f0'}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <line x1={60} y1={40} x2={84} y2={40} stroke="#94a3b8" strokeWidth={1} strokeDasharray="2 2" />
          </g>
        );
      }

      case 'logic_and':
      case 'logic_or':
      case 'logic_not':
      case 'logic_nand':
      case 'logic_xor': {
        const high = simRunning && Boolean(simState?.active);
        const label = modelType.replace('logic_', '').toUpperCase();
        return (
          <g>
            <rect
              x={8}
              y={4}
              width={width - 16}
              height={height - 8}
              rx={8}
              fill="#0f172a"
              stroke={selected ? '#60a5fa' : high ? '#22c55e' : '#0d9488'}
              strokeWidth={selected ? 2.5 : 1.8}
            />
            <text x={width / 2} y={height / 2 + 4} textAnchor="middle" fill="#e2e8f0" fontSize={11} fontWeight="bold" fontFamily="monospace">
              {label}
            </text>
            <circle cx={width - 16} cy={12} r={3.5} fill={high ? '#22c55e' : '#334155'} />
          </g>
        );
      }

      case 'buzzer': {
        const active = simRunning && simState?.active;
        return (
          <g>
            <line x1={20} y1={46} x2={20} y2={60} stroke="#ef4444" strokeWidth={2.5} />
            <line x1={40} y1={46} x2={40} y2={60} stroke="#64748b" strokeWidth={2.5} />
            <circle
              cx={30}
              cy={26}
              r={20}
              fill="#1e293b"
              stroke={selected ? '#60a5fa' : active ? '#fbbf24' : '#64748b'}
              strokeWidth={selected ? 2.5 : 2}
            />
            <circle cx={30} cy={26} r={6} fill="#0f172a" stroke="#94a3b8" />
            {active && (
              <>
                <circle cx={30} cy={26} r={25} fill="none" stroke="#fbbf24" strokeWidth={1.5} opacity={0.7} />
                <circle cx={30} cy={26} r={31} fill="none" stroke="#fbbf24" strokeWidth={1} opacity={0.4} />
              </>
            )}
          </g>
        );
      }

      default:
        return (
          <g>
            <rect
              x={2}
              y={2}
              width={width - 4}
              height={height - 4}
              rx={6}
              fill={definition.color}
              fillOpacity={0.9}
              stroke={selected ? '#60a5fa' : '#cbd5e155'}
              strokeWidth={selected ? 2.5 : 1.5}
            />
            <text
              x={cx}
              y={cy + 3}
              textAnchor="middle"
              fill="#ffffff"
              fontSize={11}
              fontWeight="bold"
            >
              {definition.shortName || definition.name.slice(0, 10)}
            </text>
          </g>
        );
    }
  };

  return (
    <g
      transform={`translate(${component.x}, ${component.y}) rotate(${component.rotation}, ${cx}, ${cy})`}
      onMouseDown={onMouseDown}
      className="cursor-move"
    >
      {/* Component Label */}
      <text
        x={cx}
        y={-8}
        textAnchor="middle"
        fill={selected ? '#60a5fa' : '#94a3b8'}
        fontSize={10}
        fontWeight={selected ? 'bold' : 'normal'}
        className="pointer-events-none"
      >
        {component.label}
      </text>

      {renderBody()}

      {/* Pins */}
      {definition.pins.map((pin) => {
        const pinVoltage = simRunning ? simState?.pinVoltages[pin.id] : undefined;
        const isHigh = pinVoltage !== undefined && pinVoltage >= 2.0;
        return (
          <g
            key={pin.id}
            transform={`translate(${pin.x}, ${pin.y})`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => onPinClick(e, pin)}
            className="cursor-crosshair group"
          >
            <circle
              r={8}
              fill="transparent"
            />
            <circle
              r={4.5}
              fill={isHigh ? '#22c55e' : getPinColor(pin.type)}
              stroke="#0d1117"
              strokeWidth={1.5}
              className="group-hover:stroke-white transition-colors"
            />
            <title>
              {pin.name} ({pin.id})
              {pinVoltage !== undefined ? ` — ${pinVoltage.toFixed(2)}V` : ''}
            </title>
            {/* Pin Name inside board for MCUs */}
            {(modelType === 'mcu_arduino_uno' || modelType === 'mcu_esp32') && (
              <text
                x={0}
                y={pin.side === 'top' ? 16 : -10}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize={7}
                fontFamily="monospace"
                className="pointer-events-none"
              >
                {pin.name}
              </text>
            )}
            {/* Optional live voltage overlay badge on schematic */}
            {showPinVoltages && simRunning && pinVoltage !== undefined && (
              <g className="pointer-events-none" transform={`translate(0, ${pin.side === 'top' ? -13 : 15})`}>
                <rect x={-16} y={-7} width={32} height={12} rx={3} fill="#0d1117" fillOpacity={0.9} stroke={isHigh ? '#22c55e' : '#475569'} strokeWidth={0.8} />
                <text x={0} y={2} textAnchor="middle" fill={isHigh ? '#4ade80' : '#94a3b8'} fontSize={7.5} fontFamily="monospace">
                  {pinVoltage.toFixed(1)}V
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};
