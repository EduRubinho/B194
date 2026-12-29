$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Esta prueba requiere Windows.' }
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Esta prueba de instalación solo se ejecuta en un runner desechable de GitHub.' }
$installer = Get-ChildItem 'dist/*-windows-x64-setup.exe'
if (@($installer).Count -ne 1) { throw 'Se esperaba exactamente un instalador x64.' }
$testRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('asistencia-instalador-' + [guid]::NewGuid())
$installDir = Join-Path $testRoot 'programa'
New-Item -ItemType Directory -Path $testRoot | Out-Null
$dataDir = Join-Path $env:APPDATA 'sistema-asistencia'
if (Test-Path $dataDir) { throw 'El runner ya contiene una carpeta de datos; no se tocará.' }
New-Item -ItemType Directory -Path $dataDir | Out-Null
$sentinel = Join-Path $dataDir ('persistencia-ci-' + [guid]::NewGuid() + '.txt')
Set-Content -Path $sentinel -Value 'Datos que deben conservarse durante reinstalación y desinstalación.' -Encoding utf8
$expected = (Get-FileHash $sentinel -Algorithm SHA256).Hash
function Assert-Preserved {
  if (-not (Test-Path $sentinel) -or (Get-FileHash $sentinel -Algorithm SHA256).Hash -ne $expected) { throw 'El instalador modificó la carpeta de datos.' }
}
try {
  foreach ($attempt in 1..2) {
    $process = Start-Process -FilePath $installer.FullName -ArgumentList @('/S', "/D=$installDir") -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Falló la instalación $attempt ($($process.ExitCode))." }
    Assert-Preserved
    $exe = Join-Path $installDir 'sistema-asistencia.exe'
    if (-not (Test-Path $exe)) { throw 'No se instaló el ejecutable.' }
    node scripts/smoke-installed.mjs $exe
    if ($LASTEXITCODE -ne 0) { throw 'Falló el diagnóstico del ejecutable instalado.' }
  }
  $uninstaller = Get-ChildItem $installDir -Filter '*Uninstall*.exe' | Select-Object -First 1
  if (-not $uninstaller) { throw 'Falta el desinstalador.' }
  $process = Start-Process -FilePath $uninstaller.FullName -ArgumentList @('/S', "_?=$installDir") -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw 'Falló la desinstalación.' }
  Assert-Preserved
  Write-Output 'Instalación, reinstalación, diagnóstico y conservación de datos comprobados.'
} finally {
  # Solo eliminar el archivo y directorio temporales que creó esta prueba.
  if (Test-Path $sentinel) { Remove-Item -LiteralPath $sentinel }
  if (Test-Path $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
