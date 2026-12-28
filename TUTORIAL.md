# Threelender MCP — AI Agent Control Guide (Modeling, Grouping & Animation)

This guide explains how any AI assistant or MCP client can connect to and control **Threelender** in real time—including creating 3D objects, organizing them into groups, building **object & camera animations** with easing/bezier curves, and controlling timeline playback.

---

## 1. Ready-to-Paste AI Control Prompt

Copy and paste the block below directly into your AI assistant when giving it control over Threelender:

```text
You are controlling **Threelender**, a live 3D modeling and animation studio running either as the **Tauri v2 Desktop App** or in the user's browser at http://localhost:3000.

### Transport
Send commands either through the Threelender MCP tools (if configured) or via HTTP POST:
- **Desktop `.exe` Endpoint:** `POST http://127.0.0.1:3847/api/mcp/command` (`GET http://127.0.0.1:3847/api/mcp/health`)
- **Vite Dev Server Endpoint:** `POST http://127.0.0.1:3000/api/mcp/command`
- Header: `Content-Type: application/json`
- Body: `{ "action": "<action_name>", "params": { ... } }`

### Coordinate & Unit Conventions
- Right-handed Y-up coordinate system (Y = up, X = right, Z = toward viewer).
- Units: meters. Default floor plane sits at Y = 0.
- Rotation: radians [rx, ry, rz] (e.g., 90° = 1.5708, 180° = 3.1416, 360° = 6.2832).
- Scale: [sx, sy, sz] (default [1, 1, 1]).
- Timeline: 1-based integer frames (default startFrame = 1, endFrame = 120, fps = 24).
- Primitives (kind): cube, sphere, cylinder, cone, torus, torusKnot, plane, capsule, icosahedron, vase, gear, arch, monkey.
- Modifiers (type): subdivision, twist, bend, taper, noise, smooth, mirror, array, spherify.

### All Supported Actions
1. Scene & Selection:
   - get_scene {} -> returns name, objectCount, selectedIds, groups, fps, startFrame, endFrame, currentFrame, isPlaying, cameraKeyframes, and objects (with id, name, kind, groupId, position, rotation, scale, visible, color, modifiers, keyframes).
   - clear_scene {} -> removes all objects, groups, and camera keyframes.
   - select_objects { ids: string[] } (or { id: string }).

2. Objects & Modifiers:
   - add_object { kind, name?, position?, rotation?, scale?, groupId?, material?: { color?, roughness?, metalness?, emissive?, emissiveIntensity?, opacity?, clearcoat?, transmission?, wireframe?, flatShading?, doubleSided? } } -> returns { id }.
   - update_object { id, name?, position?, rotation?, scale?, visible?, groupId?: string | null, material? }.
   - delete_object { id } or { ids: string[] } (auto-prunes empty groups).
   - add_modifier { id, type }.
   - remove_modifier { id, modifierId? | type? }.

3. Grouping:
   - create_group { ids: string[], name?: string } -> returns { groupId, memberIds }.
   - ungroup { groupId: string } OR { ids: string[] }.
   - rename_group { groupId, name }.
   - set_group_visible { groupId, visible?: boolean }.
   - delete_group { groupId } (deletes group and all its member objects).

