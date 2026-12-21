namespace TestProject.Models;

public sealed record VfsFolderItem(
    string Name,
    string Path,
    DateTime ModifiedUtc,
    int ItemCount
);

public sealed record VfsFileItem(
    string Name,
    string Path,
    string Extension,
    long SizeBytes,
    DateTime ModifiedUtc,
    double[]? Bbox,
    string[] Tags,
    string Cluster,
    int HubScore
);

public sealed record VfsBrowseResponse(
    string Path,
    string? ParentPath,
    IReadOnlyList<VfsFolderItem> Folders,
    IReadOnlyList<VfsFileItem> Files,
    int FolderCount,
    int FileCount,
    long TotalSizeBytes,
    string? Query = null
);

public sealed record VfsTreeNode(
    string Name,
    string Path,
    int FileCount,
    IReadOnlyList<VfsTreeNode> Children
);

public sealed record VfsGraphNode(
    string Id,
    string Label,
    string Path,
    string Kind,
    string Cluster,
    int HubScore,
    long SizeBytes,
    double[]? Bbox,
    string[] Tags
);

public sealed record VfsGraphEdge(
    string Source,
    string Target,
    string Relation
);

public sealed record VfsGraphResponse(
    IReadOnlyList<VfsGraphNode> Nodes,
    IReadOnlyList<VfsGraphEdge> Edges
);

public sealed record VfsRenameRequest(string Path, string NewName);

public sealed record VfsMoveCopyRequest(
    IReadOnlyList<string> Paths,
    string DestinationFolder,
    bool Overwrite = false
);

public sealed record VfsDeleteRequest(IReadOnlyList<string> Paths);

public sealed record VfsPlanRequest(
    string Prompt,
    string? CurrentPath = null,
    IReadOnlyList<string>? SelectedPaths = null
);

public sealed record VfsBatchOperation(
    string OpId,
    string Action,
    string SourcePath,
    string? TargetPath,
    string Reason,
    long SizeBytes,
    bool Selected = true
);

public sealed record VfsBatchPlan(
    string PlanId,
    string Prompt,
    string Summary,
    string RiskLevel,
    IReadOnlyList<VfsBatchOperation> Operations
);

public sealed record VfsExecutePlanRequest(
    IReadOnlyList<VfsBatchOperation> Operations
);

public sealed record VfsChatRequest(
    string Prompt,
    string? Host = "raptor",
    string? CurrentPath = null,
    IReadOnlyList<string>? SelectedPaths = null
);

public sealed record VfsChatResponse(
    string Reply,
    string Model,
    VfsBatchPlan? Plan
);
