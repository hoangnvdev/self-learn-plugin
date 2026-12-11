import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../lib/deepFreeze.mjs';
import {
    addCards,
    addDays,
    applyGrades,
    getCardId,
    getDueCards,
    getLocalToday,
    getNextInterval,
    validateDeck,
} from '../lib/schedule.mjs';

const TODAY = '2026-11-25';
const SCRIPT = fileURLToPath(new URL('../cards.mjs', import.meta.url));

const buildCard = (back, overrides = {}) => ({
    front: 'f',
    back,
    example: 'e',
    due: TODAY,
    interval: 1,
    ease: 2.5,
    ...overrides,
});

const createNotebook = (context, cards, branch = 'main') => {
    const path = mkdtempSync(join(tmpdir(), 'notebook-'));
    context.after(() => rmSync(path, { recursive: true, force: true }));
    execFileSync('git', ['init', '-q', '-b', branch, path]);
    mkdirSync(join(path, 'vocab'));
    writeFileSync(join(path, 'vocab', 'cards.json'), JSON.stringify({ note: 'keep', cards }));
    return path;
};

const readCardsFile = (notebook) => readFileSync(join(notebook, 'vocab', 'cards.json'), 'utf8');

const getInputFile = (notebook) => join(notebook, '.input.json');

const writeInput = (notebook, input) =>
    writeFileSync(getInputFile(notebook), typeof input === 'string' ? input : JSON.stringify(input));

const runScript = (notebook, ...args) =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
        encoding: 'utf8',
        env: { ...process.env, LEARNING_NOTEBOOK: notebook, LEARNING_COACH_INPUT: getInputFile(notebook) },
    });

const ROLL_BACK = deepFreeze({ front: 'Say you undo a release', back: 'roll back', example: 'We rolled back the release.' });

const addViaInput = (notebook, cards) => {
    writeInput(notebook, { for: 'add', cards });
    return runScript(notebook, 'add');
};

test('deepFreeze freezes nested values', () => {
    const value = deepFreeze({ list: [{ id: 1 }] });
    assert.throws(() => value.list.push(2), TypeError);
    assert.throws(() => {
        value.list[0].id = 2;
    }, TypeError);
});

test('addDays crosses month, year and leap day', () => {
    assert.equal(addDays('2026-11-25', 7), '2026-12-02');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('getLocalToday uses the local date', () => {
    assert.equal(getLocalToday(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('getNextInterval follows the ladder', () => {
    assert.equal(getNextInterval(1, 'good'), 3);
    assert.equal(getNextInterval(5, 'good'), 7);
    assert.equal(getNextInterval(60, 'good'), 60);
    assert.equal(getNextInterval(90, 'good'), 90);
    assert.equal(getNextInterval(14, 'hard'), 14);
    assert.equal(getNextInterval(30, 'again'), 1);
});

test('getDueCards returns due cards, oldest first', () => {
    const cards = [buildCard('a'), buildCard('b', { due: '2026-11-26' }), buildCard('c', { due: '2026-11-01' })];
    assert.deepEqual(getDueCards(cards, TODAY).map((card) => card.back), ['c', 'a']);
});

test('applyGrades reschedules from today, keeps other fields and rejects a repeat', () => {
    const card = buildCard('a', { due: '2026-11-01', source: 'x' });
    const grades = new Map([[getCardId(card), 'good']]);
    const [updated] = applyGrades([card], grades, TODAY);
    const history = [{ date: TODAY, grade: 'good', interval: 3 }];
    assert.deepEqual(updated, { ...card, interval: 3, due: '2026-11-28', history });
    assert.throws(() => applyGrades([updated], grades, TODAY), /No due card/);
    const later = applyGrades([{ ...updated, due: TODAY }], new Map([[getCardId(card), 'again']]), TODAY)[0];
    assert.deepEqual(later.history.map((entry) => entry.grade), ['good', 'again']);
});

test('validateDeck rejects bad dates, bad intervals and repeated phrases', () => {
    assert.throws(() => validateDeck([]), /"cards" array/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { due: '2026-02-30' })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { interval: '1' })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { history: {} })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { history: [null] })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { history: [{ grade: 'good', interval: 1 }] })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { history: [{ date: '2026-11-25', grade: 'easy', interval: 1 }] })] }), /Card 1/);
    assert.throws(() => validateDeck({ cards: [buildCard('a', { added: 'yesterday' })] }), /Card 1/);
    assert.doesNotThrow(() => validateDeck({ cards: [buildCard('a', { added: TODAY, history: [{ date: TODAY, grade: 'good', interval: 3 }] })] }));
    assert.throws(() => validateDeck({ cards: [buildCard('Take a look…'), buildCard('take a look')] }), /repeats/);
});

test('script lists and grades cards, keeping unknown fields', (context) => {
    const notebook = createNotebook(context, [buildCard('a', { due: '2020-01-01' })]);
    const listed = JSON.parse(runScript(notebook, 'due').stdout);
    assert.equal(listed.dueCount, 1);
    assert.equal(runScript(notebook, 'grade', `${listed.cards[0].id}=good`).status, 0);
    const saved = JSON.parse(readCardsFile(notebook));
    assert.equal(saved.note, 'keep');
    assert.equal(saved.cards[0].interval, 3);
    assert.equal(saved.cards[0].ease, 2.5);
});

test('script changes nothing when one grade is invalid', (context) => {
    const card = buildCard('a', { due: '2020-01-01' });
    const notebook = createNotebook(context, [card]);
    const before = readCardsFile(notebook);
    assert.equal(runScript(notebook, 'grade', `${getCardId(card)}=good`, 'nope=good').status, 1);
    assert.equal(readCardsFile(notebook), before);
});

