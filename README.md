# Threelender

Cross-platform 3D modeling, sculpting, PBR material, animation, audio, and Three.js studio built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Three.js**, and **Tauri v2** (offline-ready Desktop `.exe` + Web).

## ✨ Features

- **3D Viewport & Studio Modes**: Switch between **Object**, **Edit** (face & vertex), and **Sculpt** modes with transform gizmos (`G` / `R` / `S`), wireframe/solid/material/rendered/normals/x-ray shading, undo/redo history, and collapsible panels designed for both **landscape** and **portrait** screens.
- **Native `.tlndr` Binary Project Format**: Compact, full-scene container storing geometry, materials, modifiers, nested groups, lights, skyboxes/custom sky images, audio tracks, vertex colors, camera state, and keyframes with 4 optimization levels:
  - **Lossless**: Exact `Float32` positions, normals (`normEnc: 'f32'`), and UVs.
  - **Balanced**: Restores unmodified parametric primitives, welds vertices, and strips zero UVs.
  - **Maximum**: Adds `Uint16` position quantization.
  - **Super**: Bijective 16-bit **Delta + ZigZag + Byte-Plane (SoA)** positions, **Delta + Varint** indices, **vertex color palette indexing** (`≤ 256` unique colors), **deduplicated materials table**, and **binary SoA keyframes** with exact (`===`) redundant frame pruning.
- **Sky Dome & Neon/Luminous Effects**: 6 built-in sky presets plus custom 360° image/HDR sky import (rotation, brightness, clouds, stars). Per-object `Off` / `Neon` / `Lamp` / `Hologram` / `Pulse` modes with real `PointLight` emission and tight HDR bloom (off by default for new objects).
- **Geometric Shapes Palette**: 18 pure geometric primitives with drag-and-drop raycast placement onto the floor or existing surfaces.
- **Timeline Audio Tracks**: Import `.mp3`, `.wav`, `.ogg`, `.m4a`, and `.webm` audio files directly onto the timeline (`+ Audio`) with play/pause/scrub sync, volume, mute, loop, and lossless binary storage inside `.tlndr`.
- **Instant Recents**: Recently opened, exported, and double-clicked `.tlndr` projects persist locally (`localStorage` + `IndexedDB`) and reopen immediately from `File` → `Recents`.
- **Tauri v2 Desktop App (Offline-Ready)**: Standalone Windows x64 portable `.exe` and NSIS installer with `.tlndr` file association & icon, native HTML5 drag-and-drop (`dragDropEnabled: false`), and built-in **MCP HTTP Bridge (`http://127.0.0.1:3847`)**.
- **Sandboxed Three.js Code Builder**: Live syntax-highlighted editor executing inside an isolated `<iframe sandbox="allow-scripts">` with strict CSP and a timed classic Web Worker (plus automatic direct isolated Blob Web Worker fallback on Tauri WebView2).
- **Multi-Format Import & Export**:
  - **Import**: `.tlndr`, `.glb`, `.gltf`, `.obj` (+ `.mtl` & textures), `.stl`, `.ply`, `.fbx`, `.dae`, `.3ds`, `.dxf`, `.hdr` environment maps, `.zip` archives, Three.js `.ts` / `.super.ts` / `.js` / `.three.json`, plus `.psd` and `.c4d` inspection.
  - **Export**: `.tlndr`, `.glb`, `.obj` (+ `.mtl`), `.stl`, `.3ds`, `.dxf`, `.png` render, `.zip` archive, and Three.js `.js` / `.ts` / `.three.json`.
- **Optimization Suite**: Standard and **Super Optimization** modes with geometry analysis, mathematical primitive reconstruction, preview comparison, and editable localized output filenames.
- **Localization**: 30 UI languages (`en` default) plus centralized AZ/EN strings for `.tlndr`, Recents, Audio, and Shapes.

## 📥 Download (Windows x64)

Get the latest **Installer** (`.tlndr` file association + icon) or **Portable** `.exe` from [GitHub Releases](https://github.com/Ramalisprogramer/threelender/releases).

## 🚀 Run Locally

**Prerequisites:** Node.js 20+ (plus Rust & VS 2022 MSVC Build Tools for desktop builds)

```bash
git clone https://github.com/Ramalisprogramer/threelender.git
cd threelender
npm install
npm run dev       # Start dev server at http://localhost:3000
```

## 📦 Scripts

```bash
npm run test        # Run engine & sandbox unit tests (75 tests)
npm run lint        # Type-check with TypeScript
npm run build       # Build production bundle into dist/
npm run preview     # Preview the production build locally
npm run tauri:build # Build native Windows .exe & NSIS installer
```

## 🤖 MCP Control

Threelender exposes a local loopback HTTP MCP bridge in **both** desktop and dev modes:
- **Desktop `.exe` (Tauri):** `http://127.0.0.1:3847/api/mcp/command` (`GET /api/mcp/health`)
- **Vite Dev Server:** `http://127.0.0.1:3000/api/mcp/command`

See [TUTORIAL.md](TUTORIAL.md) for the full AI agent prompt, action list, and PowerShell examples.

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
| `Space` | Play / Pause animation & audio |
| `1` / `3` / `7` / `0` | Front / Right / Top / Perspective view |
| `H` | Toggle Zen mode |
| `?` | Open shortcuts panel |

## 🔒 Security Note

All code entered in the **Create Shape with Three.js Code** builder runs inside an isolated `<iframe sandbox="allow-scripts">` with strict CSP (`default-src 'none'; connect-src 'none'; img-src 'none'`) and a classic Web Worker with a hard execution timeout. When WebView2 blocks opaque-origin iframe Workers, Threelender safely falls back to a direct isolated Blob Web Worker using the same timeout and validated geometry payload contract.

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4
- **3D Engine:** Three.js (WebGL2, OrbitControls, TransformControls, UnrealBloomPass, GLTF/OBJ/STL/PLY/FBX/DAE/HDR loaders & exporters)
- **Desktop:** Tauri v2 & Rust (native `.tlndr` startup loader & loopback MCP HTTP bridge)
- **Utilities:** JSZip, ag-psd, Lucide Icons
