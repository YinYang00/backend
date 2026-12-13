@echo off
rem Opreste aplicatia pornita cu porneste.bat (YT-122). Datele raman.
setlocal
cd /d "%~dp0"
title Campus Sports Booking - oprire
echo.
echo  Opresc aplicatia. Datele (conturi, rezervari) se pastreaza.
echo.
docker compose -f docker-compose.aplicatie.yml -p campus-sports-booking stop
echo.
echo  Gata. O pornesti din nou cu porneste.bat.
echo.
pause
