[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

# Installation registration and shortcuts are global to the Windows user.
# Run only on an empty disposable CI runner, never on a developer's computer.
if ($env:CI -ne 'true' -or $env:GITHUB_ACTIONS -ne 'true' -or [string]::IsNullOrWhiteSpace($env:RUNNER_TEMP)) {
  throw 'This installer test requires a disposable GitHub Actions runner.'
}
$runnerRoot = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\')
$testRoot = [IO.Path]::GetFullPath((Join-Path $runnerRoot ("nda-upgrade-" + [guid]::NewGuid().ToString('N'))))
$installDir = Join-Path $testRoot 'custom folder'
$expectedExe = Join-Path $installDir 'NDA Tracker.exe'
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'NDA Tracker.lnk'
$startMenuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'NDA Tracker.lnk'
$version = (Get-Content (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version
$installer = (Get-Item -LiteralPath (Join-Path $PSScriptRoot "../release/NDA-Tracker-Setup-$version-x64.exe")).FullName
$dataRoot = Join-Path $env:LOCALAPPDATA 'NDA Tracker'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'electron.app.NDA Tracker'
$runCommand = '"' + $expectedExe + '" --background'
if ((Test-Path -LiteralPath $desktopLink) -or (Test-Path -LiteralPath $startMenuLink)) { throw 'Existing NDA Tracker shortcuts make this check unsafe.' }
if (Test-Path -LiteralPath $dataRoot) { throw 'An existing personal workspace makes this check unsafe.' }
if (Get-ItemProperty -LiteralPath $runKey -Name $runName -ErrorAction SilentlyContinue) { throw 'An existing startup entry makes this check unsafe.' }
$existing = @(@('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*') | ForEach-Object { Get-ItemProperty $_ -ErrorAction SilentlyContinue } | Where-Object { $_.PSObject.Properties.Match('DisplayName').Count -and $_.DisplayName -like 'NDA Tracker*' })
if ($existing.Count) { throw 'An existing NDA Tracker installation makes this check unsafe.' }

function Assert-OwnedPath([string] $Target) {
  if (-not ([IO.Path]::GetFullPath($Target)).StartsWith($runnerRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw "Path is outside RUNNER_TEMP: $Target" }
}
function Invoke-Setup([switch] $Updated) {
  $arguments = '/S /currentuser '
  if ($Updated) { $arguments = '--updated ' + $arguments }
  Write-Host "Starting installer (update=$Updated), exact directory: $installDir"
  $process = Start-Process -FilePath $installer -ArgumentList "$arguments/D=$installDir" -WindowStyle Hidden -PassThru
  # Start-Process -Wait waits for the entire descendant job, including shell
  # helpers that can outlive NSIS. Wait only for the installer and fail boundedly.
  $elapsed = 0
  while (-not $process.WaitForExit(30000)) {
    $elapsed += 30
    Write-Host "Installer is still running ($elapsed seconds)."
    if ($elapsed -ge 480) { throw "Installer process $($process.Id) did not exit within eight minutes." }
  }
  if ($process.ExitCode -ne 0) { throw "Installer exited with $($process.ExitCode)." }
  Write-Host 'Installer exited successfully; checking files and shortcuts.'
}
function Get-ShortcutTarget([string] $Link) {
  if (-not (Test-Path -LiteralPath $Link)) { throw "Shortcut missing: $Link" }
  $shell = New-Object -ComObject WScript.Shell
  try { return $shell.CreateShortcut($Link).TargetPath } finally { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) }
}
function Assert-Installed {
  if (-not (Test-Path -LiteralPath $expectedExe)) { throw 'Installer did not preserve the exact /D path.' }
  if (Test-Path -LiteralPath (Join-Path $installDir 'NDA Tracker/NDA Tracker.exe')) { throw 'Update nested the install directory.' }
  if ((Get-ShortcutTarget $startMenuLink) -ne $expectedExe) { throw 'Start menu shortcut target changed.' }
  if ((Test-Path -LiteralPath $desktopLink) -and (Get-ShortcutTarget $desktopLink) -ne $expectedExe) { throw 'Desktop shortcut target changed.' }
  if ((Get-Content -LiteralPath (Join-Path $testRoot 'private-data.txt') -Raw).Trim() -ne 'preserve private data') { throw 'Adjacent data changed.' }
  if ((Get-Content -LiteralPath (Join-Path $dataRoot 'nda-tracker.sqlite') -Raw).Trim() -ne 'synthetic database sentinel') { throw 'Personal data changed.' }
  if ((Get-Content -LiteralPath (Join-Path $dataRoot 'desktop-settings.json') -Raw).Trim() -ne '{"test":"preserve preferences"}') { throw 'Desktop preferences changed.' }
  if ((Get-ItemPropertyValue -LiteralPath $runKey -Name $runName) -ne $runCommand) { throw 'Stored Windows startup command changed.' }
  $metadata = Get-Content -LiteralPath (Join-Path $installDir 'resources/app-update.yml') -Raw
  if ($metadata -notmatch 'provider: github' -or $metadata -notmatch 'repo: nda-tracking-dashboard') { throw 'Packaged update feed is missing.' }
  if (Get-ChildItem -LiteralPath (Join-Path $installDir 'resources/app') -Recurse -File -Include '*.sqlite','desktop-settings.json','.env') { throw 'User data or credentials were packaged.' }
}

Assert-OwnedPath $testRoot
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
New-Item -ItemType Directory -Path $dataRoot -Force | Out-Null
if (-not (Test-Path -LiteralPath $runKey)) { New-Item -Path $runKey -Force | Out-Null }
New-ItemProperty -LiteralPath $runKey -Name $runName -Value $runCommand -PropertyType String -Force | Out-Null
Set-Content -LiteralPath (Join-Path $testRoot 'private-data.txt') -Value 'preserve private data'
Set-Content -LiteralPath (Join-Path $dataRoot 'nda-tracker.sqlite') -Value 'synthetic database sentinel'
Set-Content -LiteralPath (Join-Path $dataRoot 'desktop-settings.json') -Value '{"test":"preserve preferences"}'
try {
  Invoke-Setup
  Assert-Installed
  if (-not (Test-Path -LiteralPath $desktopLink)) { throw 'Default desktop shortcut was not created.' }
  Invoke-Setup -Updated
  Assert-Installed
  Remove-Item -LiteralPath $desktopLink -Force
  Invoke-Setup -Updated
  Assert-Installed
  if (Test-Path -LiteralPath $desktopLink) { throw 'Update recreated an opted-out desktop shortcut.' }
  Write-Host 'Verified exact install path, shortcuts, packaged feed and preservation of adjacent private data.'
} finally {
  $uninstaller = Join-Path $installDir 'Uninstall NDA Tracker.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    Write-Host 'Removing the disposable installation.'
    $uninstallProcess = Start-Process -FilePath $uninstaller -ArgumentList '/S /currentuser' -WindowStyle Hidden -PassThru
    if (-not $uninstallProcess.WaitForExit(300000)) { throw 'Disposable uninstaller did not exit within five minutes.' }
    if ($uninstallProcess.ExitCode -ne 0) { throw "Uninstaller exited with $($uninstallProcess.ExitCode)." }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $dataRoot 'nda-tracker.sqlite'))) { throw 'Uninstall deleted personal data.' }
  if (-not (Test-Path -LiteralPath (Join-Path $dataRoot 'desktop-settings.json'))) { throw 'Uninstall deleted desktop preferences.' }
  Remove-ItemProperty -LiteralPath $runKey -Name $runName -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $dataRoot 'nda-tracker.sqlite') -Force
  Remove-Item -LiteralPath (Join-Path $dataRoot 'desktop-settings.json') -Force
  Remove-Item -LiteralPath $dataRoot -Force
  Remove-Item -LiteralPath $desktopLink -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $startMenuLink -Force -ErrorAction SilentlyContinue
  Assert-OwnedPath $testRoot
  Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
