# Register the local ROXTRA bridge for this Windows user and Vivaldi extension.
param([Parameter(Mandatory)][ValidateScript({ $_ -cmatch '\A[a-p]{32}\z' })][string]$ExtensionId)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
if ($node -match '[^ -~]|[%!]') { throw 'Choose a Node installation with a plain ASCII path.' }
$dir = Join-Path $env:LOCALAPPDATA 'Roxtra\MCP'
$hostName = 'com.roxtra.roles'
# Vivaldi on Windows reads the Chrome/Chromium NativeMessagingHosts keys; register all three.
$keys = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
    "HKCU:\Software\Chromium\NativeMessagingHosts\$hostName"
    "HKCU:\Software\Vivaldi\NativeMessagingHosts\$hostName"
)
$manifest = Join-Path $dir 'native-host.json'
$origin = "chrome-extension://$ExtensionId/"
foreach ($key in $keys) {
    if ((Test-Path -LiteralPath $key) -and (Get-Item -LiteralPath $key).GetValue('') -ne $manifest) {
        throw 'Another ROXTRA host is already registered. Nothing changed.'
    }
}
if (Test-Path -LiteralPath $manifest) {
    $allowed = (Get-Content -Raw -LiteralPath $manifest -Encoding UTF8 | ConvertFrom-Json).allowed_origins
    if (@($allowed).Count -ne 1 -or $allowed[0] -cne $origin) {
        throw 'This host belongs to a different extension. Nothing changed.'
    }
}
# mcp.mjs imports the area tools (tools/) and the Open Cloud helpers (oc/); tweetnacl seals experience secrets.
$files = @('agent.mjs', 'mcp.mjs') + @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tools'), (Join-Path $PSScriptRoot 'oc') -Filter *.mjs | ForEach-Object { (Split-Path -Leaf $_.DirectoryName) + '\' + $_.Name })
$nacl = Join-Path $PSScriptRoot '..\node_modules\tweetnacl'
if (!(Test-Path -LiteralPath (Join-Path $nacl 'nacl-fast.js'))) { throw 'Run npm ci first: tweetnacl is missing.' }
foreach ($file in $files) {
    & $node --check (Join-Path $PSScriptRoot $file)
    if ($LASTEXITCODE) { throw "Cannot install $file." }
}
[IO.Directory]::CreateDirectory($dir) | Out-Null
foreach ($file in $files) {
    $target = Join-Path $dir $file
    [IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $target
}
$naclTarget = Join-Path $dir 'node_modules\tweetnacl'
[IO.Directory]::CreateDirectory($naclTarget) | Out-Null
Copy-Item -Path (Join-Path $nacl '*') -Destination $naclTarget -Recurse -Force
$launcher = Join-Path $dir 'roles.cmd'
$command = '@"' + $node + '" "%~dp0mcp.mjs" --native "%~1"'
[IO.File]::WriteAllText($launcher, $command + "`r`n", [Text.Encoding]::ASCII)
$config = @{
    name = $hostName
    description = 'ROXTRA local MCP bridge'
    type = 'stdio'
    path = $launcher
    allowed_origins = @($origin)
} | ConvertTo-Json
[IO.File]::WriteAllText($manifest, $config, [Text.UTF8Encoding]::new($false))
foreach ($key in $keys) {
    if (!(Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    Set-Item -LiteralPath $key -Value $manifest
}
Write-Output (Join-Path $dir 'mcp.mjs')
