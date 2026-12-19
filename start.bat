@echo off
title Arshan ClipForge
echo Starting Arshan ClipForge at http://localhost:5173 ...
start "" http://localhost:5173
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
