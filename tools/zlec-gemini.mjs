// Zlecenie zadania dla Antigravity CLI (agy, Gemini) w osobnym git worktree. Zasady: docs/orkiestracja.md
// node tools/zlec-gemini.mjs --zadanie T1 --opis tools/zlecenia/T1.md --pliki "tests/lexer.test.ts,tests/parser.test.ts"
//   [--model gemini-4-carbon-high] [--poprawki 1] [--limit 30m] [--min-limit 15]
// node tools/zlec-gemini.mjs --zadanie T1 --sprzataj   (po odbiorze)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) =>
    a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? 'tak' : all[i + 1]]] : acc, []));
const fail = msg => { console.error('BŁĄD: ' + msg); process.exit(1); };
for (const k of args.sprzataj ? ['zadanie'] : ['zadanie', 'opis', 'pliki']) if (!args[k]) fail(`brak --${k}`);
if (!/^[\w.-]+$/.test(args.zadanie)) fail('nazwa zadania: tylko litery, cyfry, kropka, myślnik');

// Testy nie potrzebują binarki Electrona; npm bez reklam i audytu
const env = { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: '1', npm_config_fund: 'false', npm_config_audit: 'false', NO_COLOR: '1', FORCE_COLOR: '0' };
const run = (cmd, argv, opts = {}) => {
    const r = spawnSync(cmd, argv, { encoding: 'utf8', maxBuffer: 64 << 20, shell: false, env, ...opts });
    return { code: r.status ?? 1, out: (r.stdout || '') + (r.stderr || ''), error: r.error };
};
// npm to plik .cmd: na Windows uruchamia się go przez cmd.exe (spawn bez powłoki odmawia .cmd)
const npm = (cwd, ...a) => process.platform === 'win32'
    ? run('cmd.exe', ['/d', '/s', '/c', 'npm', ...a], { cwd, timeout: 15 * 60000 })
    : run('npm', a, { cwd, timeout: 15 * 60000 });
const git = (cwd, ...a) => run('git', ['-c', 'safe.directory=*', '-C', cwd, ...a]);
const top = git('.', 'rev-parse', '--show-toplevel');
if (top.code) fail('to nie jest repozytorium git');
const root = top.out.trim();

// Po odbiorze: --sprzataj usuwa worktree i gałąź. Piaskownica agy zostawia w nich blokadę usuwania (ACL), stąd icacls.
if (args.sprzataj) {
    const wt = join(homedir(), '.agy-worktrees', basename(root), args.zadanie), meta = join(root, '.git', 'worktrees', args.zadanie);
    for (const d of [wt, meta]) if (existsSync(d)) { run('icacls', [d, '/reset', '/T', '/C', '/Q']); run('attrib', ['-R', join(d, '*'), '/S', '/D']); }
    console.log(git(root, 'worktree', 'remove', '--force', wt).out.trim() || 'worktree usunięty');
    if (existsSync(wt)) rmSync(wt, { recursive: true, force: true });
    if (existsSync(meta)) rmSync(meta, { recursive: true, force: true });
    for (const f of ['.zapis.txt', '.raport.md', '.testy.json']) rmSync(wt + f, { force: true });
    git(root, 'worktree', 'prune');
    console.log(git(root, 'branch', '-D', `agy/${args.zadanie}`).out.trim());
    process.exit(0);
}

const model = args.model || 'gemini-4-carbon-high', minLimit = +(args['min-limit'] || 15), retries = +(args.poprawki ?? 1);
const allowed = args.pliki.split(',').map(s => s.trim().replace(/\\/g, '/')).filter(Boolean);
const globRe = g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$', 'i');
const isAllowed = f => allowed.some(g => globRe(g).test(f));

