@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Project E.X.I.T. V7 - Local Game Server
echo Open http://127.0.0.1:8000 in Chrome or Edge.
echo Close old V6 server first if port 8000 is in use.
echo Optional Groq: set GROQ_API_KEY in this CMD before starting.
echo.
python backend/server.py
if errorlevel 1 (
 echo.
 echo Start failed. Confirm Python is installed or port 8000 is not occupied.
 pause
)
