#!/bin/sh
# Pornirea containerului backend (YT-122): pregateste baza de date, apoi
# porneste serverul. Rulat la fiecare pornire, nu dubleaza nimic.
set -e

# Fara JWT_SECRET dat din afara, se genereaza unul la prima pornire si se
# pastreaza in volumul de date, ca autentificarile sa ramana valide la
# repornire.
if [ -z "$JWT_SECRET" ]; then
  FISIER_SECRET=/app/date/jwt-secret
  if [ ! -f "$FISIER_SECRET" ]; then
    mkdir -p /app/date
    node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" > "$FISIER_SECRET"
  fi
  JWT_SECRET=$(cat "$FISIER_SECRET")
  export JWT_SECRET
fi

# DATE_DEMO=false aplica doar schema, fara facilitatile si conturile de demo.
if [ "$DATE_DEMO" = "false" ]; then
  npm run db:migrate
else
  npm run db:init
fi

exec node src/server.js
