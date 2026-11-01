# Package the app and install it for this user, with a desktop shortcut.
# The league itself lives in %APPDATA%\Softball Hub and is never touched.

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Softball Hub'

if (Get-Process -Name 'Softball Hub' -ErrorAction SilentlyContinue) {
  throw 'Softball Hub is running. Close it first, then run this again.'
}

Push-Location $repo
try {
  npm run package
  if ($LASTEXITCODE -ne 0) { throw 'Packaging failed.' }
} finally {
  Pop-Location
}

if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
Copy-Item -Recurse (Join-Path $repo 'release\win-unpacked') $dest

$shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Softball Hub.lnk'
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
$lnk.TargetPath = Join-Path $dest 'Softball Hub.exe'
$lnk.WorkingDirectory = $dest
$lnk.Description = 'Softball Hub'
$lnk.Save()

Write-Host "Installed to $dest"
Write-Host "Shortcut: $shortcut"
