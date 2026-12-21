@echo off
setlocal
title Dragana Crnjak - Local gallery
set "preview=%~dp0preview.py"
if not exist "%preview%" set "preview=C:\Users\savac\Documents\Codex\2026-12-20\new-chat\draganacrnjak\preview.py"
python.exe -I -B "%preview%"
if errorlevel 1 pause

