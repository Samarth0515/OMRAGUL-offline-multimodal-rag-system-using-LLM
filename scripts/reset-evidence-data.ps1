# scripts/reset-evidence-data.ps1
param(
    [switch]$Confirm,
    [switch]$DryRun
)

$rootDir = (Get-Item $PSScriptRoot).Parent.FullName

if (-not $Confirm -and -not $DryRun) {
    Write-Host "Error: You must supply either -Confirm or -DryRun to execute the reset." -ForegroundColor Red
    Write-Host "Example: .\scripts\reset-evidence-data.ps1 -DryRun" -ForegroundColor Yellow
    Write-Host "Example: .\scripts\reset-evidence-data.ps1 -Confirm" -ForegroundColor Yellow
    exit 1
}

$pyScript = "$rootDir\scripts\reset_evidence_data.py"

if ($DryRun) {
    python $pyScript --dry-run
} elseif ($Confirm) {
    python $pyScript --confirm
}
