<#
.SYNOPSIS
  Builds the Microsoft Store package (MSIX) of Duri. See store/README.md.

.DESCRIPTION
  Stages duri.exe, the manifest, its icons and the tools the Store build ships
  with (ffmpeg, yt-dlp, QuickJS: a Store app may not download code) in
  target\store\layout, then packs it unsigned; the Store signs it.

  -Register installs the layout on this PC instead (winapp run --no-launch),
  to try the packaged build without a certificate. Undo with
  `winapp unregister` or Settings › Apps.
#>
param(
  # Partner Center › Product identity › Package/Identity/Name
  [string]$IdentityName = "yushadev.Duri",
  # Partner Center › Product identity › Package/Identity/Publisher
  [string]$Publisher = "CN=B1703FF1-7E73-4E36-8074-42D3A0F6A236",
  # Partner Center › Product identity › Package/Properties/PublisherDisplayName
  [string]$PublisherDisplayName = "yushadev",
  [switch]$SkipBuild,
  [switch]$Register
)
$ErrorActionPreference = "Stop"
$env:WINAPP_CLI_TELEMETRY_OPTOUT = "1"
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root "src-tauri\target\store"
$layout = Join-Path $out "layout"
$cache = Join-Path $out "cache"
New-Item -ItemType Directory -Force $cache | Out-Null

function Get-File([string]$url, [string]$path, [string]$sha256) {
  if (-not (Test-Path $path)) {
    Write-Host "Downloading $url"
    Invoke-WebRequest $url -OutFile "$path.part" -UseBasicParsing
    Move-Item "$path.part" $path -Force
  }
  $hash = (Get-FileHash $path -Algorithm SHA256).Hash
  if ($sha256 -and $hash -ne $sha256) {
    Remove-Item $path
    throw "Checksum mismatch for $url"
  }
}

# 1. duri.exe
if (-not $SkipBuild) {
  Push-Location $root
  pnpm tauri build --no-bundle
  if ($LASTEXITCODE) { throw "tauri build failed" }
  Pop-Location
}
$exe = Join-Path $root "src-tauri\target\release\duri.exe"
if (-not (Test-Path $exe)) { throw "No $exe; build first" }

# 2. Layout: exe, manifest, icons
if (Test-Path $layout) { Remove-Item $layout -Recurse -Force }
New-Item -ItemType Directory -Force $layout | Out-Null
Copy-Item $exe $layout
$version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
# The Store wants the fourth number to be 0.
$manifest = (Get-Content (Join-Path $root "store\Package.appxmanifest") -Raw).
  Replace('$IdentityName$', $IdentityName).
  Replace('$Publisher$', [Security.SecurityElement]::Escape($Publisher)).
  Replace('$PublisherDisplayName$', [Security.SecurityElement]::Escape($PublisherDisplayName)).
  Replace('$Version$', "$version.0")
$manifestPath = Join-Path $layout "AppxManifest.xml"
[IO.File]::WriteAllText($manifestPath, $manifest)
winapp manifest update-assets (Join-Path $root "src-tauri\icons\icon.png") --manifest $manifestPath -q
if ($LASTEXITCODE) { throw "winapp manifest update-assets failed" }

# 3. Tools. ffmpeg: the same pinned package the GitHub build downloads
#    (src-tauri/src/apps/convert/tools.rs is the one place it is named).
$toolsRs = Get-Content (Join-Path $root "src-tauri\src\apps\convert\tools.rs") -Raw
$ffUrl = [regex]::Match($toolsRs, 'PACKAGE_URL: &str =\s*"([^"]+)"').Groups[1].Value
$ffSha = [regex]::Match($toolsRs, 'PACKAGE_SHA256: &str = "([0-9a-f]+)"').Groups[1].Value
$ffVersion = [regex]::Match($toolsRs, 'pub const VERSION: &str = "([^"]+)"').Groups[1].Value
if (-not ($ffUrl -and $ffSha -and $ffVersion)) { throw "Couldn't read the ffmpeg package from tools.rs" }
$ffZip = Join-Path $cache "ffmpeg-$ffVersion.zip"
Get-File $ffUrl $ffZip $ffSha
$ffDir = Join-Path $layout "tools\ffmpeg"
$ffTmp = Join-Path $out "ffmpeg-unpacked"
if (Test-Path $ffTmp) { Remove-Item $ffTmp -Recurse -Force }
Expand-Archive $ffZip $ffTmp
New-Item -ItemType Directory -Force $ffDir | Out-Null
# Flat, like tools::unpack does.
Get-ChildItem $ffTmp -Recurse -File | Copy-Item -Destination $ffDir
Remove-Item $ffTmp -Recurse -Force
Set-Content (Join-Path $ffDir "duri-ffmpeg-version.txt") $ffVersion -NoNewline

# yt-dlp: the latest release, checked against its SHA2-256SUMS
# (as src-tauri/src/apps/video/tools.rs does), and QuickJS, pinned there.
$tag = (Invoke-RestMethod "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest").tag_name
$base = "https://github.com/yt-dlp/yt-dlp/releases/download/$tag"
$sums = (Invoke-WebRequest "$base/SHA2-256SUMS" -UseBasicParsing).Content
if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
$ytSha = ($sums -split "`n" | Where-Object { $_ -match '\syt-dlp_win\.zip\s*$' } | ForEach-Object { ($_ -split '\s+')[0] }) | Select-Object -First 1
if (-not $ytSha) { throw "No checksum for yt-dlp_win.zip in $tag" }
$ytZip = Join-Path $cache "yt-dlp-$tag.zip"
Get-File "$base/yt-dlp_win.zip" $ytZip $ytSha.ToUpper()
$videoDir = Join-Path $layout "tools\video"
Expand-Archive $ytZip (Join-Path $videoDir "yt-dlp")
if (-not (Test-Path (Join-Path $videoDir "yt-dlp\yt-dlp.exe"))) { throw "yt-dlp_win.zip has no yt-dlp.exe" }
$videoRs = Get-Content (Join-Path $root "src-tauri\src\apps\video\tools.rs") -Raw
$qjsUrl = [regex]::Match($videoRs, 'QJS_URL: &str = "([^"]+)"').Groups[1].Value
$qjsSha = [regex]::Match($videoRs, 'QJS_SHA256: &str = "([0-9a-f]+)"').Groups[1].Value
if (-not ($qjsUrl -and $qjsSha)) { throw "Couldn't read QuickJS from tools.rs" }
$qjs = Join-Path $cache "qjs-$($qjsSha.Substring(0, 8)).exe"
Get-File $qjsUrl $qjs $qjsSha
Copy-Item $qjs (Join-Path $videoDir "qjs.exe")
# Read by video::tools::Paths::versions (camelCase).
@{ ytDlp = $tag; checkedAt = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() } | ConvertTo-Json |
  Set-Content (Join-Path $videoDir "versions.json")

# 4. Pack, or register on this PC
if ($Register) {
  winapp run $layout --manifest $manifestPath --no-launch --output-appx-directory (Join-Path $out "appx")
  if ($LASTEXITCODE) { throw "winapp run failed" }
  Write-Host "Registered. Start Duri from the Start menu."
} else {
  $msix = Join-Path $out "Duri_$($version)_x64.msix"
  winapp package $layout --manifest $manifestPath --no-sign --output $msix
  if ($LASTEXITCODE) { throw "winapp package failed" }
  Write-Host "Built $msix"
}