// Pliki, w których spotyka się cała aplikacja (typy, solver, pętla symulacji, store'y, Electron, konfiguracja), zmienia tylko Claude.
const claudeOnly = [
    /^(CLAUDE|AGENTS|GEMINI|README)\.md$/i, /^docs\/orkiestracja\.md$/i, /^docs\/plany\//i, /^tools\//i, /^\.github\//i,
    /^package(-lock)?\.json$/i, /^tsconfig.*\.json$/i, /^(vite|tailwind|postcss)\.config\./i, /^index\.html$/i, /^\.gitignore$/i,
    /^electron\//i, /^src\/types\/electronics\.ts$/i, /^src\/engine\/circuitSolver\.ts$/i, /^src\/engine\/simulationLoop\.ts$/i,
    /^src\/store\//i, /^src\/App\.tsx$/i, /^src\/main\.tsx$/i,
];
const forbidden = allowed.filter(f => claudeOnly.some(re => re.test(f)));
if (forbidden.length) fail(`tych plików nie zleca się wykonawcy (docs/orkiestracja.md): ${forbidden.join(', ')}`);

// 1. Limit Gemini
const usage = run('agy', ['usage'], { timeout: 30000 }).out;
const left = [...usage.matchAll(/Gemini Models\s+(?:Weekly|Five Hour) Limit Remaining\s+(\d+)%/g)].map(m => +m[1]);
if (!left.length) fail('nie udało się odczytać limitu z „agy usage”:\n' + usage.slice(0, 400));
if (Math.min(...left) < minLimit) fail(`limit Gemini: zostało ${Math.min(...left)}%, próg ${minLimit}%`);

// 2. Worktree z ostatniego commita
const head = git(root, 'rev-parse', 'HEAD');
if (head.code) fail('repozytorium nie ma jeszcze commita');
const base = head.out.trim(), branch = `agy/${args.zadanie}`;
const dirty = git(root, 'status', '--porcelain', '--untracked-files=no').out.trim();
if (dirty) console.log('UWAGA: niezatwierdzone zmiany w głównym folderze nie trafią do worktree.');
const home = join(homedir(), '.agy-worktrees', basename(root)); mkdirSync(home, { recursive: true });
const wt = join(home, args.zadanie), log = wt + '.zapis.txt', report = wt + '.raport.md', results = wt + '.testy.json';
if (existsSync(wt)) fail(`worktree już istnieje: ${wt}`);
const add = git(root, 'worktree', 'add', '-b', branch, wt, base);
if (add.code) fail(add.out);

// Pakiety npm instaluje skrypt, zanim wykonawca zacznie (piaskownica agy nie ma dostępu do sieci ani poza worktree).
const install = npm(wt, 'ci', '--no-audit', '--no-fund');
if (install.code) fail('npm ci w worktree nie przeszło:\n' + install.out.slice(-1500));

// 3. Praca wykonawcy
const rules = readFileSync(join(root, 'tools/agy/zasady-zlecenia.md'), 'utf8');
const task = readFileSync(join(root, args.opis), 'utf8');
// agy dopuszcza polecenia tylko w dokładnym brzmieniu; dostęp poza worktree wyłączony na czas zlecenia
const testFiles = allowed.filter(f => /^tests\/[\w.-]+\.test\.ts$/.test(f));
const commands = ['npm test', 'npm run typecheck', ...testFiles.map(f => `npx vitest run ${f}`), 'git status', 'git diff'];
const settings = JSON.stringify({ allowNonWorkspaceAccess: false, permissions: { allow: commands.map(c => `command(${c})`) } });
const files = `\n\n## Pliki, które wolno zmienić\n${allowed.map(f => '- `' + f + '`').join('\n')}\n\n## Polecenia, które możesz uruchomić (dokładnie w tym brzmieniu, inne zostaną odrzucone)\n${commands.map(c => '- `' + c + '`').join('\n')}\n`;
const agy = (prompt, cont) => {
    const a = ['-p', prompt, '--mode', 'accept-edits', '--sandbox', '--model', model, '--print-timeout', args.limit || '30m', '--settings', settings, ...(cont ? ['--continue'] : [])];
    const t0 = Date.now(), r = run('agy', a, { cwd: wt, timeout: 45 * 60000 });
    appendFileSync(log, `\n===== ${new Date().toISOString()} (${Math.round((Date.now() - t0) / 1000)} s, kod ${r.code})\n${prompt}\n----- odpowiedź\n${r.out}\n`);
    return r.out.trim();
};

