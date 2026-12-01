import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../lib/deepFreeze.mjs';
import { getChildKeys, getPeriodKey, getPeriodRange, listPeriodKeys } from '../lib/periods.mjs';
import { buildStats, findRewriteEntry, formatStats, parseCommits, parseCorrections } from '../lib/progress.mjs';

const SCRIPT = fileURLToPath(new URL('../progress.mjs', import.meta.url));

const CORRECTIONS = `# Corrections 2026-11

## 2026-11-03: Slack message

**Original**

> please help me to check

**Improved**

> Could you take a look?

**Why**

- Tone: "please help me to check" → "could you take a look": a question sounds less like an order.
- Grammar: "check" → "check it": needs an object.

**Remember**

- take a look at

## 2026-11-20: Commit message

**Original**

> fix bug lastes

**Improved**

> Fix the latest bug

**Why**

- Spelling: "lastes" → "latest".

**Remember**

- Fix …
`;

const buildCard = (back, overrides = {}) => ({ front: 'f', back, example: 'e', due: '2026-12-30', interval: 1, ease: 2.5, ...overrides });

const CARDS = deepFreeze([
    buildCard('take a look at', {
        added: '2026-11-03',
        history: [
            { date: '2026-11-04', grade: 'again', interval: 1 },
            { date: '2026-11-05', grade: 'good', interval: 3 },
        ],
    }),
    buildCard('old card', {
        interval: 30,
        history: [
            { date: '2026-10-01', grade: 'good', interval: 14 },
            { date: '2026-11-06', grade: 'good', interval: 30 },
        ],
    }),
]);

test('periods nest week, month, quarter and year', () => {
    assert.equal(getPeriodKey('week', '2026-11-30'), '2026-11-w4');
    assert.equal(getPeriodKey('quarter', '2026-11-30'), '2026-Q4');
    assert.deepEqual(getPeriodRange('2026-02-w4'), { level: 'week', start: '2026-02-22', end: '2026-02-28' });
    assert.deepEqual(getPeriodRange('2028-02-w4').end, '2028-02-29');
    assert.deepEqual(getPeriodRange('2026-Q4'), { level: 'quarter', start: '2026-10-01', end: '2026-12-31' });
    assert.deepEqual(getChildKeys('2026-Q4'), ['2026-10', '2026-11', '2026-12']);
    assert.deepEqual(getChildKeys('2026'), ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    assert.deepEqual(listPeriodKeys('week', '2026-11-25', '2026-12-09'), ['2026-11-w4', '2026-12-w1', '2026-12-w2']);
    assert.throws(() => getPeriodRange('2026-W49'), /Unknown period/);
});

test('parseCorrections reads entries, notes, tags and phrases', () => {
    const [first, second] = parseCorrections(CORRECTIONS);
    assert.equal(first.date, '2026-11-03');
    assert.equal(first.title, 'Slack message');
    assert.equal(first.original, 'please help me to check');
    assert.deepEqual(first.tags, ['Tone', 'Grammar']);
    assert.deepEqual(first.remember, ['take a look at']);
    assert.deepEqual(second.tags, ['Spelling']);
});

test('buildStats counts only the period', () => {
    const data = {
        entries: parseCorrections(CORRECTIONS),
        cards: CARDS,
        commits: parseCommits('2026-11-03\tLog English correction\n2026-11-05\tReview cards\n2026-11-08\tRecap: 2026-11-w1'),
    };
    const stats = buildStats(data, getPeriodRange('2026-11-w1'));
    assert.equal(stats.days, 7);
    assert.equal(stats.practiceDays, 2);
    assert.equal(stats.texts, 1);
    assert.deepEqual(stats.mistakes, { Grammar: 1, Spelling: 0, Clarity: 0, Tone: 1 });
    assert.equal(stats.cardsAdded, 1);
    assert.equal(stats.reviews, 3);
    assert.equal(stats.again, 1);
    assert.equal(stats.mastered, 1);
    assert.deepEqual(stats.hardest.map((item) => item.back), ['take a look at']);
    assert.match(formatStats(stats), /3 reviews, 1 again \(33%\), 1 reached 30 days/);
    assert.equal(buildStats(data, getPeriodRange('2026-11-w2')).practiceDays, 0);
});

test('findRewriteEntry skips corrections already drilled', () => {
    const entries = parseCorrections(CORRECTIONS);
    const drilled = parseCommits('2026-11-21\tDaily: retries (drill: rewrite 2026-11-20#1)');
    assert.equal(findRewriteEntry(entries, drilled).key, '2026-11-03#1');
    assert.equal(findRewriteEntry(entries.slice(1), drilled), null);
});

test('findRewriteEntry keeps other corrections from a drilled day', () => {
    const sameDay = CORRECTIONS.replace('## 2026-11-03: Slack message', '## 2026-11-20: Slack message');
    const entries = parseCorrections(sameDay);
    assert.deepEqual(entries.map((entry) => entry.key), ['2026-11-20#1', '2026-11-20#2']);
    const drilled = parseCommits('2026-11-21\tDaily: retries (drill: rewrite 2026-11-20#2)');
    assert.equal(findRewriteEntry(entries, drilled).title, 'Slack message');
});

const createNotebook = (context) => {
    const path = mkdtempSync(join(tmpdir(), 'notebook-'));
    context.after(() => rmSync(path, { recursive: true, force: true }));
    execFileSync('git', ['init', '-q', '-b', 'main', path]);
    mkdirSync(join(path, 'vocab'));
    mkdirSync(join(path, 'corrections'));
    writeFileSync(join(path, 'vocab', 'cards.json'), JSON.stringify({ cards: CARDS }));
    writeFileSync(join(path, 'corrections', '2026-11.md'), CORRECTIONS);
    return path;
};

const runScript = (notebook, ...args) => {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], {
        encoding: 'utf8',
        env: { ...process.env, LEARNING_NOTEBOOK: notebook },
    });
    return { ...result, json: result.status === 0 ? JSON.parse(result.stdout) : null };
};

