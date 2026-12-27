$ErrorActionPreference = "Stop"
$passed = 0
$failed = 0

$folder = Join-Path ([System.IO.Path]::GetTempPath()) ("relay-test-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory $folder | Out-Null
Copy-Item (Join-Path $PSScriptRoot "relay-*.ps1") $folder -Exclude "*.test.ps1"
Add-Content (Join-Path $folder "relay-parts.ps1") @'

function Get-NetAdapter([switch]$IncludeHidden) { $all = $global:pretend.adapters; if ($IncludeHidden) { $all } else { $all | Where-Object { -not $_.Hidden } } }
function Get-NetRoute($InterfaceIndex, $DestinationPrefix, $ErrorAction) { if ($global:pretend.routes -contains $InterfaceIndex) { "a way out" } }
function Get-NetIPAddress($InterfaceIndex, $AddressFamily, $ErrorAction) { $global:pretend.addresses | Where-Object { $_.InterfaceIndex -eq $InterfaceIndex } }
function Get-NetFirewallRule($Name, $ErrorAction) { $global:pretend.rules | Where-Object { $_.Name -eq $Name } }
function Remove-NetFirewallRule([Parameter(ValueFromPipeline)]$Rule) { process { if ($Rule) { $global:pretend.rules = @($global:pretend.rules | Where-Object { $_.Name -ne $Rule.Name }) } } }
function New-NetFirewallRule($Name, $DisplayName, $Description, $Direction, $Action, $Protocol, $LocalPort, $LocalAddress, $RemoteAddress) {
    if ($global:pretend.wall) { throw "the firewall is managed by someone else" }
    $global:pretend.rules += [pscustomobject]@{ Name = $Name; Direction = $Direction; Action = $Action; Protocol = $Protocol; LocalPort = $LocalPort; LocalAddress = $LocalAddress; RemoteAddress = $RemoteAddress }
}
function Start-Service($Name) { $global:pretend.started += $Name }
function Get-HubAddress($Name) { if ($Name -eq "hub.home") { $global:pretend.hub } }
function Test-Door($Address, $Port) { $global:pretend.reached -contains "${Address}:$Port" }
function Test-Hub($Address, $Port) { $global:pretend.answer }
function netsh {
    $words = "$args"
    $global:pretend.said += $words
    $of = @{}
    foreach ($one in $args) { if ($one -match "^([a-z]+)=(.*)$") { $of[$Matches[1]] = $Matches[2] } }
    if ($words -like "interface portproxy add v4tov4 *" -and -not $global:pretend.deaf) { $global:pretend.rows += , @($of.listenaddress, $of.listenport, $of.connectaddress, $of.connectport) }
    if ($words -like "interface portproxy delete v4tov4 *") { $global:pretend.rows = @($global:pretend.rows | Where-Object { -not ($_[0] -eq $of.listenaddress -and $_[1] -eq $of.listenport) }) }
    if ($words -eq "interface portproxy show v4tov4") {
        ""
        "Listen on ipv4:             Connect to ipv4:"
        ""
        "Address         Port        Address         Port"
        "--------------- ----------  --------------- ----------"
        foreach ($row in $global:pretend.rows) { "{0,-15} {1,-10}  {2,-15} {3}" -f $row[0], $row[1], $row[2], $row[3] }
        ""
    }
}
'@

function Start-Pretend {
    $global:pretend = @{
        adapters = @(
            [pscustomobject]@{ ifIndex = 7; InterfaceDescription = "A made-up Wi-Fi card"; Status = "Up"; Hidden = $false }
            [pscustomobject]@{ ifIndex = 12; InterfaceDescription = "Microsoft Wi-Fi Direct Virtual Adapter"; Status = "Disconnected"; Hidden = $true }
            [pscustomobject]@{ ifIndex = 15; InterfaceDescription = "Microsoft Wi-Fi Direct Virtual Adapter #2"; Status = "Up"; Hidden = $true }
        )
        routes = @(7)
        addresses = @(
            [pscustomobject]@{ InterfaceIndex = 7; IPAddress = "192.0.2.44"; PrefixLength = 24 }
            [pscustomobject]@{ InterfaceIndex = 15; IPAddress = "198.51.100.1"; PrefixLength = 24 }
        )
        rows = @(, @("127.0.0.1", "3000", "192.0.2.9", "3000"))
        rules = @([pscustomobject]@{ Name = "SomebodyElses" })
        started = @()
        said = @()
        hub = "203.0.113.5"
        reached = @("203.0.113.5:443")
        answer = "hub"
        deaf = $false
        wall = $false
    }
}

function Invoke-Relay([string]$Name, [hashtable]$With = @{}) {
    $said = & (Join-Path $folder "$Name.ps1") @With 6>&1 | Out-String
    return @{ code = $LASTEXITCODE; said = $said.Trim() }
}

function Check([string]$What, [bool]$Good) {
    if ($Good) { $script:passed++ } else { $script:failed++; Write-Host "FAIL: $What" }
}

$others = { $global:pretend.rows.Count -eq 1 -and $global:pretend.rows[0][1] -eq "3000" -and @($global:pretend.rules).Count -eq 1 -and $global:pretend.rules[0].Name -eq "SomebodyElses" }

Start-Pretend
$off = Invoke-Relay "relay-check"
Check "before anything it says OFF" ($off.code -eq 2 -and $off.said -like "OFF. *")
$on = Invoke-Relay "relay-on"
Check "turned on it says ON and how quickly the hub answered" ($on.code -eq 0 -and $on.said -match "^ON\. The hub answers through this laptop's hotspot, in \d+ ms\.")
$row = $global:pretend.rows | Where-Object { $_[1] -eq "8443" }
Check "it listens on the hotspot's own address, on 8443, and passes to the hub's 443" ("$row" -eq "198.51.100.1 8443 203.0.113.5 443")
$rule = $global:pretend.rules | Where-Object { $_.Name -eq "HomeHubRelay" }
Check "the firewall lets in only the hotspot's own devices, to that address and port" ($rule.Direction -eq "Inbound" -and $rule.Action -eq "Allow" -and $rule.Protocol -eq "TCP" -and $rule.LocalPort -eq 8443 -and $rule.LocalAddress -eq "198.51.100.1" -and $rule.RemoteAddress -eq "198.51.100.1/24")
Check "Windows is never told to listen without an address" (@($global:pretend.said | Where-Object { $_ -like "*portproxy add*" -and $_ -notlike "*listenaddress=198.51.100.1*" }).Count -eq 0)
Check "the service that passes it on is running" ($global:pretend.started -contains "iphlpsvc")
Invoke-Relay "relay-on" | Out-Null
Check "turned on twice there is still one of each" (@($global:pretend.rows | Where-Object { $_[1] -eq "8443" }).Count -eq 1 -and @($global:pretend.rules | Where-Object { $_.Name -eq "HomeHubRelay" }).Count -eq 1)

$global:pretend.addresses[1].IPAddress = "198.51.100.129"
Check "with a new address on the hotspot it says to turn it on again" ((Invoke-Relay "relay-check").said -like "NOT WORKING.*another address*")
Invoke-Relay "relay-on" | Out-Null
Check "and turning it on again moves it and leaves nothing on the old one" ("$($global:pretend.rows | Where-Object { $_[1] -eq '8443' })" -eq "198.51.100.129 8443 203.0.113.5 443")

$global:pretend.answer = "nothing"
Check "with no answer from the hub it says so" ((Invoke-Relay "relay-check").said -like "NOT WORKING.*doesn't answer*")
$global:pretend.answer = "unknown"
Check "with an answer it can't check it doesn't say it's the hub" ((Invoke-Relay "relay-check").said -like "ON, but this laptop can't tell*")
$global:pretend.adapters[2].Status = "Disconnected"
Check "with the hotspot off it says so" ((Invoke-Relay "relay-check").said -like "NOT WORKING.*hotspot isn't on*")
$gone = Invoke-Relay "relay-on"
Check "and turning it on then opens nothing and clears what was there" ($gone.code -eq 1 -and $gone.said -like "*hotspot isn't on*" -and (& $others))

Start-Pretend
Invoke-Relay "relay-on" | Out-Null
$off = Invoke-Relay "relay-off"
Check "turned off it says OFF, and only its own two things are gone" ($off.code -eq 0 -and $off.said -like "OFF. *" -and (& $others))

Start-Pretend
$global:pretend.routes = @(7, 15)
Check "an adapter that is joined to somebody else's network is never the hotspot" ((Invoke-Relay "relay-on").code -eq 1 -and (& $others))
Start-Pretend
$global:pretend.adapters[1].Status = "Up"
$global:pretend.addresses += [pscustomobject]@{ InterfaceIndex = 12; IPAddress = "198.51.100.65"; PrefixLength = 24 }
Check "nor is one of two that could be" ((Invoke-Relay "relay-on").code -eq 1 -and (& $others))
Start-Pretend
$global:pretend.reached = @()
$far = Invoke-Relay "relay-on"
Check "with no way to the hub it opens nothing" ($far.code -eq 1 -and $far.said -like "*can't reach hub.home*" -and (& $others))
Start-Pretend
Check "nor for a name that isn't there" ((Invoke-Relay "relay-on" @{ Hub = "made-up.invalid" }).code -eq 1 -and (& $others))
Start-Pretend
$global:pretend.wall = $true
$shut = Invoke-Relay "relay-on"
Check "a firewall that won't take the rule leaves nothing half done" ($shut.code -eq 1 -and $shut.said -like "*everything was put back*" -and (& $others))
Start-Pretend
$global:pretend.deaf = $true
Check "nor does a netsh that didn't take it" ((Invoke-Relay "relay-on").said -like "Windows didn't take it*" -and (& $others))

Remove-Item -Recurse -Force $folder
Write-Host "$passed passed, $failed failed"
exit [int]($failed -gt 0)
