@echo off
cd /d "%~dp0"
set PORT=8000
set URL=http://localhost:%PORT%

echo Avvio di NumSound Web su %URL% ...
echo Chiudi questa finestra per fermare il server.

start "" "%URL%"

where python >nul 2>nul
if %errorlevel%==0 (
    python -m http.server %PORT%
    goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 -m http.server %PORT%
    goto :eof
)

echo Errore: Python 3 non trovato. Scaricalo da python.org.
pause
