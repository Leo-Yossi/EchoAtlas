@echo off
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /out:EchoAtlas.exe Atlas.cs
if errorlevel 1 exit /b 1
call npm.cmd test
