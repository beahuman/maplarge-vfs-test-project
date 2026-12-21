using TestProject.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddSingleton<VfsService>();

var app = builder.Build();

// Ensure HomeRoot is initialized on startup
app.Services.GetRequiredService<VfsService>();

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapControllers();

app.Run();
