@echo off
REM make-page.bat — double-clickable wrapper for make-page.ps1.
REM Passes all args through, e.g.:
REM   make-page.bat -Name "Ada" -Business "Ada Bakery" -Idea1 "Morning buns" -Idea2 "Preorders" -Idea3 "Classes"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-page.ps1" %*
