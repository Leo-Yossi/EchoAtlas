@echo off
setlocal
chcp 65001 >nul
set "target=E:\EEEEE\英语学习\EchoAtlas"
if not exist "E:\EEEEE\英语学习\" goto fail
if exist "%target%" goto exists
mkdir "%target%" || goto fail
robocopy "%~dp0." "%target%" /E /R:1 /W:1 /XJ /NFL /NDL /NP
if errorlevel 8 goto fail
start "" "%target%\EchoAtlas.exe"
exit /b 0
:exists
echo EchoAtlas already exists. No changes made.
pause
exit /b 1
:fail
echo Cannot install. Check folder permissions and disk space.
pause
exit /b 1
