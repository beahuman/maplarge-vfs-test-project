# MapLarge Host-Adaptive Virtual File System (VFS)

A `.NET 8` (`net8.0`) Web API + zero-framework **Vanilla JavaScript (ES Modules)** SPA implementing a Host-Adaptive Virtual File System across four cognitive modalities (**Dialog Table + AI Bulk Ops**, **Geo-Temporal Spatial Explorer**, **Semantic File Galaxy**, and **Mappy Agentic Ultra**) embedded over interactive mock host apps (**Raptor Geo-Intelligence** and **Data Studio**).

## Running Locally (.NET 8)
```bash
dotnet build
dotnet run
```
The server starts on `http://localhost:5158` (or `https://localhost:7158`) and serves `wwwroot/index.html` alongside `/api/files/*`.

### Configurable Home Directory
Set `FileBrowser:HomeDirectory` in `appsettings.json` or via environment variable:
```bash
FileBrowser__HomeDirectory=/path/to/root dotnet run
```
Defaults to `SampleRoot` (seeded with 32 realistic MapLarge geospatial, AIS maritime, ADS-B aviation, Sentinel-1 SAR, GeoParquet, Raptor layer, Mission brief, and `SKILL.md` files).

## API Endpoints (`/api/files`)
- `GET /api/files?path=` — Browse folder, breadcrumbs, counts, and byte totals
- `GET /api/files/search?path=&q=&ext=` — Recursive search with extension/size filters
- `GET /api/files/tree` — Full recursive directory tree
- `GET /api/files/spatial?minLon=&minLat=&maxLon=&maxLat=&from=&q=` — Bounding-box & temporal ingest filter
- `GET /api/files/graph` — Semantic knowledge graph (`nodes` + `edges`)
- `GET /api/files/preview?path=` & `GET /api/files/download?path=`
- `POST /api/files/upload?path=`, `POST /api/files/folder`, `POST /api/files/rename`, `POST /api/files/move`, `POST /api/files/copy`, `DELETE /api/files`
- `POST /api/files/plan` & `POST /api/files/plan/execute` — Deterministic NL-to-execution-plan dry run & apply

## Deep-Linkable URL State
All UI state is synced to URL query params (`?host=raptor&vfs=open&mode=dialog&path=...&q=...&sel=...&bbox=...&node=...&theme=dark&shape=semi-rounded`).
