@echo off
rem Opreste aplicatia si sterge toate datele ei (YT-122). La urmatoarea
rem pornire, baza de date este creata din nou, doar cu datele de demo.
setlocal
cd /d "%~dp0"
title Campus Sports Booking - stergerea datelor
echo.
echo  ATENTIE: se sterg toate conturile, rezervarile si facilitatile create
echo  in aplicatie. La urmatoarea pornire raman doar datele de demo.
echo.
choice /c DN /n /m " Stergi datele? Apasa D pentru Da sau N pentru Nu: "
if errorlevel 2 goto renunta
docker compose -f docker-compose.aplicatie.yml -p campus-sports-booking down -v
echo.
echo  Datele au fost sterse. Porneste aplicatia cu porneste.bat.
goto final
:renunta
echo.
echo  Nu am sters nimic.
:final
echo.
pause
