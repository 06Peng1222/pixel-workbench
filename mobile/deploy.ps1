param([string]$WranglerCli, [switch]$KeepRelaySecret)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cli = if ($WranglerCli) { (Get-Command node.exe -ErrorAction Stop).Source } else { (Get-Command npx.cmd -ErrorAction Stop).Source }
[string[]]$cliArgs = if ($WranglerCli) { @($WranglerCli) } else { @('--yes', 'wrangler@4.171.0') }
$env:WRANGLER_SEND_METRICS = 'false'
$configPath = Join-Path $PSScriptRoot 'pairing.local.json'

if (Test-Path -LiteralPath $configPath -PathType Leaf) {
    $pair = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    if ($pair.name -notmatch '^study-workbench-[a-f0-9]{10}$' -or $pair.key -notmatch '^[A-Za-z0-9_-]{43}$') {
        throw '本机配对文件格式不正确，请先保留备份。'
    }
} else {
    $bytes = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
    $key = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
    $pair = [pscustomobject]@{ name='study-workbench-' + [guid]::NewGuid().ToString('N').Substring(0,10); key=$key; origin='' }
    $pair | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding utf8
}

$assets = @('index.html','app.js','pixel-workbench.js','workbench-organizer.js','styles.css','mobile-sync.js','service-worker.js','manifest.webmanifest','refresh-mobile.html','refresh-mobile.js',
            'academic-rules.js','academics.js','workbench-192.png','workbench-512.png','vendor/qr/qrcode.js','vendor/qr/LICENSE')
$pixelAssets = @('desktop-pet.png','plus-sprites.png','plus-desk.png','plus-desk-happy.png','tile_0001.png','tile_0002.png',
                 'tile_0005.png','tile_0015.png','tile_0016.png','PixelifySans.ttf',
                 'PixelifySans-OFL.txt','Kenney-LICENSE.txt','Pixelarticons-LICENSE.txt')
$assets += $pixelAssets | ForEach-Object { "assets/pixel/$_" }
if ($KeepRelaySecret -and -not $pair.origin) { throw '首次发布需要设置中转密钥。' }
$staging = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), ('study-workbench-deploy-' + [guid]::NewGuid().ToString('N')))
$public = Join-Path $staging 'public'
New-Item -ItemType Directory -Path $public -Force | Out-Null
$stagedConfig = Join-Path $staging 'wrangler.toml'
try {
    foreach ($name in $assets) {
        $target = Join-Path $public $name
        [System.IO.Directory]::CreateDirectory((Split-Path -Parent $target)) | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $name) -Destination $target
    }
    foreach ($name in @('worker.js','wrangler.toml')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $staging $name)
    }
    $shellHashes = ($assets | ForEach-Object { (Get-FileHash -LiteralPath (Join-Path $public $_)).Hash }) -join ':'
    $version = [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($shellHashes))).Substring(0,16).ToLowerInvariant()
    $swPath = Join-Path $public 'service-worker.js'
    $sw = (Get-Content -LiteralPath $swPath -Raw) -replace 'study-workbench-shell-\d+', "study-workbench-shell-$version"
    Set-Content -LiteralPath $swPath -Value $sw -Encoding utf8

    $output = & $cli @cliArgs deploy --config $stagedConfig --name $pair.name 2>&1
    $exit = $LASTEXITCODE
    $output | Write-Output
    if ($exit -ne 0) { throw '发布未完成。先用 Wrangler 登录自己的 Cloudflare 账户，再重新运行。' }
    $hostMatch = [regex]::Match(($output -join "\n"), 'https://[a-z0-9.-]+\.workers\.dev')
    if (-not $hostMatch.Success) { throw '没有从发布输出找到公网 HTTPS 地址。' }

    if (-not $KeepRelaySecret) {
        $raw = [Convert]::FromBase64String($pair.key.Replace('-', '+').Replace('_', '/') + '=')
        $prefix = [Text.Encoding]::UTF8.GetBytes('workbench-relay-v1:')
        $proof = [System.Security.Cryptography.SHA256]::HashData([byte[]]($prefix + $raw))
        $token = [Convert]::ToBase64String($proof).TrimEnd('=').Replace('+','-').Replace('/','_')
        $token | & $cli @cliArgs secret put RELAY_TOKEN --config $stagedConfig --name $pair.name
        if ($LASTEXITCODE -ne 0) { throw '加密中转的身份验证还未配置完成。可重新执行。' }
        $pair.origin = $hostMatch.Value
        $pair | ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding utf8
    }
    "手机版地址 $($pair.origin)"
    '重新打开电脑上的工作台，在「手机同步」中连接，再复制手机配对链接。'
} finally {
    foreach ($name in $assets) {
        $item = Join-Path $public $name
        if (Test-Path -LiteralPath $item -PathType Leaf) { Remove-Item -LiteralPath $item }
    }
    foreach ($name in @('assets/pixel','assets','vendor/qr','vendor')) {
        $directory = Join-Path $public $name
        if ((Test-Path -LiteralPath $directory -PathType Container) -and -not (Get-ChildItem -LiteralPath $directory -Force)) {
            Remove-Item -LiteralPath $directory
        }
    }
    foreach ($name in @('worker.js','wrangler.toml')) {
        $item = Join-Path $staging $name
        if (Test-Path -LiteralPath $item -PathType Leaf) { Remove-Item -LiteralPath $item }
    }
    if (-not (Get-ChildItem -LiteralPath $public -Force)) { Remove-Item -LiteralPath $public }
    if (-not (Get-ChildItem -LiteralPath $staging -Force)) { Remove-Item -LiteralPath $staging }
}
