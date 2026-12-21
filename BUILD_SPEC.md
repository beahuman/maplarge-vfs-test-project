# BUILD_SPEC — MapLarge Host-Adaptive Virtual File System (VFS)

## 1. Architecture & Dual-Target Parity
- **Primary Evaluation Target (`.NET 8`):** `TestProject.sln` / `TestProject.csproj` (`net8.0`) with `Controllers/FilesController.cs`, `Services/VfsService.cs`, and `Models/VfsModels.cs`, serving the zero-framework Vanilla JS ES-Module SPA from `wwwroot/`.
- **Configurable Root:** `FileBrowser:HomeDirectory` (via `appsettings.json` or `FileBrowser__HomeDirectory` env var, defaulting to `SampleRoot`). Path-traversal hardened via `Path.GetFullPath` + root-separator prefix verification.
- **Cloudflare Preview Target (`cloudflare/worker.js` + `wrangler.toml`):** Serves the exact same `wwwroot/` static assets and implements the exact same `/api/files/*` JSON contract against a seeded MapLarge dataset with in-memory/KV session state so the public `*.workers.dev` URL is 100% interactive.

## 2. REST JSON API Contract (`/api/files`)
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/files?path=` | Browse folder contents, breadcrumbs, `folderCount`, `fileCount`, `totalSizeBytes` |
| `GET` | `/api/files/search?path=&q=&ext=&minSize=&maxSize=` | Recursive search with extension & byte-size filters |
| `GET` | `/api/files/tree` | Full recursive folder tree for sidebar & move/copy pickers |
| `GET` | `/api/files/preview?path=` | Safe text/JSON/GeoJSON/CSV/Markdown preview (up to 64 KB) |
| `GET` | `/api/files/spatial?minLon=&minLat=&maxLon=&maxLat=&from=&to=&q=` | Geo-temporal filter using `.geojson` bbox extraction + `.vfs-meta.json` |
| `GET` | `/api/files/graph` | Semantic knowledge graph (`nodes` with hub scores/clusters + typed `edges`) |
| `POST` | `/api/files/upload?path=` | Multipart upload (`multipart/form-data`, up to 100 MB) |
| `GET` | `/api/files/download?path=` | File download (`application/octet-stream`) |
| `POST` | `/api/files/folder?path=&name=` | Create folder |
| `POST` | `/api/files/rename` | `{ path, newName }` |
| `POST` | `/api/files/move` | `{ paths, destinationFolder, overwrite }` |
| `POST` | `/api/files/copy` | `{ paths, destinationFolder, overwrite }` |
| `DELETE` | `/api/files?path=` or `{ paths }` | Single or batch delete |
| `POST` | `/api/files/plan` | Deterministic NL command → diff-checked execution plan |
| `POST` | `/api/files/plan/execute` | Execute approved batch operations |

## 3. URL Deep-Link Schema
Every UI state is synchronized bidirectionally with `window.location.search`:
`?host=raptor|studio&vfs=open|closed&mode=dialog|spatial|galaxy|ultra&path=<rel>&q=<query>&sel=<comma-paths>&bbox=<minLon,minLat,maxLon,maxLat>&from=<iso>&to=<iso>&node=<path>&theme=dark|light&shape=semi-rounded|rounded|sharp`

## 4. HDS Design Token Contract (`wwwroot/css/tokens.css`)
- **89 Semantic Tokens** (`01 Semantic` Dark & Light modes) via `[data-theme="dark"]` / `[data-theme="light"]`.
- **20 Shape Tokens** (`06 Shape` Semi-rounded, Rounded, Sharp modes) via `[data-shape="semi-rounded" | "rounded" | "sharp"]`.
- **Typography:** Local `@font-face` for `Aktiv Grotesk` (Light, Regular, Medium, Bold) and `Calvert MT Std` (Bold).
- **Zero Emojis:** Crisp inline SVG icons (Phosphor-style) only.

## 5. Four Modalities + Interactive Host Apps
- **Mock Host Apps (`js/host.js`):** Interactive **Raptor Geo-Intelligence** (Canvas tactical map with pan/zoom, live lat/lon cursor, toggleable layers, left toolbar VFS launcher) and **MapLarge Data Studio** (live dataset table & KPIs). "Attach to Host" in any VFS modality adds the dataset live to the active host.
- **Option 1 (`dialogView.js`):** Collapsible tree, sortable/filterable file table, multi-select CRUD, and Deterministic Diff-Checked Bulk Ops drawer.
- **Option 2 (`spatialView.js`):** Single BBox draw-to-filter map + always-expanded Temporal Ingest Scrub timeline in right panel.
- **Option 3 (`galaxyView.js`):** 60fps HTML5 Canvas force-clustered Semantic File Galaxy (labels on top hubs + hover labels) with floating translucent inspector.
- **Option 4 (`ultraView.js`):** Mappy Agentic Driver with collapsible recents/favorites, compact card grid (card selection injects chips into chat), and permission/dry-run approval cards.

## 6. Undesigned System States (`js/modals.js`)
- First-launch Modality Onboarding modal
- Destructive Delete Confirmation modal (exact count + byte total)
- Move/Copy Destination Picker modal with conflict handling (`Overwrite` / `Skip`)
- New Folder & Rename modals with inline validation
- Full-panel Drag-and-Drop Upload Overlay + HDS Toast Stack + File Preview Drawer
