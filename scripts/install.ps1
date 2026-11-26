# Installation de NeonFlare sous Windows, en une commande (PowerShell) :
#
#   irm https://raw.githubusercontent.com/gothamblood/NeonFlare/master/scripts/install.ps1 | iex
#
# ou, depuis un depot deja clone :
#
#   powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-NoShells] [-NoOpen]
#
# Les shells du Dashboard tournent dans WSL2. Le script, dans l'ordre :
#   1. installe WSL2 + Kali Linux s'ils manquent (fenetre administrateur ;
#      Windows peut demander un redemarrage -- relance alors la meme commande) ;
#   2. clone NeonFlare dans .\neonflare (via git de WSL : rien a installer
#      cote Windows, et les scripts gardent leurs fins de ligne LF) ;
#   3. lance scripts/install.sh dans WSL (en root) : tmux, python3 et ttyd
#      1.7.7, binaire officiel a empreinte SHA-256 verifiee ;
#   4. ouvre index.html dans le navigateur Windows ;
#   5. demarre les shells (scripts\wsl\start-shells.cmd) : garde la fenetre
#      ouverte, Ctrl+C pour arreter.
# Rien n'est reinstalle si c'est deja la : relancer la commande est sans risque.
#
# Variables d'environnement (utiles avec irm | iex, qui ne prend pas d'options) :
#   NEONFLARE_DISTRO   distro WSL a utiliser (defaut : kali-linux)
#   NEONFLARE_DIR      dossier d'installation (defaut : .\neonflare)
#   NEONFLARE_NO_SHELLS=1 / NEONFLARE_NO_OPEN=1   equivalents de -NoShells / -NoOpen
#
# Messages sans accents : Windows PowerShell 5.1 lit un .ps1 sans BOM en
# ANSI, et un BOM casserait `irm | iex`.

& {
  # Pas de 'Stop' : sous Windows PowerShell 5.1, une commande native qui
  # ecrit sur stderr leverait alors une erreur ; on teste $LASTEXITCODE.
  $ErrorActionPreference = 'Continue'
  $repoUrl = 'https://github.com/gothamblood/NeonFlare'

  $noShells = ($args -contains '-NoShells') -or ($env:NEONFLARE_NO_SHELLS -eq '1')
  $noOpen = ($args -contains '-NoOpen') -or ($env:NEONFLARE_NO_OPEN -eq '1')
  $distro = if ($env:NEONFLARE_DISTRO) { $env:NEONFLARE_DISTRO } else { 'kali-linux' }

  function Step($m) { Write-Host "==> $m" -ForegroundColor Cyan }
  function Ok($m) { Write-Host " +  $m" -ForegroundColor Green }
  function Fail($m) { Write-Host " x  $m" -ForegroundColor Red }

  # wsl.exe ecrit en UTF-16 par defaut ; WSL_UTF8=1 le passe en UTF-8 (WSL
  # recent), et on retire les octets nuls restants pour les versions anciennes.
  $env:WSL_UTF8 = '1'
  # scripts/install.sh (dans WSL) ecrit en UTF-8 : sans ceci, une ancienne
  # console Windows afficherait ses accents de travers.
  try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
  function Get-WslDistros {
    $out = & wsl.exe --list --quiet 2>$null
    if ($LASTEXITCODE -ne 0) { return @() }
    @($out | ForEach-Object { ($_ -replace "`0", '').Trim() } | Where-Object { $_ })
  }

  # ------------------------------------------------------------ 1. WSL + distro
  Step 'WSL2'
  if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) {
    Fail 'wsl.exe introuvable : Windows 10 2004+ ou Windows 11 requis.'
    return
  }
  if ((Get-WslDistros) -notcontains $distro) {
    Write-Host "    Installation de WSL2 + $distro (accepte la fenetre administrateur)..."
    try {
      Start-Process wsl.exe -ArgumentList '--install', '-d', $distro -Verb RunAs -Wait -ErrorAction Stop
    } catch {
      Fail 'installation annulee (droits administrateur refuses).'
      return
    }
    if ((Get-WslDistros) -notcontains $distro) {
      Write-Host ''
      Write-Host "WSL2 est en cours d'installation." -ForegroundColor Yellow
      Write-Host '  1. Redemarre Windows si on te le demande.'
      Write-Host "  2. Ouvre $distro depuis le menu Demarrer et cree ton utilisateur."
      Write-Host '  3. Relance la meme commande d''installation.'
      return
    }
  }
  Ok "$distro present"

  # Aucun utilisateur cree (premier lancement jamais fait) : git clone
  # tournerait en root et la distro resterait a moitie configuree.
  $wslUser = (& wsl.exe -d $distro -- whoami 2>$null | Out-String).Trim()
  if (-not $wslUser -or $wslUser -eq 'root') {
    Write-Host ''
    Write-Host "Ouvre $distro depuis le menu Demarrer, cree ton utilisateur, puis relance la commande." -ForegroundColor Yellow
    return
  }

  # ------------------------------------------------------------------ 2. depot
  Step 'NeonFlare'
  $root = $null
  if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot '..\index.html'))) {
    $root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    Ok "depot existant : $root"
  } else {
    $target = if ($env:NEONFLARE_DIR) { $env:NEONFLARE_DIR } else { Join-Path (Get-Location).Path 'neonflare' }
    if (Test-Path (Join-Path $target 'index.html')) {
      $root = (Resolve-Path $target).Path
      Ok "depot existant : $root"
    } else {
      & wsl.exe -d $distro -u root -- sh -c 'command -v git >/dev/null 2>&1 || { apt-get update -qq && apt-get install -y -qq git; }'
      if ($LASTEXITCODE -ne 0) { Fail "impossible d'installer git dans $distro."; return }
      $parent = Split-Path $target -Parent
      $leaf = Split-Path $target -Leaf
      New-Item -ItemType Directory -Force -Path $parent | Out-Null
      & wsl.exe -d $distro --cd $parent -- git clone --quiet $repoUrl $leaf
      if ($LASTEXITCODE -ne 0) { Fail "git clone a echoue dans $parent."; return }
      $root = (Resolve-Path $target).Path
      Ok "clone dans $root"
    }
  }

  # ----------------------------------------------------- 3. tmux, python3, ttyd
  Step 'Dependances (dans WSL)'
  & wsl.exe -d $distro -u root --cd $root -- bash scripts/install.sh --no-shells --no-open
  if ($LASTEXITCODE -ne 0) { Fail 'scripts/install.sh a echoue (voir ci-dessus).'; return }

  # ------------------------------------------------------- 4-5. site + shells
  if (-not $noOpen) {
    Start-Process (Join-Path $root 'index.html')
    Ok 'NeonFlare ouvert dans le navigateur'
  }

  Write-Host ''
  Write-Host 'Gerer les shells :' -ForegroundColor Cyan
  Write-Host "  $root\scripts\wsl\start-shells.cmd"
  Write-Host "  $root\scripts\wsl\start-shells.cmd status"
  Write-Host "  $root\scripts\wsl\stop-shells.cmd"
  Write-Host ''

  if ($noShells) { return }
  Step 'Shells -- garde cette fenetre ouverte, Ctrl+C pour arreter'
  & (Join-Path $root 'scripts\wsl\start-shells.cmd')
} @args
