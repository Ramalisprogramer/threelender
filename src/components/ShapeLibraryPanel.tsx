import React from 'react';
import { GripVertical, Shapes, X } from 'lucide-react';
import type { PrimitiveKind } from '../types/studio';
import { useI18n } from '../i18n';
import { localizePrimitive } from '../i18n/names';

export const SHAPE_DRAG_MIME = 'application/x-threelender-shape';

export interface GeometricShapeGroup {
  id: string;
  labelEn: string;
  labelAz: string;
  items: PrimitiveKind[];
}

export const GEOMETRIC_SHAPE_GROUPS: GeometricShapeGroup[] = [
  {
    id: 'solids',
    labelEn: 'Basic Solids',
    labelAz: 'Əsas Fiqurlar',
    items: ['cube', 'sphere', 'cylinder', 'cone', 'capsule', 'plane'],
  },
  {
    id: 'polyhedra',
    labelEn: 'Polyhedra & Prisms',
    labelAz: 'Çoxüzlülər və Prizmalar',
    items: ['pyramid', 'prism', 'wedge', 'octahedron', 'icosahedron', 'dodecahedron'],
  },
  {
    id: 'curved',
    labelEn: 'Curved & Structural',
    labelAz: 'Əyri və Struktur',
    items: ['torus', 'tube', 'ring', 'hemisphere', 'arch', 'torusKnot'],
  },
];

export const ALL_GEOMETRIC_SHAPES: PrimitiveKind[] = GEOMETRIC_SHAPE_GROUPS.flatMap(
  (g) => g.items
);

export function ShapeGlyph({ kind }: { kind: PrimitiveKind }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-5 w-5',
  };
  switch (kind) {
    case 'cube':
      return (
        <svg {...common}>
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
          <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
        </svg>
      );
    case 'sphere':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <ellipse cx="12" cy="12" rx="8.5" ry="3.2" />
          <ellipse cx="12" cy="12" rx="3.4" ry="8.5" />
        </svg>
      );
    case 'cylinder':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="6.5" ry="2.6" />
          <path d="M5.5 6v12c0 1.44 2.91 2.6 6.5 2.6s6.5-1.16 6.5-2.6V6" />
        </svg>
      );
    case 'cone':
      return (
        <svg {...common}>
          <path d="M12 3.5L5.2 18c0 1.4 3.04 2.5 6.8 2.5s6.8-1.1 6.8-2.5L12 3.5z" />
          <ellipse cx="12" cy="18" rx="6.8" ry="2.2" />
        </svg>
      );
    case 'capsule':
      return (
        <svg {...common}>
          <rect x="7" y="3.5" width="10" height="17" rx="5" />
          <path d="M7 9h10M7 15h10" />
        </svg>
      );
    case 'plane':
      return (
        <svg {...common}>
          <path d="M3.5 14.5L9.5 8h11l-6 6.5h-11z" />
          <path d="M8.5 11.2h8.5M11.5 8l-3 6.5" />
        </svg>
      );
    case 'pyramid':
      return (
        <svg {...common}>
          <path d="M12 3.5l7.5 13-7.5 4-7.5-4L12 3.5z" />
          <path d="M12 3.5v17" />
        </svg>
      );
    case 'prism':
      return (
        <svg {...common}>
          <path d="M12 3.5L5.5 8.5h13L12 3.5z" />
          <path d="M5.5 8.5v9l6.5 3 6.5-3v-9" />
          <path d="M12 8.5v12" />
        </svg>
      );
    case 'wedge':
      return (
        <svg {...common}>
          <path d="M4 17.5L18 7v10.5H4z" />
          <path d="M18 7l2.5-1.5V16L18 17.5" />
          <path d="M4 17.5l2.5-1.5L20.5 5.5" />
        </svg>
      );
    case 'octahedron':
      return (
        <svg {...common}>
          <path d="M12 2.5L19.5 12 12 21.5 4.5 12 12 2.5z" />
          <path d="M4.5 12h15M12 2.5L9.5 12 12 21.5" />
        </svg>
      );
    case 'icosahedron':
      return (
        <svg {...common}>
          <polygon points="12,2.5 19.5,7 19.5,17 12,21.5 4.5,17 4.5,7" />
          <path d="M12 2.5l4.2 7.5-4.2 11.5-4.2-11.5L12 2.5z" />
          <path d="M4.5 7l3.3 3h8.4l3.3-3M4.5 17l3.3-7M19.5 17l-3.3-7" />
        </svg>
      );
    case 'dodecahedron':
      return (
        <svg {...common}>
          <polygon points="12,2.5 19.2,7.5 16.5,18.5 7.5,18.5 4.8,7.5" />
          <polygon points="12,7 15.6,10 14.2,14.8 9.8,14.8 8.4,10" />
          <path d="M12 2.5V7M19.2 7.5L15.6 10M16.5 18.5l-2.3-3.7M7.5 18.5l2.3-3.7M4.8 7.5L8.4 10" />
        </svg>
      );
    case 'torus':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="12" rx="8.5" ry="5.5" />
          <ellipse cx="12" cy="12" rx="3.8" ry="2.1" />
        </svg>
      );
    case 'tube':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="6.5" ry="2.6" />
          <ellipse cx="12" cy="6" rx="3.5" ry="1.3" />
          <path d="M5.5 6v12c0 1.44 2.91 2.6 6.5 2.6s6.5-1.16 6.5-2.6V6" />
        </svg>
      );
    case 'ring':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.2" />
          <circle cx="12" cy="12" r="4.4" />
        </svg>
      );
    case 'hemisphere':
      return (
        <svg {...common}>
          <path d="M4 15a8 8 0 0 1 16 0" />
          <ellipse cx="12" cy="15" rx="8" ry="2.5" />
        </svg>
      );
    case 'arch':
      return (
        <svg {...common}>
          <path d="M4.5 20V11a7.5 7.5 0 0 1 15 0v9h-3.8v-8.5a3.7 3.7 0 0 0-7.4 0V20H4.5z" />
        </svg>
      );
    case 'torusKnot':
    default:
      return (
        <svg {...common}>
          <path d="M7.5 8.5c2-4 7-4 9 0s0 8.5-4.5 9.5-7-3-4.5-6.5 7-3 8.5 1.5" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
      );
  }
}