const SECTIONS = deepFreeze(['- good', '- bad', '- phrase', '- focus']);

test('script saves briefs in order, shortest period first, and never overwrites one', (context) => {
    const notebook = createNotebook(context);
    const firstRound = runScript(notebook, 'pending', '10').json;
    const weeks = firstRound.pending.map((item) => item.period);
    assert.ok(weeks.includes('2026-11-w1'));
    assert.ok(weeks.every((key) => key.includes('-w')), 'months wait for their weeks');
    assert.match(runScript(notebook, 'save', '2026-11', ...SECTIONS).stderr, /not ready/);
    const remainingCounts = ['2026-11-w1', '2026-11-w2', '2026-11-w3', '2026-11-w4'].map(
        (key) => runScript(notebook, 'save', key, ...SECTIONS).json.remaining,
    );
    assert.equal(remainingCounts.at(-1), runScript(notebook, 'pending').json.pendingCount);
    assert.ok(remainingCounts.at(-1) > 0, 'the month becomes ready once its last week is saved');
    const brief = readFileSync(join(notebook, 'progress', '2026-11-w1.md'), 'utf8');
    assert.match(brief, /^# Week 2026-11-w1: 2026-11-01 to 2026-11-07/);
    assert.match(brief, /Texts corrected: 1 \(Grammar 1, Spelling 0, Clarity 0, Tone 1\)/);
    assert.match(runScript(notebook, 'save', '2026-11-w1', ...SECTIONS).stderr, /not ready/);
    const month = runScript(notebook, 'pending').json.pending.find((item) => item.period === '2026-11');
    assert.equal(month.briefs.length, 4);
});

test('script refuses an empty section and reports context and the current period', (context) => {
    const notebook = createNotebook(context);
    assert.match(runScript(notebook, 'save', '2999-01-w1', ...SECTIONS).stderr, /not ready/);
    assert.match(runScript(notebook, 'save', '2026-11-w3', '- a', ' ', '- c', '- d').stderr, /"Needs work" needs/);
    assert.equal(existsSync(join(notebook, 'progress', '2026-11-w3.md')), false);
    const contextResult = runScript(notebook, 'context').json;
    assert.deepEqual(contextResult.briefs, []);
    assert.equal(contextResult.recent.length, 2);
    assert.equal(contextResult.rewrite.date, '2026-11-20');
    assert.ok(contextResult.pendingCount > 0);
    const shown = runScript(notebook, 'show', 'month').json;
    assert.equal(shown.latest, null);
    assert.match(shown.current.numbers, /Days practised/);
    assert.equal(runScript(notebook, 'show', 'day').status, 1);
});
