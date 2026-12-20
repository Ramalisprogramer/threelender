# Threelender

Browser-based 3D modeling, sculpting, PBR material, animation, and Three.js studio built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, and **Three.js**.

## ✨ Features

- **3D Viewport & Studio Modes**: Switch between **Object**, **Edit** (face & vertex), and **Sculpt** modes with transform gizmos (`G` / `R` / `S`), wireframe/solid/material/rendered shading, undo/redo history, and collapsible panels designed for both **landscape** and **portrait** screens.
- **Sandboxed Three.js Code Builder**: Write procedural Three.js geometry with a live **syntax-highlighted editor** and instant **live preview**. User code executes safely inside an isolated opaque-origin `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) with a strict CSP and a timed classic Web Worker (`1.2s` timeout).
- **Multi-Format Import & Export**:
  - **Import**: `.glb`, `.gltf`, `.obj` (+ `.mtl` & textures), `.stl`, `.ply`, `.fbx`, `.dae`, `.3ds`, `.dxf`, `.hdr` environment maps, `.zip` archives, plus `.psd` and `.c4d` inspection.
  - **Export**: `.glb`, `.obj` (+ `.mtl`), `.stl`, `.3ds`, `.dxf`, `.png` render, `.zip` archive, and Three.js `.js` / `.ts` / `.three.json`.
- **Optimization Suite**: Standard and **Super Optimization** modes with geometry analysis, mathematical primitive reconstruction, preview comparison, and editable localized output filenames.
- **30 Languages**: Full UI localization with English (`en`) as the default language.

## 🚀 Run Locally

**Prerequisites:** Node.js 20+

```bash
git clone https://github.com/Ramalisprogramer/threelender.git
cd threelender
npm install
npm run dev       # Start dev server at http://localhost:3000
```

## 📦 Scripts

```bash
npm run test      # Run engine & sandbox unit tests
npm run lint      # Type-check with TypeScript
npm run build     # Build production bundle into dist/
npm run preview   # Preview the production build locally
```

## ⌨️ Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Q` / `G` / `R` / `S` | Select / Move / Rotate / Scale |
| `Tab` | Toggle Object / Edit mode |
| `X` / `Delete` | Delete selected object or faces |
| `F` | Focus camera on selected object |
| `Shift + D` | Duplicate selected object |
| `Ctrl/Cmd + Z` / `Y` | Undo / Redo |
| `I` | Insert keyframe |
| `Space` | Play / Pause animation |
| `1` / `3` / `7` / `0` | Front / Right / Top / Perspective view |
| `H` | Toggle Zen mode |
| `?` | Open shortcuts panel |

## 🔒 Security Note

All code entered in the **Create Shape with Three.js Code** builder runs inside an isolated `<iframe sandbox="allow-scripts">` with strict CSP (`default-src 'none'; connect-src 'none'; img-src 'none'`) and a classic Web Worker with a hard execution timeout. Only validated geometry payloads are sent back and reconstructed in the main app.

## 🛠️ Tech Stack

- React 19 & TypeScript
- Three.js (WebGL2, OrbitControls, TransformControls, RoomEnvironment, GLTF/OBJ/STL/PLY/FBX/DAE/HDR loaders & exporters)
- Vite 8 & Tailwind CSS 4
- JSZip, ag-psd, Lucide Icons
