#Requires -Version 5.1

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "relay-parts.ps1")

$hotspot = Get-Hotspot
$rows = @(Get-RelayRows)
$rule = Get-NetFirewallRule -Name $RelayRule -ErrorAction SilentlyContinue

if ($rows.Count -eq 0 -and $null -eq $rule) {
    Write-Host "OFF. This laptop passes nothing on to the hub."
    exit 2
}
if ($null -eq $hotspot) {
    Write-Host "NOT WORKING. It's set up, but this laptop's hotspot isn't on. Turn on Mobile hotspot in Settings, then run relay-on.ps1 again."
    exit 1
}
$row = $rows | Where-Object { $_.From -eq $hotspot.IPAddress } | Select-Object -First 1
if ($null -eq $row -or $rows.Count -ne 1 -or $null -eq $rule) {
    Write-Host "NOT WORKING. It's set up for another address than the hotspot has now. Run relay-on.ps1 again."
    exit 1
}
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$answer = Test-Hub $row.From $RelayPort
$took = $clock.ElapsedMilliseconds
if ($answer -eq "nothing") {
    Write-Host "NOT WORKING. The relay is set up, but the hub doesn't answer through it. Check Tailscale is on, then run relay-on.ps1 again."
    exit 1
}
if ($answer -eq "unknown") {
    Write-Host "ON, but this laptop can't tell whether what answers is the hub: the hub's certificate isn't installed on it, or something else is answering. Your gadgets check for themselves."
    exit 0
}
Write-Host "ON. The hub answers through this laptop's hotspot, in $took ms. Only what's joined to the hotspot can use it."
exit 0