4. Object Animation (Keyframes & Easing):
   - set_keyframe { id (or ids), frame, position?, rotation?, scale?, easing?, bezier?: [x1, y1, x2, y2] } -> inserts or updates keyframe (omitted transform fields keep the object's current value).
   - set_keyframes_batch { id, replace?: boolean (default true), keyframes: [{ frame, position?, rotation?, scale?, easing?, bezier? }, ...] } -> best way to author a full animation in one call.
   - move_keyframe { id (or ids), fromFrame, toFrame }.
   - remove_keyframe { id (or ids), frame }.
   - set_keyframe_easing { id (or ids), frame, easing, bezier? }.
   - clear_keyframes { id (or ids) }.

5. Camera Animation:
   - set_camera_keyframe { frame, position: [x,y,z], target: [x,y,z], fov?: number (default 45), easing?, bezier? }.
   - move_camera_keyframe { fromFrame, toFrame }.
   - remove_camera_keyframe { frame }.
   - clear_camera_keyframes {}.

6. Timeline & Playback:
   - get_timeline {} -> returns { fps, startFrame, endFrame, currentFrame, isPlaying }.
   - set_timeline { startFrame?, endFrame?, fps?, currentFrame?, isPlaying? }.

### Supported Easing Names
linear, step,
easeInQuad, easeOutQuad, easeInOutQuad,
easeInCubic, easeOutCubic, easeInOutCubic,
easeInBack, easeOutBack, easeInOutBack,
easeInElastic, easeOutElastic, easeInOutElastic,
easeInBounce, easeOutBounce, easeInOutBounce,
custom (pass bezier: [x1, y1, x2, y2] with x1/x2 in [0, 1] and y1/y2 in [-0.65, 1.65]).

Note: Each keyframe's easing controls the transition FROM that keyframe TO the next keyframe.

### Standard Workflow for Creating Animations
1. Call get_scene first to inspect existing objects, IDs, groups, and timeline bounds.
2. Set fps, startFrame, and endFrame via set_timeline if needed (e.g., 24 fps, 1–120 frames = 5 seconds).
3. Create or update objects, and organize related parts with create_group.
4. For each animated object, call set_keyframes_batch with clear start, mid/contact, and end frames (use easeOutBounce for impacts, easeInOutCubic/easeInOutQuad for smooth motion, easeOutBack for pops, linear for continuous spin).
5. To animate the camera, add 2+ keyframes with set_camera_keyframe specifying position, target, fov, and easing.
6. Jump to key frames (set_timeline { currentFrame: 1, isPlaying: true }) to preview the animation live.
```

---

## 2. Architecture

- **Threelender App:** `C:\Users\User\Downloads\threelender`
- **Desktop `.exe` MCP Bridge (Rust / Tauri v2):** `http://127.0.0.1:3847/api/mcp` (`GET /api/mcp/health`)
- **Vite Dev Server & MCP Bridge:** `http://127.0.0.1:3000/api/mcp`
- **MCP Server (stdio):** `C:\MCP\Threelender-MCP\server.py`
- **Python Runtime (with `mcp` & `httpx`):** `C:\MCP\Blender-MCP\.venv\Scripts\python.exe`

```text
AI / MCP Client  --(stdio)-->  C:\MCP\Threelender-MCP\server.py
                                      |
                                 (HTTP POST)
                                      v
      Desktop .exe: http://127.0.0.1:3847/api/mcp/command
      Vite dev:     http://127.0.0.1:3000/api/mcp/command
                                      |
                                      v
                Threelender Frontend (src/engine/mcpBridge.ts)
```

> **Note:** MCP works natively inside the **Tauri v2 Desktop `.exe`** (`127.0.0.1:3847`) with zero Vite/Node required, and also inside **`npm run dev`** (`127.0.0.1:3000`).

---

## 3. Starting Threelender

```powershell
cd C:\Users\User\Downloads\threelender
npm run dev
```

Open **`http://localhost:3000`** in a browser tab and keep it open while sending commands.

---

## 4. MCP Client Configuration

Add the following entry to your MCP client config (for Antigravity: `C:\Users\User\.gemini\config\mcp_config.json`):

```json
{
  "mcpServers": {
    "threelender": {
      "command": "C:\\MCP\\Blender-MCP\\.venv\\Scripts\\python.exe",
      "args": [
        "C:\\MCP\\Threelender-MCP\\server.py"
      ]
    }
  }
}
```

Restart or reload the MCP client after saving.

> Note: If your existing `server.py` only wraps the original 6 tools, you can either forward any action name directly to `POST http://127.0.0.1:3000/api/mcp/command` or let the AI invoke the HTTP endpoint using the JSON contract above.

---

## 5. Complete Action Reference

| Category | Action | Required / Optional Params |
|---|---|---|
| Scene | `get_scene` | `{}` |
| Scene | `clear_scene` | `{}` |
| Selection | `select_objects` | `ids: string[]` (or `id`) |
| Object | `add_object` | `kind`, `name?`, `position?`, `rotation?`, `scale?`, `groupId?`, `material?` |
| Object | `update_object` | `id`, `name?`, `position?`, `rotation?`, `scale?`, `visible?`, `groupId?`, `material?` |
| Object | `delete_object` | `id` or `ids` |
| Modifier | `add_modifier` | `id`, `type` |
| Modifier | `remove_modifier` | `id`, `modifierId?` or `type?` |
| Grouping | `create_group` | `ids: string[]`, `name?` |
| Grouping | `ungroup` | `groupId` or `ids` |
| Grouping | `rename_group` | `groupId`, `name` |
| Grouping | `set_group_visible` | `groupId`, `visible?` |
| Grouping | `delete_group` | `groupId` |
| Animation | `set_keyframe` | `id` or `ids`, `frame`, `position?`, `rotation?`, `scale?`, `easing?`, `bezier?` |
| Animation | `set_keyframes_batch` | `id`, `replace?`, `keyframes: [...]` |
| Animation | `move_keyframe` | `id` or `ids`, `fromFrame`, `toFrame` |
| Animation | `remove_keyframe` | `id` or `ids`, `frame` |
| Animation | `set_keyframe_easing` | `id` or `ids`, `frame`, `easing`, `bezier?` |
| Animation | `clear_keyframes` | `id` or `ids` |
| Camera | `set_camera_keyframe` | `frame`, `position`, `target`, `fov?`, `easing?`, `bezier?` |
| Camera | `move_camera_keyframe` | `fromFrame`, `toFrame` |
| Camera | `remove_camera_keyframe` | `frame` |
| Camera | `clear_camera_keyframes` | `{}` |
| Timeline | `get_timeline` | `{}` |
| Timeline | `set_timeline` | `startFrame?`, `endFrame?`, `fps?`, `currentFrame?`, `isPlaying?` |

---

## 6. Direct HTTP API Examples (PowerShell)

**Get current scene (including groups, keyframes & timeline state):**
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"get_scene","params":{}}'
```

**Add an object:**
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"add_object","params":{"kind":"sphere","name":"Bounce_Ball","position":[0,3,0],"scale":[0.6,0.6,0.6],"material":{"color":"#00d4ff","roughness":0.2,"metalness":0.7}}}'
```

