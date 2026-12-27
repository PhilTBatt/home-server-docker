#Requires -Version 5.1
#Requires -RunAsAdministrator
param([string]$Hub = "hub.home")

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "relay-parts.ps1")

$hotspot = Get-Hotspot
if ($null -eq $hotspot) {
    Remove-Relay
    Write-Host "This laptop's hotspot isn't on, so there's nowhere to put the relay. Turn on Mobile hotspot in Settings, wait a few seconds, then run this again."
    exit 1
}

$to = Get-HubAddress $Hub
if ($null -eq $to -or -not (Test-Door $to 443)) {
    Remove-Relay
    Write-Host "This laptop can't reach $Hub, so there's nothing to pass on to. Check Tailscale is on and that https://$HubName opens here, then run this again."
    exit 1
}

Remove-Relay
Start-Service iphlpsvc
netsh interface portproxy add v4tov4 "listenport=$RelayPort" "listenaddress=$($hotspot.IPAddress)" "connectport=443" "connectaddress=$to" | Out-Null
if (@(Get-RelayRows | Where-Object { $_.From -eq $hotspot.IPAddress }).Count -ne 1) {
    Remove-Relay
    Write-Host "Windows didn't take it, so nothing was changed."
    exit 1
}
try {
    New-NetFirewallRule -Name $RelayRule -DisplayName "Home Hub relay" -Description "Lets what's joined to this laptop's own hotspot reach the hub. Made by relay-on.ps1, taken away by relay-off.ps1." -Direction Inbound -Action Allow -Protocol TCP -LocalPort $RelayPort -LocalAddress $hotspot.IPAddress -RemoteAddress "$($hotspot.IPAddress)/$($hotspot.PrefixLength)" | Out-Null
} catch {
    Remove-Relay
    Write-Host "Windows Firewall didn't take the rule, so everything was put back: $($_.Exception.Message)"
    exit 1
}
& (Join-Path $PSScriptRoot "relay-check.ps1")
exit $LASTEXITCODE
