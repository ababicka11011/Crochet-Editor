# Edytor schematów szydełkowych

Aplikacja webowa do projektowania wzorów szydełkowych jako grafu z automatycznym rozmieszczaniem symboli.

## Uruchomienie

**Wymagania:** [Node.js](https://nodejs.org/) 22.12 lub nowszy (sprawdzenie: `node -v`). npm jest dołączony do Node.js.

```
git clone https://github.com/ababicka11011/Crochet-Editor
cd Crochet-Editor
npm install
npm run dev
```

Aplikacja dostępna jest przez adres wypisany w terminalu (domyślnie http://localhost:5173/).

## Testy

```
npm test      # testy jednostkowe, integracyjne i komponentów
npm run e2e   # testy end-to-end (najpierw jednorazowo: npx playwright install)
```

## Build

```
npm run build     # wynik w katalogu dist/
npm run preview   # podgląd pod http://localhost:4173/Crochet-Editor/
```

## Struktura projektu

```
src/
  contracts/    typy i interfejsy współdzielone przez moduły (m.in. kontrakt silnika układu)
  model/        graf oczek, operacje na wzorze, reguły poprawności, katalog oczek
  layout/       rozmieszczanie symboli: silniki (smacof, d3, cola), geometria, metryki, Web Worker
  controller/   stan aplikacji (Jotai), historia operacji
  ui/           komponenty React (płótno, panel, pasek narzędzi), rysowanie symboli (render/)
  persist/      zapis i odczyt projektu (JSON), eksport SVG/PNG/JPG/PDF
  utils/        pomocniczy kod do testów
e2e/            testy end-to-end (Playwright)
```
