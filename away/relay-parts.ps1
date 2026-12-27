$RelayPort = 8443
$RelayRule = "HomeHubRelay"
$HubName = "hub.home"

function Get-Hotspot {
    $found = @()
    foreach ($adapter in Get-NetAdapter -IncludeHidden | Where-Object { $_.InterfaceDescription -like "Microsoft Wi-Fi Direct Virtual*" -and $_.Status -eq "Up" }) {
        if (Get-NetRoute -InterfaceIndex $adapter.ifIndex -DestinationPrefix "0.0.0.0/0" -ErrorAction SilentlyContinue) { continue }
        $found += @(Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "169.254.*" })
    }
    if ($found.Count -eq 1) { return $found[0] }
    return $null
}

function Get-HubAddress([string]$Name) {
    try {
        return [System.Net.Dns]::GetHostAddresses($Name) | Where-Object { $_.AddressFamily -eq "InterNetwork" } | Select-Object -First 1 | ForEach-Object { $_.ToString() }
    } catch {
        return $null
    }
}

function Test-Door([string]$Address, [int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        return $client.ConnectAsync($Address, $Port).Wait(5000)
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-Hub([string]$Address, [int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        if (-not $client.ConnectAsync($Address, $Port).Wait(5000)) { return "nothing" }
        $client.ReceiveTimeout = 5000
        $stream = New-Object System.Net.Security.SslStream($client.GetStream(), $false)
        $stream.AuthenticateAsClient($HubName, $null, [System.Security.Authentication.SslProtocols]::Tls12, $false)
        return "hub"
    } catch {
        $problem = $_.Exception
        while ($problem) {
            if ($problem -is [System.Security.Authentication.AuthenticationException]) { return "unknown" }
            $problem = $problem.InnerException
        }
        return "nothing"
    } finally {
        $client.Close()
    }
}

function Get-RelayRows {
    foreach ($line in netsh interface portproxy show v4tov4) {
        if ($line -match "^\s*(\S+)\s+$RelayPort\s+(\S+)\s+443\s*$") { [pscustomobject]@{ From = $Matches[1]; To = $Matches[2] } }
    }
}

function Remove-Relay {
    foreach ($row in @(Get-RelayRows)) { netsh interface portproxy delete v4tov4 "listenport=$RelayPort" "listenaddress=$($row.From)" | Out-Null }
    Get-NetFirewallRule -Name $RelayRule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
}