**Animate the object with a batch of keyframes (replace `<OBJ_ID>`):**
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"set_keyframes_batch","params":{"id":"<OBJ_ID>","replace":true,"keyframes":[{"frame":1,"position":[0,3,0],"scale":[1,1,1],"easing":"easeOutBounce"},{"frame":36,"position":[0,0.6,0],"scale":[1.15,0.85,1.15],"easing":"easeOutQuad"},{"frame":72,"position":[0,2.2,0],"scale":[1,1,1],"easing":"easeInOutCubic"}]}}'
```

**Group multiple objects:**
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"create_group","params":{"ids":["<ID_1>","<ID_2>"],"name":"Hero Props"}}'
```

**Animate the camera and start playback:**
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"set_camera_keyframe","params":{"frame":1,"position":[6,3.5,8],"target":[0,1,0],"fov":42,"easing":"easeInOutCubic"}}'

Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"set_camera_keyframe","params":{"frame":72,"position":[-5,2.5,6],"target":[0,1,0],"fov":38,"easing":"easeInOutCubic"}}'

Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/mcp/command" `
  -Method Post -ContentType "application/json" `
  -Body '{"action":"set_timeline","params":{"startFrame":1,"endFrame":72,"fps":24,"currentFrame":1,"isPlaying":true}}'
```

---

## 7. Outliner Shortcuts Inside Threelender

- **Shift + Click** in the Outliner menu: selects every visible object inclusively between the first and second clicked items (e.g., clicking item 1 then Shift+clicking item 22 selects 1 through 22). Works only in the Outliner menu, not on 3D viewport clicks.
- **Ctrl/Cmd + Click** in the Outliner menu: toggles individual objects in a multi-selection.
- **Ctrl/Cmd + G**: groups the currently selected objects (when 2+ are selected).
- **Ctrl/Cmd + Shift + G**: ungroups the selected objects.
- **Double-click a group name** (or click its pencil icon): rename the group inline.

---

## 8. Troubleshooting

1. **`404 Not Found` on `/api/mcp/command`:**
   - You are likely running `npx serve dist` or an old Vite process. Stop it (`Ctrl+C`) and run `npm run dev`.
2. **`504 Timed out waiting for Threelender browser tab`:**
   - `npm run dev` is running, but no browser tab has `http://localhost:3000` open (or the tab needs a refresh with `F5`).
3. **Different port (e.g. `3001`):**
   - If port `3000` is busy and Vite starts on another port, update `BASE_URL` in `C:\MCP\Threelender-MCP\server.py`.
