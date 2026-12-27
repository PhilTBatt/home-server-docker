#Requires -Version 5.1
#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "relay-parts.ps1")

Remove-Relay
& (Join-Path $PSScriptRoot "relay-check.ps1")
if ($LASTEXITCODE -eq 2) { exit 0 }
Write-Host "It should be off and it isn't. Restart the laptop and run this again."
exit 1
