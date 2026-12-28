import React from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Copy,
  Crosshair,
  Globe,
  Grid,
  Maximize2,
  MousePointer2,
  Move,
  Paintbrush,
  RotateCw,
  Scissors,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Waves,
  Minimize2,
  Minus,
  CircleDot,
  FlipHorizontal,
  X,
} from 'lucide-react';
import type {
  EditSubMode,
  EditorMode,
  SculptBrushType,
  TransformSpace,
  TransformTool,
} from '../types/studio';
import { useI18n } from '../i18n';

interface ToolShelfProps {
  mode: EditorMode;
  tool: TransformTool;
  space: TransformSpace;
  editSubMode: EditSubMode;
  sculptBrush: SculptBrushType;
  sculptRadius: number;
  sculptStrength: number;
  hasSelection: boolean;
  selectedFaceCount: number;
  selectedVertexIndex: number | null;
  onSetTool: (tool: TransformTool) => void;
  onToggleSpace: () => void;
  onSnapToGround: () => void;
  onDuplicate: () => void;
  onFocus: () => void;
  onDelete: () => void;
  onSetEditSubMode: (sub: EditSubMode) => void;
  onExtrudeFaces: () => void;
  onInsetFaces: () => void;
  onSubdivideMesh: () => void;
  onDeleteFaces: () => void;
  onFlipNormals: () => void;
  onSmoothMesh: () => void;
  onSelectAllFaces: () => void;
  onClearFaces: () => void;
  onNudgeVertex: (axis: 'x' | 'y' | 'z', delta: number) => void;
  onSetSculptBrush: (brush: SculptBrushType) => void;
  onSetSculptRadius: (r: number) => void;
  onSetSculptStrength: (s: number) => void;
  shapesOpen?: boolean;
  onToggleShapes?: () => void;
  onClosePanel?: () => void;
}

