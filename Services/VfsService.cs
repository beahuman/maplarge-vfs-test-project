using System.Text.Json;
using System.Text.RegularExpressions;
using TestProject.Models;

namespace TestProject.Services;

public sealed class VfsService
{
    private readonly string _homeRoot;
    private Dictionary<string, MetaEntry>? _metaCache;
    private DateTime _metaCacheTimeUtc;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public VfsService(IConfiguration configuration, IWebHostEnvironment env)
    {
        var configuredRoot = configuration["FileBrowser:HomeDirectory"] ?? "SampleRoot";
        _homeRoot = Path.IsPathRooted(configuredRoot)
            ? Path.GetFullPath(configuredRoot)
            : Path.GetFullPath(Path.Combine(env.ContentRootPath, configuredRoot));
        Directory.CreateDirectory(_homeRoot);
    }

    public string HomeRoot => _homeRoot;

    public bool TryResolveSafePath(string? relativePath, out string fullPath, out string normalizedRel)
    {
        var clean = (relativePath ?? string.Empty).Replace('\\', '/').Trim().Trim('/');
        fullPath = Path.GetFullPath(Path.Combine(_homeRoot, clean));
        var rootWithSep = _homeRoot.EndsWith(Path.DirectorySeparatorChar)
            ? _homeRoot
            : _homeRoot + Path.DirectorySeparatorChar;

        if (fullPath != _homeRoot && !fullPath.StartsWith(rootWithSep, StringComparison.Ordinal))
        {
            normalizedRel = string.Empty;
            return false;
        }
        normalizedRel = ToRelPath(fullPath);
        return true;
    }

    public VfsBrowseResponse Browse(string normalizedRel, string fullPath)
    {
        var meta = LoadMetadata();
        var dirInfo = new DirectoryInfo(fullPath);

        var folders = dirInfo.GetDirectories()
            .Where(d => !d.Name.StartsWith('.'))
            .OrderBy(d => d.Name, StringComparer.OrdinalIgnoreCase)
            .Select(d => new VfsFolderItem(
                d.Name,
                JoinRelPath(normalizedRel, d.Name),
                d.LastWriteTimeUtc,
                SafeCountEntries(d)
            ))
            .ToList();

        var files = dirInfo.GetFiles()
            .Where(f => !f.Name.StartsWith('.'))
            .OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase)
            .Select(f => ToFileItem(f, meta))
            .ToList();

