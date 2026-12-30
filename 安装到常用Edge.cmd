@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
start "" "%EDGE%" "edge://extensions/"
start "" explorer.exe /select,"%~dp0extension"
start "" notepad.exe "%~dp0使用说明.md"