// Sprawdzenie robi skrypt: lista plików, typy (tsc), testy (wynik z raportu JSON Vitesta, nie z deklaracji).
const checks = () => {
    git(wt, 'add', '-A');
    const changed = git(wt, 'diff', '--cached', '--name-only', base).out.split('\n').filter(Boolean);
    const outside = changed.filter(f => !isAllowed(f));
    const tsc = npm(wt, 'run', 'typecheck');
    const typeErrors = tsc.code ? tsc.out.split('\n').filter(l => /error TS/.test(l)).map(l => l.trim()).slice(0, 15) : [];
    if (tsc.code) return { changed, outside, typeErrors: typeErrors.length ? typeErrors : [tsc.out.slice(-800)], pass: 0, fail: NaN, failed: [], tail: '' };

    rmSync(results, { force: true });
    const t = run(process.execPath, [join(wt, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile=${results}`], { cwd: wt, timeout: 15 * 60000 });
    const json = existsSync(results) ? JSON.parse(readFileSync(results, 'utf8')) : null;
    if (!json) return { changed, outside, typeErrors: [], pass: 0, fail: NaN, failed: [], tail: t.out.slice(-1500) };
    const failedResults = json.testResults.flatMap(f => f.assertionResults.filter(a => a.status === 'failed'));
    const suiteErrors = json.testResults.filter(f => f.status === 'failed' && f.message).map(f => `${basename(f.name)}: ${f.message}`);
    const tail = [...suiteErrors, ...failedResults.flatMap(a => a.failureMessages.map(m => `${a.fullName}: ${m.split('\n').slice(0, 6).join('\n')}`))].join('\n').slice(0, 4000);
    const failCount = json.numFailedTests + (json.numFailedTestSuites > 0 && json.numFailedTests === 0 ? json.numFailedTestSuites : 0);
    return { changed, outside, typeErrors: [], pass: json.numPassedTests, fail: failCount, failed: failedResults.map(a => a.fullName).slice(0, 15), tail };
};
const broken = c => c.typeErrors.length > 0 || !(c.fail === 0);

let answer = agy(rules + '\n\n' + task + files), c = checks();
for (let i = 0; i < retries && broken(c) && !c.outside.length; i++) {
    answer = agy(`Sprawdzenie po Twojej pracy nie przeszło. Popraw tylko pliki z listy i zakończ raportem.\n\nBłędy typów:\n${c.typeErrors.join('\n') || 'brak'}\n\nNieudane testy:\n${c.failed.join('\n') || 'brak'}\n\n${c.tail}`, true);
    c = checks();
}

// 4. Commit na gałęzi wykonawcy i raport
const ok = !c.outside.length && !broken(c) && c.changed.length > 0;
if (c.changed.length) git(wt, '-c', 'user.name=Antigravity (Gemini)', '-c', 'user.email=agy@localhost', 'commit', '-q', '--no-verify', '-m', `agy ${args.zadanie}: ${ok ? 'do odbioru' : 'NIEUDANE'}`);
const summary = [
    `# Zlecenie ${args.zadanie}: ${ok ? 'DO ODBIORU' : 'NIEUDANE'}`,
    `gałąź ${branch}, worktree ${wt}, model ${model}`,
    `zmienione pliki: ${c.changed.join(', ') || 'brak'}`,
    ...(c.outside.length ? [`POZA LISTĄ: ${c.outside.join(', ')}`] : []),
    ...(c.typeErrors.length ? ['typy: ' + c.typeErrors.join('; ')] : []),
    `testy: ${c.pass} przechodzi, ${c.fail} nie` + (c.failed.length ? ` (${c.failed.join('; ')})` : ''),
    `odbiór: git diff main...${branch}`,
    '', '## Raport wykonawcy', answer.split('\n').slice(-25).join('\n').slice(0, 3000)
].join('\n');
writeFileSync(report, summary);
console.log(summary + `\n\npełny zapis: ${log}`);
process.exit(ok ? 0 : 2);