interface ShapeLibraryPanelProps {
  onAddShape: (kind: PrimitiveKind) => void;
  onStartDragShape: (kind: PrimitiveKind) => void;
  onEndDragShape: () => void;
  onClose: () => void;
}

export const ShapeLibraryPanel: React.FC<ShapeLibraryPanelProps> = ({
  onAddShape,
  onStartDragShape,
  onEndDragShape,
  onClose,
}) => {
  const { lang } = useI18n();
  const isAz = lang === 'az';
  const title = isAz ? 'Həndəsi Fiqurlar' : 'Geometric Shapes';
  const hint = isAz
    ? 'Səhnəyə dartıb atın və ya klikləyin'
    : 'Drag onto 3D scene or click';

  return (
    <aside
      aria-label={title}
      className="flex h-full w-48 shrink-0 flex-col border-r border-[#30343d] bg-[#1a1c20] select-none overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-[#30343d] px-2.5 py-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Shapes className="h-3.5 w-3.5 shrink-0 text-[#e87a2e]" />
          <span className="truncate text-[11px] font-semibold text-[#eceef2]">{title}</span>
        </div>
        <button
          type="button"
          aria-label="Close shapes panel"
          onClick={onClose}
          className="rounded p-0.5 text-[#8d94a2] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="px-2.5 py-1.5 text-[10px] text-[#8d94a2] border-b border-[#262a32] bg-[#15171b]">
        {hint}
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-2 space-y-3">
        {GEOMETRIC_SHAPE_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1.5">
            <div className="px-0.5 text-[10px] font-medium uppercase tracking-wider text-[#7e8592]">
              {isAz ? group.labelAz : group.labelEn}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {group.items.map((kind) => {
                const label = localizePrimitive(kind, lang);
                return (
                  <button
                    key={kind}
                    type="button"
                    draggable
                    title={`${label} — ${hint}`}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(SHAPE_DRAG_MIME, kind);
                      e.dataTransfer.setData('text/plain', kind);
                      e.dataTransfer.effectAllowed = 'copy';
                      onStartDragShape(kind);
                    }}
                    onDragEnd={onEndDragShape}
                    onClick={() => onAddShape(kind)}
                    className="group relative flex flex-col items-center justify-center gap-1 rounded border border-[#2c303a] bg-[#21242b] px-1.5 py-2 text-[#c2c7d0] transition-colors hover:border-[#e87a2e]/70 hover:bg-[#2a2e38] hover:text-[#eceef2] cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="absolute right-1 top-1 h-2.5 w-2.5 opacity-25 group-hover:opacity-70" />
                    <span className="text-[#e87a2e]/90 group-hover:text-[#f59e0b]">
                      <ShapeGlyph kind={kind} />
                    </span>
                    <span className="w-full truncate text-center text-[10px] font-medium">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
};