export const ToolShelf: React.FC<ToolShelfProps> = ({
  mode,
  tool,
  space,
  editSubMode,
  sculptBrush,
  sculptRadius,
  sculptStrength,
  hasSelection,
  selectedFaceCount,
  selectedVertexIndex,
  onSetTool,
  onToggleSpace,
  onSnapToGround,
  onDuplicate,
  onFocus,
  onDelete,
  onSetEditSubMode,
  onExtrudeFaces,
  onInsetFaces,
  onSubdivideMesh,
  onDeleteFaces,
  onFlipNormals,
  onSmoothMesh,
  onSelectAllFaces,
  onClearFaces,
  onNudgeVertex,
  onSetSculptBrush,
  onSetSculptRadius,
  onSetSculptStrength,
  shapesOpen = false,
  onToggleShapes,
  onClosePanel,
}) => {
  const { lang, t } = useI18n();
  const toolBtn = (active: boolean, disabled = false) =>
    `flex h-9 w-9 items-center justify-center rounded transition-colors ${
      active
        ? 'bg-[#e87a2e] text-[#111215]'
        : disabled
        ? 'text-[#4e5460] cursor-not-allowed'
        : 'text-[#b8bec9] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer'
    }`;

  const actionBtn = (disabled = false) =>
    `flex w-full items-center gap-2 rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
      disabled
        ? 'text-[#4e5460] cursor-not-allowed'
        : 'text-[#c9cfd9] bg-[#23262c] hover:bg-[#2f343e] hover:text-[#eceef2] cursor-pointer'
    }`;

  if (mode === 'object') {
    return (
      <aside
        aria-label={t.modeObject}
        className="flex h-full w-12 shrink-0 flex-col items-center gap-1.5 border-r border-[#30343d] bg-[#1a1c20] py-2.5 overflow-y-auto studio-scroll select-none"
      >
        <button
          type="button"
          aria-label={t.toolSelect}
          title={t.toolSelect}
          onClick={() => onSetTool('select')}
          className={toolBtn(tool === 'select')}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolMove}
          title={t.toolMove}
          onClick={() => onSetTool('translate')}
          className={toolBtn(tool === 'translate')}
        >
          <Move className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolRotate}
          title={t.toolRotate}
          onClick={() => onSetTool('rotate')}
          className={toolBtn(tool === 'rotate')}
        >
          <RotateCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolScale}
          title={t.toolScale}
          onClick={() => onSetTool('scale')}
          className={toolBtn(tool === 'scale')}
        >
          <Maximize2 className="h-4 w-4" />
        </button>

        {onToggleShapes && (
          <>
            <div className="my-1 w-6 border-t border-[#30343d]" />
            <button
              type="button"
              data-testid="toggle-shapes-btn"
              aria-label={lang === 'az' ? 'Həndəsi Fiqurlar' : 'Geometric Shapes'}
              title={
                lang === 'az'
                  ? 'Həndəsi Fiqurlar (Səhnəyə dartıb at)'
                  : 'Geometric Shapes (Drag & Drop onto scene)'
              }
              aria-pressed={shapesOpen}
              onClick={onToggleShapes}
              className={toolBtn(shapesOpen)}
            >
              <Shapes className="h-4 w-4" />
            </button>
          </>
        )}

        <div className="my-1 w-6 border-t border-[#30343d]" />

        <button
          type="button"
          aria-label={space === 'world' ? t.toolSpaceWorld : t.toolSpaceLocal}
          title={space === 'world' ? t.toolSpaceWorld : t.toolSpaceLocal}
          onClick={onToggleSpace}
          className={toolBtn(space === 'local')}
        >
          <Globe className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolSnapGround}
          title={t.toolSnapGround}
          disabled={!hasSelection}
          onClick={onSnapToGround}
          className={toolBtn(false, !hasSelection)}
        >
          <ArrowDownToLine className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolFocus}
          title={t.toolFocus}
          disabled={!hasSelection}
          onClick={onFocus}
          className={toolBtn(false, !hasSelection)}
        >
          <Crosshair className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={t.toolDuplicate}
          title={t.toolDuplicate}
          disabled={!hasSelection}
          onClick={onDuplicate}
          className={toolBtn(false, !hasSelection)}
        >
          <Copy className="h-4 w-4" />
        </button>

        <div className="mt-auto pt-2 w-6 border-t border-[#30343d]" />
        <button
          type="button"
          aria-label={t.toolDelete}
          title={t.toolDelete}
          disabled={!hasSelection}
          onClick={onDelete}
          className={`flex h-9 w-9 items-center justify-center rounded transition-colors ${
            hasSelection
              ? 'text-[#e07a7a] hover:bg-[#3a2224] hover:text-[#ff9c9c] cursor-pointer'
              : 'text-[#4e5460] cursor-not-allowed'
          }`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  if (mode === 'edit') {
    return (
      <aside
        aria-label={t.modeEdit}
        className="flex h-full w-44 shrink-0 flex-col gap-2.5 border-r border-[#30343d] bg-[#1a1c20] p-2.5 overflow-y-auto studio-scroll select-none"
      >
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-medium text-[#9aa0ab]">{t.selectionType}</span>
            {onClosePanel && (
              <button
                type="button"
                aria-label={t.close}
                onClick={onClosePanel}
                className="rounded p-0.5 text-[#8d94a2] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1 rounded bg-[#14161a] p-0.5 border border-[#2b2f38]">
            <button
              type="button"
              onClick={() => onSetEditSubMode('vertex')}
              className={`flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-sm cursor-pointer ${
                editSubMode === 'vertex'
                  ? 'bg-[#e87a2e] text-[#111215]'
                  : 'text-[#9aa0ab] hover:text-[#eceef2]'
              }`}
            >
              <CircleDot className="h-3 w-3" /> {t.vertexLabel}
            </button>
            <button
              type="button"
              onClick={() => onSetEditSubMode('face')}
              className={`flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-sm cursor-pointer ${
                editSubMode === 'face'
                  ? 'bg-[#e87a2e] text-[#111215]'
                  : 'text-[#9aa0ab] hover:text-[#eceef2]'
              }`}
            >
              <Square className="h-3 w-3" /> {t.faceLabel}
            </button>
          </div>
        </div>

        <div className="border-t border-[#30343d] pt-2.5 flex flex-col gap-1.5">
          <div className="text-[11px] font-medium text-[#9aa0ab]">{t.meshOps}</div>
          <button type="button" onClick={onSubdivideMesh} className={actionBtn(!hasSelection)}>
            <Grid className="h-3.5 w-3.5 text-[#e87a2e]" /> {t.subdivide}
          </button>
          <button type="button" onClick={onSmoothMesh} className={actionBtn(!hasSelection)}>
            <Sparkles className="h-3.5 w-3.5 text-[#e87a2e]" /> {t.smooth}
          </button>
          <button type="button" onClick={onFlipNormals} className={actionBtn(!hasSelection)}>
            <FlipHorizontal className="h-3.5 w-3.5 text-[#e87a2e]" /> {t.flipNormals}
          </button>
        </div>

        {editSubMode === 'face' ? (
          <div className="border-t border-[#30343d] pt-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#9aa0ab]">
              <span>{t.faceTools}</span>
              <span className="font-mono tabular-nums text-[#e87a2e]">{selectedFaceCount}</span>
            </div>
            <button
              type="button"
              disabled={selectedFaceCount === 0}
              onClick={onExtrudeFaces}
              className={actionBtn(selectedFaceCount === 0)}
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> {t.extrude}
            </button>
            <button
              type="button"
              disabled={selectedFaceCount === 0}
              onClick={onInsetFaces}
              className={actionBtn(selectedFaceCount === 0)}
            >
              <Minimize2 className="h-3.5 w-3.5" /> {t.inset}
            </button>
            <button
              type="button"
              disabled={selectedFaceCount === 0}
              onClick={onDeleteFaces}
              className={actionBtn(selectedFaceCount === 0)}
            >
              <Scissors className="h-3.5 w-3.5 text-[#e07a7a]" /> {t.deleteFace}
            </button>
            <div className="grid grid-cols-2 gap-1 pt-1">
              <button
                type="button"
                onClick={onSelectAllFaces}
                className="rounded bg-[#23262c] px-2 py-1 text-[10px] text-[#c2c7d0] hover:bg-[#2f343e] cursor-pointer"
              >
                {t.all}
              </button>
              <button
                type="button"
                onClick={onClearFaces}
                className="rounded bg-[#23262c] px-2 py-1 text-[10px] text-[#c2c7d0] hover:bg-[#2f343e] cursor-pointer"
              >
                {t.clear}
              </button>
            </div>
            <p className="text-[10px] leading-relaxed text-[#7e8592] pt-1">
              {t.faceHint}
            </p>
          </div>
        ) : (
          <div className="border-t border-[#30343d] pt-2.5 flex flex-col gap-2">
            <div className="text-[11px] font-medium text-[#9aa0ab]">
              {t.vertexMove} {selectedVertexIndex !== null ? `(#${selectedVertexIndex})` : ''}
            </div>
            {(['x', 'y', 'z'] as const).map((axis) => (
              <div key={axis} className="flex items-center justify-between gap-1">
                <span
                  className={`text-[11px] font-mono uppercase w-4 ${
                    axis === 'x' ? 'text-[#f06e6e]' : axis === 'y' ? 'text-[#6ee08e]' : 'text-[#6eb4ff]'
                  }`}
                >
                  {axis}
                </span>
                <button
                  type="button"
                  disabled={selectedVertexIndex === null}
                  onClick={() => onNudgeVertex(axis, -0.15)}
                  className="flex-1 rounded bg-[#23262c] py-1 text-[11px] font-mono text-[#eceef2] hover:bg-[#2f343e] disabled:opacity-40 cursor-pointer"
                >
                  -0.15
                </button>
                <button
                  type="button"
                  disabled={selectedVertexIndex === null}
                  onClick={() => onNudgeVertex(axis, 0.15)}
                  className="flex-1 rounded bg-[#23262c] py-1 text-[11px] font-mono text-[#eceef2] hover:bg-[#2f343e] disabled:opacity-40 cursor-pointer"
                >
                  +0.15
                </button>
              </div>
            ))}
            <p className="text-[10px] leading-relaxed text-[#7e8592]">
              {t.vertexHint}
            </p>
          </div>
        )}
      </aside>
    );
  }

  // Sculpt Mode
  const brushes: { id: SculptBrushType; label: string; icon: React.ReactNode }[] = [
    { id: 'draw', label: t.brushDraw, icon: <Paintbrush className="h-3.5 w-3.5" /> },
    { id: 'inflate', label: t.brushInflate, icon: <CircleDot className="h-3.5 w-3.5" /> },
    { id: 'smooth', label: t.brushSmooth, icon: <Waves className="h-3.5 w-3.5" /> },
    { id: 'flatten', label: t.brushFlatten, icon: <Minus className="h-3.5 w-3.5" /> },
    { id: 'pinch', label: t.brushPinch, icon: <Minimize2 className="h-3.5 w-3.5" /> },
    { id: 'crease', label: t.brushCrease, icon: <Scissors className="h-3.5 w-3.5" /> },
  ];

  return (
    <aside
      aria-label={t.brushes}
      className="flex h-full w-44 shrink-0 flex-col gap-3 border-r border-[#30343d] bg-[#1a1c20] p-2.5 overflow-y-auto studio-scroll select-none"
    >
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-medium text-[#9aa0ab]">{t.brushes}</span>
          {onClosePanel && (
            <button
              type="button"
              aria-label={t.close}
              onClick={onClosePanel}
              className="rounded p-0.5 text-[#8d94a2] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1">
          {brushes.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSetSculptBrush(b.id)}
              className={`flex items-center gap-2 rounded px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                sculptBrush === b.id
                  ? 'bg-[#e87a2e] text-[#111215]'
                  : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] hover:text-[#eceef2]'
              }`}
            >
              {b.icon} {b.label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-[#30343d] pt-2.5 flex flex-col gap-2.5">
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-[#9aa0ab]">{t.radius}</span>
            <span className="font-mono tabular-nums text-[#eceef2]">{sculptRadius.toFixed(2)}</span>
          </div>
          <input
            type="range"
            aria-label={t.radius}
            className="studio-slider"
            min={0.12}
            max={1.4}
            step={0.02}
            value={sculptRadius}
            onChange={(e) => onSetSculptRadius(parseFloat(e.target.value))}
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-[#9aa0ab]">{t.strength}</span>
            <span className="font-mono tabular-nums text-[#eceef2]">{sculptStrength.toFixed(2)}</span>
          </div>
          <input
            type="range"
            aria-label={t.strength}
            className="studio-slider"
            min={0.1}
            max={1.5}
            step={0.05}
            value={sculptStrength}
            onChange={(e) => onSetSculptStrength(parseFloat(e.target.value))}
          />
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-[#7e8592] border-t border-[#30343d] pt-2">
        {t.sculptHint}
      </p>
    </aside>
  );
};
