$ErrorActionPreference = "Stop"
Set-Location -LiteralPath (Join-Path $PSScriptRoot "..")

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js bu bilgisayarda bulunamadı. Node.js 20.9 veya üzerini kurup tekrar deneyin." -ForegroundColor Red
  Read-Host "Çıkmak için Enter'a basın"
  exit 1
}

$nodeVersion = [Version](node -p "process.versions.node")
if ($nodeVersion -lt [Version]"20.9") {
  Write-Host "e-erp için Node.js 20.9 veya üzeri gerekir. Bu bilgisayarda $nodeVersion yüklü." -ForegroundColor Red
  Read-Host "Çıkmak için Enter'a basın"
  exit 1
}

if (-not (Test-Path -LiteralPath ".env")) {
  # Keep this compatible with Windows PowerShell 5.1 and .NET Framework.
  $randomBytes = New-Object byte[] 32
  $randomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $randomGenerator.GetBytes($randomBytes)
  } finally {
    $randomGenerator.Dispose()
  }
  $sessionKey = [BitConverter]::ToString($randomBytes).Replace("-", "")
  $envLines = @("DATABASE_URL=`"file:./dev.db`"", "SESSION_SECRET=`"$sessionKey`"")
  [System.IO.File]::WriteAllLines((Join-Path (Get-Location) ".env"), $envLines, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "Gerekli dosyalar hazırlanıyor…" -ForegroundColor Green
npm install
if ($LASTEXITCODE -ne 0) { Write-Host "Gerekli dosyalar indirilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin." -ForegroundColor Red; Read-Host "Çıkmak için Enter'a basın"; exit 1 }
npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) { Write-Host "Veritabanı kurulamadı. Hata ayrıntıları bu pencerede gösterildi." -ForegroundColor Red; Read-Host "Çıkmak için Enter'a basın"; exit 1 }
Write-Host "e-erp başlatılıyor: http://localhost:3000" -ForegroundColor Green
npm run dev
