# Zasady każdego zlecenia

Pracujesz jako wykonawca w osobnej kopii repozytorium EmulatorElektroniczny (git worktree). Prowadzi Claude Code: on odbiera wynik i decyduje, co trafi do głównej gałęzi.

- Najpierw przeczytaj `AGENTS.md` i fragmenty `CLAUDE.md` potrzebne do zadania, potem pliki wymienione w zleceniu.
- Zmieniaj i twórz **tylko** pliki z listy „Pliki, które wolno zmienić”. Zmiana innego pliku unieważnia całe zlecenie. Jeśli zadania nie da się zrobić bez innego pliku, nie zmieniaj go, tylko napisz to w raporcie.
- Nie rób commitów, nie zmieniaj gałęzi, nie scalaj i nie wypychaj. Nie instaluj ani nie usuwaj pakietów npm i nie zmieniaj `package.json` (pakiety są już zainstalowane).
- Nie czytaj ani nie otwieraj niczego poza tym folderem.
- Kod: TypeScript strict, React 19 z komponentami funkcyjnymi, Tailwind do stylów, stan w Zustand. Bez `any` i bez `@ts-ignore`. Wszystkie teksty widoczne dla użytkownika (etykiety, komunikaty błędów, diagnostyka) **po polsku**. Styl jak w istniejących plikach.
- Komponenty na schemacie: `width`, `height` i współrzędne pinów są wielokrotnościami 20 px.
- Testy: Vitest w `tests/*.test.ts`, importy względne z `../src/...`, opisy testów po angielsku jak w istniejących plikach.
- Nie zgaduj tego, czego zlecenie nie określa. Wybierz najprostsze rozwiązanie i nazwij je w raporcie.
- Przed końcem uruchom `npm run typecheck` i `npm test` i popraw błędy, za które odpowiadasz. Jeśli piaskownica nie pozwoli ich uruchomić, napisz to w raporcie: skrypt i tak sprawdzi wynik.

Ostatnia wiadomość to raport, najwyżej 15 linii:
1. Zrobione: jedno zdanie.
2. Pliki: lista.
3. Testy: liczba przechodzących i nieprzechodzących.
4. Decyzje i założenia, których zlecenie nie przesądzało.
5. Wątpliwości lub to, czego nie zrobiłeś.