        return new VfsBrowseResponse(
            normalizedRel,
            GetParentRelPath(normalizedRel),
            folders,
            files,
            folders.Count,
            files.Count,
            files.Sum(f => f.SizeBytes)
        );
    }

    public VfsBrowseResponse Search(string normalizedRel, string fullPath, string? q, string? ext, long? minSize, long? maxSize)
    {
        var meta = LoadMetadata();
        var query = (q ?? string.Empty).Trim();
        var extFilter = (ext ?? string.Empty).Trim().TrimStart('.').ToLowerInvariant();
        var rootInfo = new DirectoryInfo(fullPath);

        var folders = rootInfo.EnumerateDirectories("*", SearchOption.AllDirectories)
            .Where(d => !d.Name.StartsWith('.') &&
                        (string.IsNullOrEmpty(query) || d.Name.Contains(query, StringComparison.OrdinalIgnoreCase)))
            .OrderBy(d => d.FullName, StringComparer.OrdinalIgnoreCase)
            .Select(d => new VfsFolderItem(d.Name, ToRelPath(d.FullName), d.LastWriteTimeUtc, SafeCountEntries(d)))
            .ToList();

        var files = rootInfo.EnumerateFiles("*", SearchOption.AllDirectories)
            .Where(f => !f.Name.StartsWith('.'))
            .Select(f => ToFileItem(f, meta))
            .Where(f =>
                (string.IsNullOrEmpty(query) ||
                 f.Name.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                 f.Path.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                 f.Tags.Any(t => t.Contains(query, StringComparison.OrdinalIgnoreCase))) &&
                (string.IsNullOrEmpty(extFilter) || f.Extension.Equals(extFilter, StringComparison.OrdinalIgnoreCase)) &&
                (!minSize.HasValue || f.SizeBytes >= minSize.Value) &&
                (!maxSize.HasValue || f.SizeBytes <= maxSize.Value))
            .OrderBy(f => f.Path, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new VfsBrowseResponse(
            normalizedRel,
            GetParentRelPath(normalizedRel),
            folders,
            files,
            folders.Count,
            files.Count,
            files.Sum(f => f.SizeBytes),
            query
        );
    }

    public VfsTreeNode GetTree()
    {
        return BuildTreeNode(new DirectoryInfo(_homeRoot), "Home", string.Empty);
    }

    public VfsBrowseResponse QuerySpatial(double? minLon, double? minLat, double? maxLon, double? maxLat, DateTime? fromUtc, DateTime? toUtc, string? q)
    {
        var meta = LoadMetadata();
        var query = (q ?? string.Empty).Trim();
        var rootInfo = new DirectoryInfo(_homeRoot);
        var hasBbox = minLon.HasValue && minLat.HasValue && maxLon.HasValue && maxLat.HasValue;

        var files = rootInfo.EnumerateFiles("*", SearchOption.AllDirectories)
            .Where(f => !f.Name.StartsWith('.'))
            .Select(f => ToFileItem(f, meta))
            .Where(f =>
            {
                if (!string.IsNullOrEmpty(query) &&
                    !f.Name.Contains(query, StringComparison.OrdinalIgnoreCase) &&
                    !f.Tags.Any(t => t.Contains(query, StringComparison.OrdinalIgnoreCase)))
                {
                    return false;
                }
                if (fromUtc.HasValue && f.ModifiedUtc < fromUtc.Value) return false;
                if (toUtc.HasValue && f.ModifiedUtc > toUtc.Value) return false;
                if (hasBbox)
                {
                    if (f.Bbox is null || f.Bbox.Length != 4) return false;
                    var overlaps = f.Bbox[0] <= maxLon!.Value && f.Bbox[2] >= minLon!.Value &&
                                   f.Bbox[1] <= maxLat!.Value && f.Bbox[3] >= minLat!.Value;
                    if (!overlaps) return false;
                }
                return true;
            })
            .OrderByDescending(f => f.ModifiedUtc)
            .ToList();

        return new VfsBrowseResponse(
            string.Empty,
            null,
            Array.Empty<VfsFolderItem>(),
            files,
            0,
            files.Count,
            files.Sum(f => f.SizeBytes),
            query
        );
    }

    public VfsGraphResponse GetSemanticGraph()
    {
        var meta = LoadMetadata();
        var rootInfo = new DirectoryInfo(_homeRoot);
        var nodes = new List<VfsGraphNode>
        {
            new("root", "MapLarge VFS", "", "folder", "core", 100, 0, null, new[] { "root" })
        };
        var edges = new List<VfsGraphEdge>();
        var knownPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var dir in rootInfo.EnumerateDirectories("*", SearchOption.AllDirectories).Where(d => !d.Name.StartsWith('.')))
        {
            var rel = ToRelPath(dir.FullName);
            knownPaths.Add(rel);
            var parentRel = GetParentRelPath(rel);
            var parentId = string.IsNullOrEmpty(parentRel) ? "root" : $"dir:{parentRel}";
            nodes.Add(new VfsGraphNode($"dir:{rel}", dir.Name, rel, "folder", GuessCluster(rel), 72, 0, null, new[] { "folder" }));
            edges.Add(new VfsGraphEdge(parentId, $"dir:{rel}", "contains"));
        }

        foreach (var file in rootInfo.EnumerateFiles("*", SearchOption.AllDirectories).Where(f => !f.Name.StartsWith('.')))
        {
            var item = ToFileItem(file, meta);
            knownPaths.Add(item.Path);
            var parentRel = GetParentRelPath(item.Path);
            var parentId = string.IsNullOrEmpty(parentRel) ? "root" : $"dir:{parentRel}";
            nodes.Add(new VfsGraphNode(
                $"file:{item.Path}",
                item.Name,
                item.Path,
                "file",
                item.Cluster,
                item.HubScore,
                item.SizeBytes,
                item.Bbox,
                item.Tags
            ));
            edges.Add(new VfsGraphEdge(parentId, $"file:{item.Path}", "contains"));
        }

        foreach (var (filePath, entry) in meta)
        {
            if (!knownPaths.Contains(filePath) || entry.Links is null) continue;
            foreach (var target in entry.Links)
            {
                if (knownPaths.Contains(target))
                {
                    edges.Add(new VfsGraphEdge($"file:{filePath}", $"file:{target}", "references"));
                }
            }
        }

        return new VfsGraphResponse(nodes, edges);
    }

    public (bool ok, string? error, string? newPath) Rename(string relPath, string newName)
    {
        var safeName = Path.GetFileName((newName ?? string.Empty).Trim());
        if (string.IsNullOrWhiteSpace(safeName) || safeName is "." or ".." || safeName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
        {
            return (false, "Invalid new name.", null);
        }
        if (!TryResolveSafePath(relPath, out var fullPath, out var normalizedRel) || string.IsNullOrEmpty(normalizedRel))
        {
            return (false, "Invalid source path.", null);
        }

        var parentDir = Path.GetDirectoryName(fullPath);
        if (string.IsNullOrEmpty(parentDir)) return (false, "Invalid parent directory.", null);
        var destFull = Path.Combine(parentDir, safeName);
        if (File.Exists(destFull) || Directory.Exists(destFull))
        {
            return (false, $"'{safeName}' already exists in this folder.", null);
        }

        if (File.Exists(fullPath))
        {
            File.Move(fullPath, destFull);
            return (true, null, ToRelPath(destFull));
        }
        if (Directory.Exists(fullPath))
        {
            Directory.Move(fullPath, destFull);
            return (true, null, ToRelPath(destFull));
        }
        return (false, "Item not found.", null);
    }

    public (int processed, List<string> errors) MoveOrCopy(IReadOnlyList<string> paths, string destFolderRel, bool isCopy, bool overwrite)
    {
        var errors = new List<string>();
        if (!TryResolveSafePath(destFolderRel, out var destDirFull, out _))
        {
            errors.Add("Invalid destination folder.");
            return (0, errors);
        }
        Directory.CreateDirectory(destDirFull);

        var processed = 0;
        foreach (var rawPath in paths)
        {
            if (!TryResolveSafePath(rawPath, out var srcFull, out var srcRel) || string.IsNullOrEmpty(srcRel))
            {
                errors.Add($"Invalid path: {rawPath}");
                continue;
            }
            var name = Path.GetFileName(srcFull);
            var targetFull = Path.Combine(destDirFull, name);

            if (string.Equals(srcFull, targetFull, StringComparison.Ordinal))
            {
                if (!isCopy) continue;
                targetFull = GetUniqueCopyPath(destDirFull, name);
            }
            else if ((File.Exists(targetFull) || Directory.Exists(targetFull)) && !overwrite)
            {
                if (isCopy)
                {
                    targetFull = GetUniqueCopyPath(destDirFull, name);
                }
                else
                {
                    errors.Add($"Conflict: '{name}' already exists in destination.");
                    continue;
                }
            }

            if (File.Exists(srcFull))
            {
                if (isCopy) File.Copy(srcFull, targetFull, overwrite: true);
                else
                {
                    if (File.Exists(targetFull) && overwrite) File.Delete(targetFull);
                    File.Move(srcFull, targetFull);
                }
                processed++;
            }
            else if (Directory.Exists(srcFull))
            {
                if (targetFull.StartsWith(srcFull + Path.DirectorySeparatorChar, StringComparison.Ordinal))
                {
                    errors.Add($"Cannot move/copy folder '{name}' into itself.");
                    continue;
                }
                if (isCopy) CopyDirectoryRecursive(srcFull, targetFull);
                else
                {
                    if (Directory.Exists(targetFull) && overwrite) Directory.Delete(targetFull, true);
                    Directory.Move(srcFull, targetFull);
                }
                processed++;
            }
            else
            {
                errors.Add($"Not found: {srcRel}");
            }
        }
        return (processed, errors);
    }

    public (int deleted, List<string> errors) DeleteMany(IReadOnlyList<string> paths)
    {
        var deleted = 0;
        var errors = new List<string>();
        foreach (var p in paths)
        {
            if (!TryResolveSafePath(p, out var fullPath, out var rel) || string.IsNullOrEmpty(rel))
            {
                errors.Add($"Cannot delete root or invalid path: {p}");
                continue;
            }
            if (File.Exists(fullPath)) { File.Delete(fullPath); deleted++; }
            else if (Directory.Exists(fullPath)) { Directory.Delete(fullPath, recursive: true); deleted++; }
            else errors.Add($"Not found: {rel}");
        }
        return (deleted, errors);
    }

    public VfsBatchPlan BuildBatchPlan(VfsPlanRequest req)
    {
        var prompt = (req.Prompt ?? string.Empty).Trim();
        var lower = prompt.ToLowerInvariant();
        var ops = new List<VfsBatchOperation>();
        var allFiles = Search(string.Empty, _homeRoot, null, null, null, null).Files;
        var selectedSet = new HashSet<string>(req.SelectedPaths ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);

        // Extract optional extension filters (supports multi-extension prompts like "CSVs and notebooks")
        var exts = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var candidate in new[] { "geojson", "parquet", "json", "csv", "tif", "pmtiles", "ipynb", "md", "txt" })
        {
            if (lower.Contains(candidate)) exts.Add(candidate);
        }
        if (lower.Contains("notebook")) exts.Add("ipynb");

        // Extract optional destination folder ("to <folder>" or "into <folder>")
        var destMatch = Regex.Match(prompt, @"\b(?:to|into)\s+([a-zA-Z0-9_\-\/\.]+)", RegexOptions.IgnoreCase);
        var destFolder = destMatch.Success ? destMatch.Groups[1].Value.Trim('/') : "archive";
        if (destFolder.Equals("archive/2025", StringComparison.OrdinalIgnoreCase)) destFolder = "archive";

        var currentRel = (req.CurrentPath ?? string.Empty).Trim('/');

        // Filter candidate files
        var candidates = selectedSet.Count > 0
            ? allFiles.Where(f => selectedSet.Contains(f.Path)).ToList()
            : allFiles.Where(f =>
                (exts.Count == 0 || exts.Contains(f.Extension)) &&
                (!lower.Contains("norfolk") || f.Path.Contains("norfolk", StringComparison.OrdinalIgnoreCase)) &&
                (!lower.Contains("hormuz") || f.Path.Contains("hormuz", StringComparison.OrdinalIgnoreCase)) &&
                (!lower.Contains("ais") || f.Path.Contains("ais", StringComparison.OrdinalIgnoreCase)) &&
                (!lower.Contains("sar") || f.Path.Contains("sar", StringComparison.OrdinalIgnoreCase)) &&
                (!lower.Contains("california") || f.Path.Contains("california", StringComparison.OrdinalIgnoreCase)) &&
                (!lower.Contains("wildfire") || f.Path.Contains("wildfire", StringComparison.OrdinalIgnoreCase) || f.Path.Contains("fire_", StringComparison.OrdinalIgnoreCase)) &&
                (exts.Count > 0 || string.IsNullOrEmpty(currentRel) || lower.Contains("all") || f.Path.StartsWith(currentRel, StringComparison.OrdinalIgnoreCase))
            ).ToList();

        if (lower.Contains("create folder") || lower.Contains("mkdir"))
        {
            var folderNameMatch = Regex.Match(prompt, @"(?:folder|mkdir)\s+([a-zA-Z0-9_\-\/]+)", RegexOptions.IgnoreCase);
            var folderPath = folderNameMatch.Success ? folderNameMatch.Groups[1].Value.Trim('/') : "missions/new-mission";
            ops.Add(new VfsBatchOperation(
                Guid.NewGuid().ToString("N")[..8],
                "mkdir",
                folderPath,
                folderPath,
                $"Create directory '{folderPath}'",
                0
            ));
            return new VfsBatchPlan(Guid.NewGuid().ToString("N")[..8], prompt, $"Create folder '{folderPath}'", "low", ops);
        }

        var action = lower.Contains("delete") || lower.Contains("remove") ? "delete"
            : lower.Contains("copy") || lower.Contains("duplicate") || lower.Contains("backup") ? "copy"
            : lower.Contains("attach") || lower.Contains("stage") || lower.Contains("load") ? "attach"
            : "move";

        if (action == "attach")
        {
            foreach (var f in candidates.Take(8))
            {
                ops.Add(new VfsBatchOperation(
                    Guid.NewGuid().ToString("N")[..8],
                    "attach",
                    f.Path,
                    "host-viewport",
                    $"Stage '{f.Name}' into active Host Viewport",
                    f.SizeBytes
                ));
            }
            return new VfsBatchPlan(Guid.NewGuid().ToString("N")[..8], prompt, $"Stage {ops.Count} dataset(s) into Host Viewport", "low", ops);
        }

        foreach (var f in candidates.Take(12))
        {
            var target = action == "delete" ? null : JoinRelPath(destFolder, f.Name);
            if (action == "move" && string.Equals(f.Path, target, StringComparison.OrdinalIgnoreCase)) continue;
            ops.Add(new VfsBatchOperation(
                Guid.NewGuid().ToString("N")[..8],
                action,
                f.Path,
                target,
                action == "delete" ? $"Permanently delete '{f.Path}'" : $"{char.ToUpper(action[0])}{action[1..]} '{f.Name}' → '{destFolder}/'",
                f.SizeBytes
            ));
        }

        var risk = action == "delete" ? "high" : "medium";
        var summary = ops.Count == 0
            ? "No matching files found for that plan."
            : $"{ops.Count} {action} operation(s) staged for diff-checked execution.";
        return new VfsBatchPlan(Guid.NewGuid().ToString("N")[..8], prompt, summary, risk, ops);
    }

    public (int executed, List<string> errors) ExecuteBatchPlan(IReadOnlyList<VfsBatchOperation> operations)
    {
        var executed = 0;
        var errors = new List<string>();
        foreach (var op in operations.Where(o => o.Selected))
        {
            switch (op.Action.ToLowerInvariant())
            {
                case "mkdir":
                {
                    if (TryResolveSafePath(op.SourcePath, out var dirFull, out _))
                    {
                        Directory.CreateDirectory(dirFull);
                        executed++;
                    }
                    else errors.Add($"Invalid folder path: {op.SourcePath}");
                    break;
                }
                case "move":
                case "copy":
                {
                    var destDir = GetParentRelPath(op.TargetPath ?? string.Empty) ?? string.Empty;
                    var (cnt, errs) = MoveOrCopy(new[] { op.SourcePath }, destDir, op.Action == "copy", overwrite: false);
                    executed += cnt;
                    errors.AddRange(errs);
                    break;
                }
                case "delete":
                {
                    var (cnt, errs) = DeleteMany(new[] { op.SourcePath });
                    executed += cnt;
                    errors.AddRange(errs);
                    break;
                }
                case "attach":
                    executed++;
                    break;
                default:
                    errors.Add($"Unknown operation: {op.Action}");
                    break;
            }
        }
        return (executed, errors);
    }

    private VfsTreeNode BuildTreeNode(DirectoryInfo dir, string name, string relPath)
    {
        var fileCount = dir.GetFiles().Count(f => !f.Name.StartsWith('.'));
        var children = dir.GetDirectories()
            .Where(d => !d.Name.StartsWith('.'))
            .OrderBy(d => d.Name, StringComparer.OrdinalIgnoreCase)
            .Select(d => BuildTreeNode(d, d.Name, JoinRelPath(relPath, d.Name)))
            .ToList();
        return new VfsTreeNode(name, relPath, fileCount, children);
    }

    private VfsFileItem ToFileItem(FileInfo f, Dictionary<string, MetaEntry> meta)
    {
        var rel = ToRelPath(f.FullName);
        meta.TryGetValue(rel, out var entry);
        var ext = f.Extension.TrimStart('.').ToLowerInvariant();
        var bbox = entry?.Bbox;
        if (bbox is null && ext == "geojson")
        {
            bbox = TryExtractGeoJsonBbox(f.FullName);
        }
        var modified = entry?.IngestedUtc ?? f.LastWriteTimeUtc;
        var tags = entry?.Tags ?? new[] { string.IsNullOrEmpty(ext) ? "file" : ext };
        var cluster = entry?.Cluster ?? GuessCluster(rel);
        var hub = entry?.Hub ?? 50;
        return new VfsFileItem(f.Name, rel, ext, f.Length, modified, bbox, tags, cluster, hub);
    }

    private Dictionary<string, MetaEntry> LoadMetadata()
    {
        var metaFile = Path.Combine(_homeRoot, ".vfs-meta.json");
        if (!File.Exists(metaFile)) return new Dictionary<string, MetaEntry>(StringComparer.OrdinalIgnoreCase);

        var lastWrite = File.GetLastWriteTimeUtc(metaFile);
        if (_metaCache is not null && lastWrite <= _metaCacheTimeUtc)
        {
            return _metaCache;
        }

        try
        {
            var json = File.ReadAllText(metaFile);
            var parsed = JsonSerializer.Deserialize<Dictionary<string, MetaEntry>>(json, JsonOpts);
            _metaCache = parsed is not null
                ? new Dictionary<string, MetaEntry>(parsed, StringComparer.OrdinalIgnoreCase)
                : new Dictionary<string, MetaEntry>(StringComparer.OrdinalIgnoreCase);
            _metaCacheTimeUtc = lastWrite;
        }
        catch
        {
            _metaCache = new Dictionary<string, MetaEntry>(StringComparer.OrdinalIgnoreCase);
        }
        return _metaCache;
    }

    private static double[]? TryExtractGeoJsonBbox(string filePath)
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(filePath));
            double minX = double.MaxValue, minY = double.MaxValue, maxX = double.MinValue, maxY = double.MinValue;
            void Walk(JsonElement el)
            {
                if (el.ValueKind == JsonValueKind.Array && el.GetArrayLength() >= 2 &&
                    el[0].ValueKind == JsonValueKind.Number && el[1].ValueKind == JsonValueKind.Number)
                {
                    var x = el[0].GetDouble();
                    var y = el[1].GetDouble();
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                    return;
                }
                if (el.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in el.EnumerateArray()) Walk(item);
                }
                else if (el.ValueKind == JsonValueKind.Object)
                {
                    foreach (var prop in el.EnumerateObject()) Walk(prop.Value);
                }
            }
            Walk(doc.RootElement);
            return minX <= maxX ? new[] { minX, minY, maxX, maxY } : null;
        }
        catch
        {
            return null;
        }
    }

    private static string GuessCluster(string relPath)
    {
        var lower = relPath.ToLowerInvariant();
        if (lower.Contains("ais") || lower.Contains("maritime")) return "maritime";
        if (lower.Contains("adsb") || lower.Contains("aviation")) return "aviation";
        if (lower.Contains("sar")) return "sar";
        if (lower.Contains("geoparquet")) return "geoparquet";
        if (lower.Contains("raptor")) return "raptor";
        if (lower.Contains("skill")) return "skills";
        if (lower.Contains("mission")) return "missions";
        return "configs";
    }

    private static int SafeCountEntries(DirectoryInfo d)
    {
        try { return d.EnumerateFileSystemInfos().Count(e => !e.Name.StartsWith('.')); }
        catch { return 0; }
    }

    private static string GetUniqueCopyPath(string dir, string fileName)
    {
        var stem = Path.GetFileNameWithoutExtension(fileName);
        var ext = Path.GetExtension(fileName);
        var idx = 1;
        string candidate;
        do
        {
            candidate = Path.Combine(dir, $"{stem}_copy{idx}{ext}");
            idx++;
        } while (File.Exists(candidate) || Directory.Exists(candidate));
        return candidate;
    }

    private static void CopyDirectoryRecursive(string srcDir, string destDir)
    {
        Directory.CreateDirectory(destDir);
        foreach (var file in Directory.GetFiles(srcDir))
        {
            File.Copy(file, Path.Combine(destDir, Path.GetFileName(file)), overwrite: true);
        }
        foreach (var sub in Directory.GetDirectories(srcDir))
        {
            CopyDirectoryRecursive(sub, Path.Combine(destDir, Path.GetFileName(sub)));
        }
    }

    public string ToRelPath(string fullPath)
    {
        var rel = Path.GetRelativePath(_homeRoot, fullPath).Replace('\\', '/');
        return rel == "." ? string.Empty : rel;
    }

    public static string JoinRelPath(string baseRel, string name) =>
        string.IsNullOrEmpty(baseRel) ? name : $"{baseRel}/{name}";

    public static string? GetParentRelPath(string rel)
    {
        if (string.IsNullOrEmpty(rel)) return null;
        var idx = rel.LastIndexOf('/');
        return idx < 0 ? string.Empty : rel[..idx];
    }

    private sealed class MetaEntry
    {
        public double[]? Bbox { get; set; }
        public DateTime? IngestedUtc { get; set; }
        public string[]? Tags { get; set; }
        public string? Cluster { get; set; }
        public int? Hub { get; set; }
        public string[]? Links { get; set; }
    }
}
