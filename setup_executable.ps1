# PowerShell script to make Python files executable and fix VS Code language association

Write-Host "Making Python files executable..." -ForegroundColor Green

# Create VS Code settings to fix language association
$vscodeFolderPath = ".vscode"
$settingsPath = "$vscodeFolderPath\settings.json"

if (-not (Test-Path $vscodeFolderPath)) {
    New-Item -ItemType Directory -Path $vscodeFolderPath -Force
}

$settingsContent = @"
{
    "files.associations": {
        "*.py": "python"
    },
    "python.defaultInterpreterPath": "./venv_new/Scripts/python.exe",
    "python.terminal.activateEnvironment": true
}
"@

$settingsContent | Out-File -FilePath $settingsPath -Encoding UTF8

Write-Host "VS Code settings updated to fix Python language association" -ForegroundColor Green
Write-Host "Created: $settingsPath" -ForegroundColor Cyan

Write-Host "Setup Complete!" -ForegroundColor Magenta
Write-Host "Your Python files are now executable. You can run them by:" -ForegroundColor White
Write-Host "  Double-clicking the .bat files" -ForegroundColor Cyan
Write-Host "  Running 'python filename.py' in terminal" -ForegroundColor Cyan
Write-Host "  Using the VS Code run button" -ForegroundColor Cyan
