param(
    [ValidateSet('A','B')][string]$Side = 'A',
    [string]$SessionId,
    [string]$CliPath = 'lceda-pro.exe'
)
$ErrorActionPreference = 'Stop'
$exe = (Get-Command -Name $CliPath -CommandType Application | Select-Object -First 1).Source
function Invoke-BoardLinkCli([string[]]$Options) {
    $raw = & $exe @Options | Out-String
    if ([string]::IsNullOrWhiteSpace($raw)) { throw 'CLI returned no data. Start JLCEDA Pro, then check doctor.' }
    $obj = $raw | ConvertFrom-Json
    if ($obj.ok -ne $true) { throw ($obj.error | ConvertTo-Json -Depth 6) }
    return $obj.value
}
$encodingBefore = [Console]::OutputEncoding
try {
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $health = Invoke-BoardLinkCli -Options @('doctor')
    if (!$health.connected -or !$health.versionMatch) { throw 'Open a schematic in the matching desktop client first.' }
    $live = @(Invoke-BoardLinkCli -Options @('session','list') | Where-Object { $_.status -eq 'alive' })
    if ($live.Count -lt 1) { throw 'No active windows.' }
    if (!$SessionId) {
        for ($i = 0; $i -lt $live.Count; $i++) {
            Write-Host ('{0}. {1} {2}' -f ($i+1),$live[$i].title,$live[$i].path)
        }
        $index = [int](Read-Host "Choose the window for $Side (0 to cancel)")
        if ($index -eq 0) { return }
        if ($index -lt 1 -or $index -gt $live.Count) { throw 'Invalid window number.' }
        $SessionId = $live[$index-1].sessionId
    }
    if (!($live.sessionId -contains $SessionId)) { throw 'Session not found.' }
    $code = (Join-Path $PSScriptRoot 'read-eda.js').Replace('\','/')
    $snap = Invoke-BoardLinkCli -Options @('invoke','--session',$SessionId,'--timeout','55000','--code-file',$code)
    if (!$snap.source -or $snap.count -lt 1) { throw 'No valid components returned.' }
    $folder = Join-Path (Split-Path -Parent $PSScriptRoot) 'work'
    [void][IO.Directory]::CreateDirectory($folder)
    $name = '{0}-{1}-{2}.enet' -f $Side,(Get-Date -Format 'yyyyMMdd-HHmmss'),([guid]::NewGuid().ToString('N').Substring(0,6))
    $file = Join-Path $folder $name
    $bytes = [Text.Encoding]::UTF8.GetBytes($snap.source)
    $stream = [IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
    try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
    Write-Host ("Board {0}: {1} components" -f $Side,$snap.count)
    Write-Output $file
} finally {
    [Console]::OutputEncoding = $encodingBefore
}
