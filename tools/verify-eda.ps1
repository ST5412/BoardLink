param([ValidateSet('A','B','C','mini','ftdi')][string]$Board='A')
if ($Board.Length -eq 1) { $Board = $Board.ToUpperInvariant() } else { $Board = $Board.ToLowerInvariant() }
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$testName = "BL-$Board-" + [guid]::NewGuid().ToString('N').Substring(0,8)
$testRoot = Join-Path $project "work/$testName"
[void][IO.Directory]::CreateDirectory((Join-Path $project 'work'))
node (Join-Path $PSScriptRoot 'fixture.cjs') $Board $testRoot
if ($LASTEXITCODE -ne 0) { throw 'Test project could not be created' }
$entry = (Join-Path $testRoot "$testName.eprj3").Replace('\','/')
$open = lceda-pro.exe open --headless true --path $entry | Out-String | ConvertFrom-Json
if (!$open.ok -or !$open.value.sessionId) { throw ($open.error | ConvertTo-Json) }
$ownId = $open.value.sessionId
try {
    $script = (Join-Path $PSScriptRoot 'fixture-open.js').Replace('\','/')
    $result = lceda-pro.exe invoke --session $ownId --code-file $script --timeout 45000 | Out-String | ConvertFrom-Json
    if (!$result.ok -or !$result.value.ready) { throw ($result.error | ConvertTo-Json) }
    $side = if($Board -in @('A','mini')) { 'A' } else { 'B' }
    $snap = & (Join-Path $PSScriptRoot 'export.ps1') -Side $side -SessionId $ownId
    Write-Output $entry
    Write-Output $snap
    node (Join-Path $PSScriptRoot 'check-fixture.cjs') $Board $snap
    if ($LASTEXITCODE -ne 0) { throw 'Endpoint mismatch' }
} finally {
    $closed = lceda-pro.exe session close --session $ownId --destroy | Out-String | ConvertFrom-Json
    if ($closed.value.status -ne 'closed') { Write-Warning 'Check test session status.' }
}
