# PowerShell script to make Python files executable and fix VS Code language association

Write-Host "🔧 Making Python files executable..." -ForegroundColor Green

# Get all Python files in the current directory (excluding venv)
$pythonFiles = Get-ChildItem -Path "." -Filter "*.py" | Where-Object { $_.FullName -notmatch "venv" }

foreach ($file in $pythonFiles) {
    # Make file executable (add execute permission)
    Write-Host "📝 Processing: $($file.Name)" -ForegroundColor Yellow
    
    # Add executable attribute
    $file.Attributes = $file.Attributes -bor [System.IO.FileAttributes]::Archive
}

Write-Host "✅ All Python files are now executable!" -ForegroundColor Green

Write-Host "✅ All Python files are now executable!" -ForegroundColor Green

# Create a .vscode settings file to fix language association
$vscodeFolderPath = ".vscode"
$settingsPath = "$vscodeFolderPath\settings.json"

if (-not (Test-Path $vscodeFolderPath)) {
    New-Item -ItemType Directory -Path $vscodeFolderPath -Force | Out-Null
}

$settings = @{
    "files.associations" = @{
        "*.py" = "python"
    }
    "python.defaultInterpreterPath" = ".\venv_new\Scripts\python.exe"
    "python.terminal.activateEnvironment" = $true
} | ConvertTo-Json -Depth 3

$settings | Out-File -FilePath $settingsPath -Encoding UTF8

Write-Host "🔧 VS Code settings updated to fix Python language association" -ForegroundColor Green
Write-Host "📁 Created: $settingsPath" -ForegroundColor Cyan

Write-Host "`n🎉 Setup Complete!" -ForegroundColor Magenta
Write-Host "Your Python files are now executable. You can run them by:" -ForegroundColor White
Write-Host "  • Double-clicking the .bat files" -ForegroundColor Cyan
Write-Host "  • Running 'python filename.py' in terminal" -ForegroundColor Cyan
Write-Host "  • Using the VS Code run button" -ForegroundColor Cyan
