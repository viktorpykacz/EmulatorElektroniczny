import React, { useEffect, useRef, useState } from 'react';
import { Copy, Eye, Maximize2, Redo2, RotateCw, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCircuitStore } from '../../store/circuitStore';
import { useLibraryStore } from '../../store/libraryStore';
import { useSimulationStore } from '../../store/simulationStore';
import { PinDefinition } from '../../types/electronics';
import { buildOrthogonalPath, getPinWorldPosition } from '../../utils/geometry';
import { ComponentRenderer } from './ComponentRenderer';

const WIRE_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#64748b'];

export const CircuitCanvas: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const {
    components,
    wires,
    selectedComponentId,
    selectedComponentIds,
    selectedWireId,
    activeWireColor,
    showPinVoltages,
    wireDraft,
    undoStack,
    redoStack,
    selectComponent,
    selectWire,
    setActiveWireColor,
    toggleShowPinVoltages,
    startWireDraft,
    updateWireDraft,
    cancelWireDraft,
    completeWireDraft,
    addPlacedComponent,
    moveComponent,
    rotateComponent,
    updateComponentProps,
    copySelected,
    pasteClipboard,
    duplicateSelected,
    deleteSelected,
    undo,
    redo,
  } = useCircuitStore();

  const definitionsMap = useLibraryStore((s) => s.getDefinitionsMap)();
  const { running, snapshot } = useSimulationStore();

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const [draggingComp, setDraggingComp] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [panning, setPanning] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (target?.closest('.cm-editor')) return;

      if (e.key === 'Escape') {
        cancelWireDraft();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      } else if (e.key.toLowerCase() === 'r' && selectedComponentId) {
        rotateComponent(selectedComponentId);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedComponentId,
    cancelWireDraft,
    deleteSelected,
    rotateComponent,
    undo,
    redo,
    copySelected,
    pasteClipboard,
    duplicateSelected,
  ]);

  const handleCanvasMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      setPanning({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
      return;
    }
    if (wireDraft) {
      cancelWireDraft();
      return;
    }
    selectComponent(null);
    selectWire(null);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (panning) {
      setPan({
        x: panning.origX + (e.clientX - panning.startX),
        y: panning.origY + (e.clientY - panning.startY),
      });
      return;
    }
    const world = screenToWorld(e.clientX, e.clientY);
    if (draggingComp) {
      moveComponent(draggingComp.id, world.x - draggingComp.offsetX, world.y - draggingComp.offsetY);
      return;
    }
    if (wireDraft) {
      updateWireDraft(world.x, world.y);
    }
  };

  const handleCanvasMouseUp = () => {
    setDraggingComp(null);
    setPanning(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.max(0.4, Math.min(2.4, Number((z * factor).toFixed(2)))));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const defId = e.dataTransfer.getData('application/x-component-def');
    const def = definitionsMap[defId];
    if (!def) return;
    const world = screenToWorld(e.clientX, e.clientY);
    addPlacedComponent(def, world.x - def.width / 2, world.y - def.height / 2);
  };

  const handlePinClick = (e: React.MouseEvent, compId: string, pin: PinDefinition) => {
    e.stopPropagation();
    const comp = components.find((c) => c.id === compId);
    const def = comp ? definitionsMap[comp.definitionId] : undefined;
    if (!comp || !def) return;

    if (!wireDraft) {
      const pos = getPinWorldPosition(comp, def, pin);
      startWireDraft(compId, pin.id, pos.x, pos.y);
    } else {
      completeWireDraft(compId, pin.id);
    }
  };

  const getDraftStartPos = () => {
    if (!wireDraft) return null;
    const comp = components.find((c) => c.id === wireDraft.fromComponentId);
    const def = comp ? definitionsMap[comp.definitionId] : undefined;
    const pin = def?.pins.find((p) => p.id === wireDraft.fromPinId);
    if (!comp || !def || !pin) return null;
    return getPinWorldPosition(comp, def, pin);
  };

  const draftStart = getDraftStartPos();

  return (
    <div
      className="relative flex-1 bg-[#0d1117] overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* Floating Canvas Toolbar */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2 bg-[#161b22]/95 backdrop-blur border border-[#30363d] rounded-lg px-2.5 py-1.5 shadow-lg">
        <div className="flex items-center gap-1 pr-2 border-r border-[#30363d]">
          <span className="text-[10px] text-slate-400 mr-1">Przewód:</span>
          {WIRE_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setActiveWireColor(c)}
              className={`w-4 h-4 rounded-full transition-transform ${
                activeWireColor === c ? 'scale-125 ring-2 ring-white' : 'opacity-75 hover:opacity-100'
              }`}
              style={{ backgroundColor: c }}
              title="Kolor przewodu"
            />
          ))}
        </div>

        <button
          onClick={undo}
          disabled={undoStack.length === 0}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300 disabled:opacity-35"
          title="Cofnij (Ctrl+Z)"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={redo}
          disabled={redoStack.length === 0}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300 disabled:opacity-35"
          title="Ponów (Ctrl+Y)"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-[#30363d]" />

        <button
          onClick={duplicateSelected}
          disabled={selectedComponentIds.length === 0}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300 disabled:opacity-35"
          title="Duplikuj zaznaczone (Ctrl+D)"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => selectedComponentId && rotateComponent(selectedComponentId)}
          disabled={!selectedComponentId}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300 disabled:opacity-35"
          title="Obróć zaznaczony (R)"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={deleteSelected}
          disabled={selectedComponentIds.length === 0 && !selectedWireId}
          className="p-1 rounded hover:bg-rose-500/20 text-rose-400 disabled:opacity-35"
          title="Usuń zaznaczone (Delete)"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-[#30363d]" />

        <button
          onClick={toggleShowPinVoltages}
          className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition ${
            showPinVoltages
              ? 'bg-emerald-600/25 border border-emerald-500/50 text-emerald-300'
              : 'hover:bg-[#1f2630] text-slate-400'
          }`}
          title="Pokaż etykiety napięć na pinach podczas symulacji"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Napięcia</span>
        </button>
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 bg-[#161b22]/95 border border-[#30363d] rounded-lg px-2 py-1 shadow-lg">
        <button
          onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300"
          title="Oddal"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] font-mono text-slate-300 w-10 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300"
          title="Przybliż"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 40, y: 20 });
          }}
          className="p-1 rounded hover:bg-[#1f2630] text-slate-300"
          title="Resetuj widok"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Hint badge */}
      <div className="absolute bottom-3 left-3 z-20 text-[11px] text-slate-500 bg-[#161b22]/80 px-2.5 py-1 rounded border border-[#30363d]/60 pointer-events-none">
        {wireDraft
          ? 'Kliknij docelowy pin, aby połączyć przewód (ESC anuluje)'
          : 'Kliknij pin, aby poprowadzić przewód · Shift + przeciągnięcie przesuwa płótno · R obraca element'}
      </div>

      <svg
        id="circuit-svg"
        ref={svgRef}
        className="w-full h-full block"
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        onWheel={handleWheel}
      >
        <defs>
          <pattern
            id="grid-dots"
            width={20 * zoom}
            height={20 * zoom}
            patternUnits="userSpaceOnUse"
            x={pan.x % (20 * zoom)}
            y={pan.y % (20 * zoom)}
          >
            <circle cx={1} cy={1} r={1} fill="#252c38" />
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#grid-dots)" />

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Wires Layer */}
          {wires.map((wire) => {
            const c1 = components.find((c) => c.id === wire.fromComponentId);
            const c2 = components.find((c) => c.id === wire.toComponentId);
            const d1 = c1 ? definitionsMap[c1.definitionId] : undefined;
            const d2 = c2 ? definitionsMap[c2.definitionId] : undefined;
            const p1 = d1?.pins.find((p) => p.id === wire.fromPinId);
            const p2 = d2?.pins.find((p) => p.id === wire.toPinId);
            if (!c1 || !c2 || !d1 || !d2 || !p1 || !p2) return null;

            const pos1 = getPinWorldPosition(c1, d1, p1);
            const pos2 = getPinWorldPosition(c2, d2, p2);
            const pathD = buildOrthogonalPath(pos1.x, pos1.y, pos2.x, pos2.y);
            const isSelected = selectedWireId === wire.id;
            const currentMa = running ? snapshot.wireCurrents[wire.id] ?? 0 : 0;

            return (
              <g
                key={wire.id}
                onClick={(e) => {
                  e.stopPropagation();
                  selectWire(wire.id);
                }}
                className="cursor-pointer"
              >
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={12} />
                <path
                  d={pathD}
                  fill="none"
                  stroke={isSelected ? '#60a5fa' : wire.color}
                  strokeWidth={isSelected ? 4 : 3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {running && currentMa > 0.5 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#fef08a"
                    strokeWidth={2}
                    className="wire-current-flow pointer-events-none"
                  />
                )}
              </g>
            );
          })}

          {/* Wire Draft */}
          {wireDraft && draftStart && (
            <path
              d={buildOrthogonalPath(draftStart.x, draftStart.y, wireDraft.mouseX, wireDraft.mouseY)}
              fill="none"
              stroke={activeWireColor}
              strokeWidth={2.5}
              strokeDasharray="5 5"
              className="pointer-events-none"
            />
          )}

          {/* Components Layer */}
          {components.map((comp) => {
            const def = definitionsMap[comp.definitionId];
            if (!def) return null;
            return (
              <ComponentRenderer
                key={comp.id}
                component={comp}
                definition={def}
                selected={selectedComponentIds.includes(comp.id)}
                simRunning={running}
                simTimeMs={snapshot.timeMs}
                showPinVoltages={showPinVoltages}
                simState={snapshot.componentStates[comp.id]}
                onMouseDown={(e) => {
                  if (e.button !== 0 || e.shiftKey) return;
                  e.stopPropagation();
                  selectComponent(comp.id, e.ctrlKey || e.metaKey);
                  const world = screenToWorld(e.clientX, e.clientY);
                  setDraggingComp({
                    id: comp.id,
                    offsetX: world.x - comp.x,
                    offsetY: world.y - comp.y,
                  });
                }}
                onPinClick={(e, pin) => handlePinClick(e, comp.id, pin)}
                onToggleInteractive={
                  def.modelType === 'pushbutton' || def.modelType === 'switch'
                    ? () => updateComponentProps(comp.id, { closed: !comp.props.closed })
                    : undefined
                }
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
};
