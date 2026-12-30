param([switch]$Check,[switch]$VoiceOnly)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$edge=Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
if(-not (Test-Path -LiteralPath $edge)){$edge=Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'}
if(-not (Test-Path -LiteralPath $edge)){throw 'Microsoft Edge not found'}
$extension=Join-Path $PSScriptRoot 'extension'
$profile=Join-Path $PSScriptRoot 'ReviewBrowser'
$baseUrl='http://127.0.0.1:46188/'
$helper=$null
try { $state=Invoke-RestMethod -Uri ($baseUrl+'status') -TimeoutSec 2 }catch{ $state=$null }
if(!$state){
  $helper=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'local.cjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
  Start-Sleep -Milliseconds 500
  $state=Invoke-RestMethod -Uri ($baseUrl+'status') -TimeoutSec 2
}
if($state.v -ne 1){throw 'The voice helper port is busy.'}
$entry=([Uri](Join-Path $PSScriptRoot 'start.html')).AbsoluteUri
$flags=@('--no-first-run','--no-default-browser-check',('--user-data-dir="'+$profile+'"'),('--load-extension="'+$extension+'"'),$entry)
if($Check){
 $flags[2]='--user-data-dir="'+(Join-Path $PSScriptRoot 'check-launch')+'"'
 $flags+=@('--headless=new','--disable-gpu','--disable-background-networking','--disable-sync','--remote-debugging-port=0')
 $p=Start-Process -FilePath $edge -ArgumentList $flags -WindowStyle Hidden -PassThru
 Write-Output $p.Id
 exit
}
if(!$VoiceOnly){Start-Process -FilePath $edge -ArgumentList $flags -WindowStyle Normal}
Write-Host 'Alt+Shift+D = capture  |  Alt+Shift+K = inspect'
if($helper){
 Write-Host 'Press Enter to stop offline voice when done.'
 [void](Read-Host)
 if(!$helper.HasExited){$helper.Kill()}
}
