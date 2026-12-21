#!/bin/bash
cd "$(dirname "$0")"

PORT=8000
URL="http://localhost:$PORT"

echo "Avvio di NumSound Web su $URL ..."
echo "Chiudi questa finestra per fermare il server."

# Apre il browser automaticamente dopo 1 secondo
(sleep 1 && (open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null)) &

# Avvia il server Python
if command -v python3 &>/dev/null; then
    python3 -m http.server $PORT
elif command -v python &>/dev/null; then
    python -m http.server $PORT
else
    echo "Errore: Python 3 non trovato sul sistema."
    read -p "Premi Invio per uscire..."
fi
