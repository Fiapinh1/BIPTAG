$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js nao encontrado. Consulte docs/desenvolvimento.md.'
}

$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCommand) { $npmCommand = Get-Command npm -ErrorAction Stop }

Push-Location -LiteralPath $projectRoot
try {
  Write-Host 'BIPTAG - instalacao das dependencias'
  & node --version
  & $npmCommand.Source ci
  if ($LASTEXITCODE -ne 0) { throw 'A instalacao falhou. Confira a versao do Node.js e a conexao.' }
  Write-Host 'Dependencias instaladas. Execute npm run dev na raiz do projeto.'
} finally {
  Pop-Location
}
