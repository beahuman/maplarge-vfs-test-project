using Microsoft.AspNetCore.Mvc;
using TestProject.Models;
using TestProject.Services;

namespace TestProject.Controllers;

[ApiController]
[Route("api/files")]
public sealed class FilesController : ControllerBase
{
    private readonly VfsService _vfs;

    public FilesController(VfsService vfs)
    {
        _vfs = vfs;
    }

    [HttpGet]
    public IActionResult Browse([FromQuery] string? path = null)
    {
        if (!_vfs.TryResolveSafePath(path, out var fullPath, out var normalizedRel))
            return BadRequest(new { error = "Invalid path." });
        if (!Directory.Exists(fullPath))
            return NotFound(new { error = "Directory not found." });

        return Ok(_vfs.Browse(normalizedRel, fullPath));
    }

    [HttpGet("search")]
    public IActionResult Search(
        [FromQuery] string? path = null,
        [FromQuery] string? q = null,
        [FromQuery] string? ext = null,
        [FromQuery] long? minSize = null,
        [FromQuery] long? maxSize = null)
    {
        if (!_vfs.TryResolveSafePath(path, out var fullPath, out var normalizedRel))
            return BadRequest(new { error = "Invalid path." });
        if (!Directory.Exists(fullPath))
            return NotFound(new { error = "Directory not found." });

        return Ok(_vfs.Search(normalizedRel, fullPath, q, ext, minSize, maxSize));
    }

    [HttpGet("tree")]
    public IActionResult Tree() => Ok(_vfs.GetTree());

    [HttpGet("spatial")]
    public IActionResult Spatial(
        [FromQuery] double? minLon = null,
        [FromQuery] double? minLat = null,
        [FromQuery] double? maxLon = null,
        [FromQuery] double? maxLat = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        [FromQuery] string? q = null)
    {
        return Ok(_vfs.QuerySpatial(minLon, minLat, maxLon, maxLat, from, to, q));
    }

    [HttpGet("graph")]
    public IActionResult Graph() => Ok(_vfs.GetSemanticGraph());

    [HttpGet("preview")]
    public IActionResult Preview([FromQuery] string path)
    {
        if (!_vfs.TryResolveSafePath(path, out var fullPath, out var rel) || !System.IO.File.Exists(fullPath))
            return NotFound(new { error = "File not found." });

        var info = new FileInfo(fullPath);
        const int maxBytes = 65536;
        using var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
        var buf = new byte[Math.Min(info.Length, maxBytes)];
        var read = fs.Read(buf, 0, buf.Length);
        var content = System.Text.Encoding.UTF8.GetString(buf, 0, read);

        return Ok(new
        {
            name = info.Name,
            path = rel,
            sizeBytes = info.Length,
            truncated = info.Length > maxBytes,
            content
        });
    }

    [HttpPost("upload")]
    [RequestSizeLimit(104_857_600)]
    public async Task<IActionResult> Upload([FromQuery] string? path = null, [FromForm] List<IFormFile>? files = null)
    {
        if (!_vfs.TryResolveSafePath(path, out var targetDir, out var normalizedRel))
            return BadRequest(new { error = "Invalid path." });
        if (!Directory.Exists(targetDir))
            return NotFound(new { error = "Target directory not found." });
        if (files is null || files.Count == 0)
            return BadRequest(new { error = "No files provided." });

        var uploaded = new List<object>();
        foreach (var file in files)
        {
            var safeName = Path.GetFileName(file.FileName);
            if (string.IsNullOrWhiteSpace(safeName)) continue;

            var destPath = Path.Combine(targetDir, safeName);
            await using var stream = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None);
            await file.CopyToAsync(stream);
            uploaded.Add(new
            {
                name = safeName,
                path = VfsService.JoinRelPath(normalizedRel, safeName),
                sizeBytes = file.Length
            });
        }

        return Ok(new { uploaded });
    }

    [HttpGet("download")]
    public IActionResult Download([FromQuery] string path)
    {
        if (!_vfs.TryResolveSafePath(path, out var fullPath, out _) || !System.IO.File.Exists(fullPath))
            return NotFound(new { error = "File not found." });

        return PhysicalFile(fullPath, "application/octet-stream", Path.GetFileName(fullPath));
    }

    [HttpPost("folder")]
    public IActionResult CreateFolder([FromQuery] string? path = null, [FromQuery] string name = "")
    {
        var safeName = Path.GetFileName(name.Trim());
        if (string.IsNullOrWhiteSpace(safeName) || safeName is "." or "..")
            return BadRequest(new { error = "Invalid folder name." });
        if (!_vfs.TryResolveSafePath(path, out var parentDir, out var normalizedRel) || !Directory.Exists(parentDir))
            return BadRequest(new { error = "Invalid parent path." });

        var newDir = Path.Combine(parentDir, safeName);
        Directory.CreateDirectory(newDir);
        return Ok(new { name = safeName, path = VfsService.JoinRelPath(normalizedRel, safeName) });
    }

    [HttpPost("rename")]
    public IActionResult Rename([FromBody] VfsRenameRequest req)
    {
        var (ok, error, newPath) = _vfs.Rename(req.Path, req.NewName);
        return ok ? Ok(new { path = newPath }) : BadRequest(new { error });
    }

    [HttpPost("move")]
    public IActionResult Move([FromBody] VfsMoveCopyRequest req)
    {
        var (processed, errors) = _vfs.MoveOrCopy(req.Paths, req.DestinationFolder, isCopy: false, req.Overwrite);
        return Ok(new { moved = processed, errors });
    }

    [HttpPost("copy")]
    public IActionResult Copy([FromBody] VfsMoveCopyRequest req)
    {
        var (processed, errors) = _vfs.MoveOrCopy(req.Paths, req.DestinationFolder, isCopy: true, req.Overwrite);
        return Ok(new { copied = processed, errors });
    }

    [HttpDelete]
    public IActionResult Delete([FromQuery] string? path = null, [FromBody] VfsDeleteRequest? body = null)
    {
        var targets = body?.Paths?.Count > 0
            ? body.Paths
            : (!string.IsNullOrWhiteSpace(path) ? new[] { path } : Array.Empty<string>());
        if (targets.Count == 0)
            return BadRequest(new { error = "No paths provided." });

        var (deleted, errors) = _vfs.DeleteMany(targets);
        return Ok(new { deleted, errors });
    }

    [HttpPost("plan")]
    public IActionResult Plan([FromBody] VfsPlanRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Prompt))
            return BadRequest(new { error = "Prompt is required." });
        return Ok(_vfs.BuildBatchPlan(req));
    }

    [HttpPost("plan/execute")]
    public IActionResult ExecutePlan([FromBody] VfsExecutePlanRequest req)
    {
        var (executed, errors) = _vfs.ExecuteBatchPlan(req.Operations);
        return Ok(new { executed, errors });
    }

    [HttpPost("chat")]
    public IActionResult Chat([FromBody] VfsChatRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Prompt))
            return BadRequest(new { error = "Prompt is required." });
        var plan = _vfs.BuildBatchPlan(new VfsPlanRequest(req.Prompt, req.CurrentPath, req.SelectedPaths));
        var reply = plan.Operations.Count > 0
            ? $"Staged {plan.Operations.Count} {plan.Operations[0].Action} operation(s) for host '{req.Host ?? "raptor"}'. Review and click Approve & Execute."
            : "I searched the VFS index and found no matching file mutations for that query. Try specifying a dataset name, extension, or destination folder.";
        return Ok(new VfsChatResponse(reply, "dotnet-deterministic-planner", plan.Operations.Count > 0 ? plan : null));
    }
}
