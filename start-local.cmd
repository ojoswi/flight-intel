@echo off
REM Starts Flight Intel at http://localhost:8765/index.html using Windows PowerShell only.
REM No Node.js or Python needed. Keep the window open while using Tableau.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
