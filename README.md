# Moja kuchárka

Osobná online kuchárka: hľadanie podľa štítkov a ingrediencií, prepočet porcií,
režim varenia, nákupný zoznam, obľúbené a poznámky.

- Recepty sú v priečinku `recipes/`, jeden súbor na recept.
- Kontrola receptov: `python tools/check.py`
- Náhľad na počítači: `python -m http.server 8000` a otvoriť http://localhost:8000

Obľúbené a poznámky sa ukladajú v prehliadači. Po prihlásení kľúčom v časti „Nastavenia“ sa synchronizujú
do súkromného úložiska a recepty sa dajú upravovať priamo na stránke.
