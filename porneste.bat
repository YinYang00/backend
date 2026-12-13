@echo off
rem Porneste toata aplicatia in Docker (YT-122): dublu-click pe acest fisier.
rem Deschide aplicatia in browser cand este gata.
setlocal
cd /d "%~dp0"
title Campus Sports Booking - pornire
set "PROIECT=-f docker-compose.aplicatie.yml -p campus-sports-booking"

echo.
echo  ===== Campus Sports Booking =====
echo.

where docker >nul 2>&1
if errorlevel 1 goto lipsaDocker

docker info >nul 2>&1
if not errorlevel 1 goto pornire

echo  Pornesc Docker Desktop. Poate dura un minut...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
set /a INCERCARI=0
:asteaptaDocker
ping -n 4 127.0.0.1 >nul
docker info >nul 2>&1
if not errorlevel 1 goto pornire
set /a INCERCARI+=1
if %INCERCARI% lss 60 goto asteaptaDocker
echo.
echo  Docker Desktop nu a pornit. Deschide-l din meniul Start, asteapta sa
echo  scrie "Engine running", apoi da din nou dublu-click pe porneste.bat.
goto eroare

:pornire
echo  Pornesc aplicatia. Prima pornire dureaza cateva minute, pentru ca
echo  se descarca si se construiesc componentele. Nu inchide fereastra.
echo.
docker compose %PROIECT% up -d --build --wait
if errorlevel 1 goto eroareAplicatie

start "" http://localhost:8080
echo.
echo  ===== Aplicatia ruleaza =====
echo.
echo  Adresa:           http://localhost:8080  (s-a deschis in browser)
echo  E-mailuri trimise: http://localhost:8081
echo.
echo  Conturi de demo:
echo    Administrator: admin.demo@usv.ro            parola AdminDemo2026
echo    Student:       student.demo@student.usv.ro  parola StudentDemo2026
echo.
echo  Aplicatia ramane pornita si dupa ce inchizi aceasta fereastra.
echo  O opresti cu dublu-click pe opreste.bat.
echo.
pause
exit /b 0

:lipsaDocker
echo  Docker Desktop nu este instalat. Se deschide pagina de descarcare:
echo  instaleaza-l, reporneste calculatorul, apoi da din nou dublu-click
echo  pe porneste.bat.
start "" https://www.docker.com/products/docker-desktop/
goto eroare

:eroareAplicatie
echo.
echo  Aplicatia nu a pornit. Ultimele mesaje ale serverului:
echo.
docker compose %PROIECT% logs --tail 30 backend
echo.
echo  Vezi "Probleme frecvente" in manualul de utilizare.

:eroare
echo.
pause
exit /b 1