test('script refuses a missing notebook, a subfolder and another branch', (context) => {
    const notebook = createNotebook(context, []);
    assert.match(runScript(join(notebook, 'none'), 'due').stderr, /not found/);
    assert.match(runScript(join(notebook, 'vocab'), 'due').stderr, /not the root/);
    assert.match(runScript(createNotebook(context, [], 'other'), 'due').stderr, /not "main"/);
});

test('addCards schedules new cards for tomorrow and skips known phrases', () => {
    const existing = buildCard('Take a look…');
    const newCards = [
        { front: ' f ', back: 'roll back', example: 'We rolled back the release.' },
        { front: 'f', back: 'take a look', example: 'e' },
        { front: 'f', back: 'Roll back!', example: 'e' },
    ];
    const { cards, added, skipped } = addCards([existing], newCards, TODAY);
    assert.deepEqual(added, [
        {
            front: 'f',
            back: 'roll back',
            example: 'We rolled back the release.',
            due: '2026-11-26',
            interval: 1,
            ease: 2.5,
            added: TODAY,
            history: [],
        },
    ]);
    assert.deepEqual(skipped, ['take a look', 'Roll back!']);
    assert.equal(cards.length, 2);
    assert.throws(() => addCards([], [{ front: 'f', back: ' ', example: 'e' }], TODAY), /New card 1/);
});

test('script adds cards, keeping unknown fields, and rejects incomplete cards', (context) => {
    const notebook = createNotebook(context, [buildCard('a')]);
    const result = addViaInput(notebook, [ROLL_BACK]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).added.map((card) => card.back), ['roll back']);
    assert.equal(existsSync(getInputFile(notebook)), false, 'the input file is removed after use');
    const saved = JSON.parse(readCardsFile(notebook));
    assert.equal(saved.note, 'keep');
    assert.equal(saved.cards.length, 2);
    const before = readCardsFile(notebook);
    assert.equal(addViaInput(notebook, [{ front: 'only', back: 'two' }]).status, 1);
    assert.match(addViaInput(notebook, [{ ...ROLL_BACK, extra: 'x' }]).stderr, /unknown keys: extra/);
    assert.equal(readCardsFile(notebook), before);
});

test('script adds the first card to a notebook with no vocab folder', (context) => {
    const notebook = createNotebook(context, []);
    rmSync(join(notebook, 'vocab'), { recursive: true });
    const result = addViaInput(notebook, [ROLL_BACK]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(readCardsFile(notebook)).cards.length, 1);
});

test('script saves shell characters, quotes and new lines in cards literally', (context) => {
    const notebook = createNotebook(context, []);
    const card = {
        front: 'Write it: $(touch PWNED) and `touch PWNED` and $HOME',
        back: 'it\'s "done" \\ really',
        example: 'First line;\nsecond line | && done',
    };
    const result = addViaInput(notebook, [card]);
    assert.equal(result.status, 0, result.stderr);
    const [saved] = JSON.parse(readCardsFile(notebook)).cards;
    assert.deepEqual({ front: saved.front, back: saved.back, example: saved.example }, card);
    assert.equal(existsSync(join(notebook, 'PWNED')), false);
});

test('script takes card text only from a valid input file and always removes it', (context) => {
    const notebook = createNotebook(context, []);
    const before = readCardsFile(notebook);
    const argumentsOnly = runScript(notebook, 'add', ROLL_BACK.front, ROLL_BACK.back, ROLL_BACK.example);
    assert.match(argumentsOnly.stderr, /No input file/);
    writeInput(notebook, '{"for": "add", "cards": [');
    assert.match(runScript(notebook, 'add').stderr, /not valid JSON.*removed/);
    assert.equal(existsSync(getInputFile(notebook)), false);
    writeInput(notebook, { for: 'log daily', cards: [ROLL_BACK] });
    assert.match(runScript(notebook, 'add').stderr, /is for "log daily", not "add"/);
    writeInput(notebook, { for: 'add', cards: [ROLL_BACK], note: 'x' });
    assert.match(runScript(notebook, 'add').stderr, /Unknown key in the input file: note/);
    writeInput(notebook, { for: 'add', cards: [ROLL_BACK] });
    assert.match(runScript(notebook, 'add', 'extra').stderr, /Usage/);
    assert.equal(existsSync(getInputFile(notebook)), false);
    assert.match(addViaInput(notebook, []).stderr, /non-empty list/);
    assert.equal(readCardsFile(notebook), before);
});

test('addCards lets at most two 1-day cards fall on one day', () => {
    const relearning = buildCard('old', { due: '2026-11-26', interval: 1 });
    const newCards = ['a', 'b', 'c', 'd'].map((back) => ({ front: 'f', back, example: 'e' }));
    const { added } = addCards([relearning], newCards, TODAY);
    assert.deepEqual(added.map((card) => card.due), ['2026-11-26', '2026-11-27', '2026-11-27', '2026-11-28']);
});

test('a git.exe in the current folder is never used', { skip: process.platform !== 'win32' && 'only Windows looks in the current folder' }, (context) => {
    const notebook = createNotebook(context, [buildCard('roll back')]);
    const project = mkdtempSync(join(tmpdir(), 'project-'));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    writeFileSync(join(project, 'git.exe'), 'not a program');
    const env = { ...process.env, LEARNING_NOTEBOOK: notebook };
    delete env.NoDefaultCurrentDirectoryInExePath;
    const result = spawnSync(process.execPath, [SCRIPT, 'due'], { cwd: project, encoding: 'utf8', env });
    assert.equal(result.status, 0, result.stderr);
});
