# Współpraca Claude Code i Antigravity CLI (Gemini)

Dwa agenty pracują nad tym samym repozytorium. Claude Code prowadzi pracę, Antigravity CLI (`agy`, modele Gemini) wykonuje zlecone zadania. Celem jest oszczędzanie limitów obu narzędzi bez psucia sobie nawzajem pracy.

## Role

| Claude Code (prowadzący) | Antigravity CLI (wykonawca) |
|---|---|
| rozmowa z użytkownikiem, decyzje, plan etapu | zadania z gotowym opisem: nowe testy, czysty moduł, nowy komponent według wzoru |
| zmiany w solverze MNA, pętli symulacji, typach, store'ach, Electronie | powtarzalne zmiany w wielu plikach według wzoru (np. `case` w `ComponentRenderer.tsx`, pola w Inspektorze) |
| odbiór każdego zlecenia: zmiany, typy, testy, aplikacja | przeszukanie lub streszczenie dużych plików i logów |
| commity na `main` i scalanie gałęzi | dokumentacja według podanego zakresu, drugi przegląd zmian |

Drobnej poprawki w pliku, który Claude ma już przed sobą, nie zleca się: opis i odbiór kosztują więcej niż sama zmiana. Zlecenie opłaca się, gdy wykonawca przeczyta lub napisze dużo więcej, niż zajmie opis i sprawdzenie wyniku.

## Żeby agenty nie psuły sobie pracy

1. **Osobne miejsca.** `agy` nigdy nie pracuje w głównym folderze. Każde zlecenie dostaje własny `git worktree` (`%USERPROFILE%\.agy-worktrees\EmulatorElektroniczny\<zadanie>`) na gałęzi `agy/<zadanie>`, zrobiony z ostatniego commita. Skrypt sam robi tam `npm ci` (bez binarki Electrona), bo piaskownica `agy` nie ma sieci.
2. **Przed zleceniem jest commit.** Worktree widzi tylko zatwierdzone pliki. Zmiany, których wykonawca ma użyć, najpierw idą do commita.
3. **Lista plików.** Zlecenie wymienia pliki, które wolno zmienić. Skrypt porównuje to z rzeczywistymi zmianami i oznacza zlecenie jako nieudane, jeśli wykonawca ruszył coś innego. Nie ufamy deklaracji, tylko `git diff`.
4. **Jeden pisarz na plik.** Dwa zlecenia działające jednocześnie nie mogą mieć wspólnego pliku. Tylko Claude zmienia pliki, w których spotyka się cała aplikacja; skrypt odmawia ich zlecenia: instrukcje agentów (`CLAUDE.md`, `AGENTS.md`, `README.md`), `docs/orkiestracja.md`, `docs/plany/`, `tools/`, konfigurację (`package*.json`, `tsconfig*.json`, `vite/tailwind/postcss.config.*`, `index.html`), `electron/`, `src/types/electronics.ts`, `src/engine/circuitSolver.ts`, `src/engine/simulationLoop.ts`, `src/store/`, `src/App.tsx`, `src/main.tsx`.
5. **Scala tylko Claude.** Wykonawca nie robi commitów na `main`, nie scala i nie wypycha. Commit na gałęzi `agy/…` robi skrypt. Claude czyta zmiany (`git diff main...agy/<zadanie>`), uruchamia `npm run typecheck` i `npm test` i dopiero wtedy przenosi je na `main` jednym commitem.
6. **Wynik sprawdza skrypt.** Typy (`npm run typecheck`) i testy (Vitest, wynik z raportu JSON) uruchamia skrypt po zakończeniu pracy wykonawcy. Raport wykonawcy o tym, że „testy przechodzą”, niczego nie dowodzi.

## Stan prac

Plan etapu w `docs/plany/` jest jedynym miejscem, w którym zapisuje się stan zadań: osobnego `PLAN.md` nie ma. Każde zadanie ma tam numer, wykonawcę, listę plików i stan:
`[ ]` do zrobienia, `[~]` w trakcie (z nazwą gałęzi), `[?]` czeka na odbiór, `[x]` przyjęte na `main`. Stan zmienia Claude; tylko `[x]` oznacza, że zadanie jest gotowe.

## Zlecenie

`node tools/zlec-gemini.mjs --zadanie T1 --opis tools/zlecenia/T1.md --pliki "tests/lexer.test.ts,tests/parser.test.ts"`

Skrypt sprawdza limit Gemini (`agy usage`) i odmawia poniżej 15%. Do opisu dopisuje wspólne zasady z `tools/agy/zasady-zlecenia.md`. Uruchamia `agy` bez okna, w trybie edycji, w piaskownicy i bez `--dangerously-skip-permissions`; wykonawca może uruchomić tylko `npm test`, `npm run typecheck`, `npx vitest run <plik testu z listy>`, `git status` i `git diff`. Potem skrypt sprawdza listę plików, typy i testy; jeśli coś padnie, oddaje wykonawcy wynik (domyślnie raz). Na koniec robi commit na gałęzi i wypisuje krótki raport (kod wyjścia 0 = do odbioru, 2 = nieudane), a pełny zapis rozmowy zostaje w pliku `<zadanie>.zapis.txt` obok worktree. Po odbiorze `--zadanie <id> --sprzataj` usuwa worktree i gałąź (piaskownica `agy` zostawia na nich blokadę usuwania, którą skrypt zdejmuje).

Opis zlecenia (`tools/zlecenia/<zadanie>.md`) zawiera:
- cel w jednym zdaniu i miejsce w planie etapu,
- wejście i wyjście: nazwy, sygnatury, kształt danych, wartości z planu,
- wzór do naśladowania (istniejący plik i funkcja),
- czego nie robić,
- testy, które mają powstać, z konkretnymi sprawdzeniami.

## Limity i przekazanie pracy

- Claude nie czyta pełnych zapisów pracy wykonawcy, tylko raport skryptu i zmiany.
- Gdy Claude kończy się limit: zatrzymuje się po skończonym kroku, zapisuje stan zadań w planie etapu i podaje gotowe polecenie `tools/zlec-gemini.mjs` dla następnego zadania. Gemini może je wykonać, ale nadal na własnej gałęzi; odbiór czeka na Claude.
- Gdy kończy się limit Gemini: skrypt odmawia zlecenia i Claude robi zadanie sam albo czeka.

## Prywatność

Kod wysyłany do Gemini trafia do Google. Wykonawca nie czyta niczego poza swoim worktree, a w opisach zleceń nie ma danych osobowych ani danych logowania.
