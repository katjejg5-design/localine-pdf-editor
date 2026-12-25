@echo off
title VerbalPDF Local Server
echo Starting VerbalPDF on http://localhost:8765 ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -OpenBrowser
pause
