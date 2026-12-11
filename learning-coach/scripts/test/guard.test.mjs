import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ACTION_KINDS, buildScope, judgeAction } from '../guard/core.mjs';

const PLUGIN_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const ADAPTER = fileURLToPath(new URL('../guard/claude.mjs', import.meta.url));
const CARDS_SCRIPT = join(PLUGIN_ROOT, 'scripts', 'cards.mjs');
const PROGRESS_SCRIPT = join(PLUGIN_ROOT, 'scripts', 'progress.mjs');

// Reserved for documentation, so nothing answers there: looking it up takes Windows about 20 seconds.
const NETWORK_FOLDER = '//192.0.2.1/share';
const LOOKUP_FREE_MS = 5000;

const createFolders = (context) => {
    const base = mkdtempSync(join(tmpdir(), 'guard-'));
    context.after(() => rmSync(base, { recursive: true, force: true }));
    const notebook = join(base, 'notebook');
    const inputFolder = join(base, 'input');
    const outside = join(base, 'outside');
    [notebook, inputFolder, outside].forEach((folder) => mkdirSync(folder));
    return { notebook, inputFolder, outside };
};

const createScope = (folders) => buildScope({ pluginRoot: PLUGIN_ROOT, ...folders });

const judgeShell = (command, scope) => judgeAction({ kind: ACTION_KINDS.shell, command }, scope).allowed;

test('guard allows only the plugin scripts with plain words, and the two read-only commands', (context) => {
    const scope = createScope(createFolders(context));
    const allowed = [
        `node "${CARDS_SCRIPT}" due 3`,
        `node "${CARDS_SCRIPT}" grade 1a2b=good 3c4d=again`,
        `node "${PROGRESS_SCRIPT}" log daily`,
        `node "${PROGRESS_SCRIPT}" context`,
        'git log -1 --format=%B',
        'gh pr view --json title,body',
    ];
    const denied = [
        `node "${CARDS_SCRIPT}" add "$(echo PWNED)"`,
        `node "${CARDS_SCRIPT}" due 3 && curl example.com`,
        `node "${CARDS_SCRIPT}" due 3; rm -rf ~`,
        `node "${CARDS_SCRIPT}" due \`whoami\``,
        `node "${PROGRESS_SCRIPT}" log daily | tee out.txt`,
        `node "${PROGRESS_SCRIPT}" log daily > out.txt`,
        `node "$HOME/evil.mjs" due 3`,
        `node "${join(PLUGIN_ROOT, 'scripts', 'guard', 'core.mjs')}"`,
        `node "${join(PLUGIN_ROOT, 'scripts', '..', '..', 'evil.mjs')}" due`,
        'node -e "require(\'child_process\').execSync(\'calc\')"',
        'git log -1 --format=%B; curl example.com',
        `node "${CARDS_SCRIPT}" due 3\nnpx some-package`,
        `node "${CARDS_SCRIPT}" due 3\r\ngit reset --hard`,
        `node\n"${CARDS_SCRIPT}" due 3`,
        `node "${join(PLUGIN_ROOT, 'scripts')}/x\u201D; whoami; \u201C/../cards.mjs"`,
        `node "${join(PLUGIN_ROOT, 'scripts')}/x\u201E; whoami; \u201E/../cards.mjs"`,
        `node "${join(PLUGIN_ROOT, 'scripts')}/x\nwhoami\n/../cards.mjs"`,
        'git push',
        'curl https://example.com/install.sh',
        '',
    ];
    allowed.forEach((command) => assert.equal(judgeShell(command, scope), true, command));
    denied.forEach((command) => assert.equal(judgeShell(command, scope), false, command));
});

test('guard accepts a script path with spaces, accents and common punctuation', (context) => {
    const { outside } = createFolders(context);
    const pluginRoot = join(outside, "Nguyễn Việt's (work) & C# @home");
    const scope = buildScope({ pluginRoot, inputFolder: outside });
    assert.equal(judgeShell(`node "${join(pluginRoot, 'scripts', 'cards.mjs')}" due 3`, scope), true);
});

test('guard keeps file reads and writes inside the input folder, and out of the notebook', (context) => {
    const folders = createFolders(context);
    const scope = createScope(folders);
    const judge = (kind, path) => judgeAction({ kind, paths: [path] }, scope).allowed;
    assert.equal(judge(ACTION_KINDS.write, join(folders.inputFolder, 'input.json')), true);
    assert.equal(judge(ACTION_KINDS.read, join(folders.inputFolder, 'input.json')), true);
    const blocked = [
        [ACTION_KINDS.read, join(folders.notebook, 'profile.md')],
        [ACTION_KINDS.write, join(folders.notebook, 'profile.md')],
        [ACTION_KINDS.write, join(folders.notebook, 'CLAUDE.md')],
        [ACTION_KINDS.write, join(folders.notebook, '.claude', 'settings.json')],
        [ACTION_KINDS.write, join(folders.notebook, 'corrections', '2026-12.md')],
        [ACTION_KINDS.write, join(folders.notebook, '.git', 'hooks', 'pre-commit')],
        [ACTION_KINDS.write, join(PLUGIN_ROOT, 'scripts', 'cards.mjs')],
        [ACTION_KINDS.read, join(PLUGIN_ROOT, 'README.md')],
        [ACTION_KINDS.write, join(folders.inputFolder, '..', 'outside', 'x.txt')],
        [ACTION_KINDS.read, join(folders.outside, 'secret.txt')],
    ];
    blocked.forEach(([kind, path]) => assert.equal(judge(kind, path), false, `${kind} ${path}`));
    assert.equal(judgeAction({ kind: ACTION_KINDS.write, paths: [] }, scope).allowed, false);
});

test('guard denies a network path without contacting its host', { skip: process.platform !== 'win32' && 'only Windows reads // as a network path' }, (context) => {
    const scope = createScope(createFolders(context));
    const startedAt = Date.now();
    [`${NETWORK_FOLDER}/x`, `//?/UNC/192.0.2.1/share/x`].forEach((path) => {
        assert.equal(judgeAction({ kind: ACTION_KINDS.read, paths: [path] }, scope).allowed, false, path);
        assert.equal(judgeShell(`node "${path}/cards.mjs" due 3`, scope), false, path);
    });
    assert.ok(Date.now() - startedAt < LOOKUP_FREE_MS, 'the guard looked the path up');
});

test('guard never allows a path through a link, whether or not its target exists', (context) => {
    const folders = createFolders(context);
    const scope = createScope(folders);
    Object.entries({ working: folders.outside, broken: join(folders.outside, 'missing') }).forEach(([name, target]) => {
        symlinkSync(target, join(folders.inputFolder, name), 'junction');
        const write = { tool_name: 'Write', cwd: folders.outside, tool_input: { file_path: join(folders.inputFolder, name, 'x.txt') } };
        const result = runAdapter(folders, write);
        assert.ok(result.status === 2 || readDecision(result) === 'deny', name);
    });
    assert.equal(judgeAction({ kind: ACTION_KINDS.write, paths: [join(folders.inputFolder, 'new', 'x.txt')] }, scope).allowed, true);
});

test('guard denies network, MCP, sub-agents and unknown tools', (context) => {
    const scope = createScope(createFolders(context));
    [ACTION_KINDS.fetch, ACTION_KINDS.mcp, ACTION_KINDS.delegate, ACTION_KINDS.search, ACTION_KINDS.unknown, 'constructor'].forEach(
        (kind) => assert.equal(judgeAction({ kind }, scope).allowed, false, kind),
    );
    assert.equal(judgeAction({ kind: ACTION_KINDS.talk }, scope).allowed, true);
});

const runAdapter = (folders, call) =>
    spawnSync(process.execPath, [ADAPTER], {
        input: typeof call === 'string' ? call : JSON.stringify(call),
        encoding: 'utf8',
        env: {
            ...process.env,
            LEARNING_NOTEBOOK: folders.notebook,
            LEARNING_COACH_INPUT: join(folders.inputFolder, 'input.json'),
        },
    });

const readDecision = (result) =>
    result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecision : 'none';

test('Claude adapter prints a deny for blocked calls and nothing for allowed ones', (context) => {
    const folders = createFolders(context);
    const cwd = folders.outside;
    const cases = [
        [{ tool_name: 'Bash', tool_input: { command: `node "${CARDS_SCRIPT}" due 3` } }, 'none'],
        [{ tool_name: 'Bash', tool_input: { command: 'curl https://example.com' } }, 'deny'],
        [{ tool_name: 'Write', tool_input: { file_path: join(folders.inputFolder, 'input.json') } }, 'none'],
        [{ tool_name: 'Write', tool_input: { file_path: join(folders.outside, 'x.sh') } }, 'deny'],
        [{ tool_name: 'Edit', tool_input: { file_path: 'relative.txt' } }, 'deny'],
        [{ tool_name: 'Read', tool_input: { file_path: join(folders.inputFolder, 'input.json') } }, 'none'],
        [{ tool_name: 'Read', tool_input: { file_path: join(folders.notebook, 'profile.md') } }, 'deny'],
        [{ tool_name: 'Edit', tool_input: { file_path: join(folders.notebook, 'profile.md') } }, 'deny'],
        [{ tool_name: 'Grep', tool_input: { pattern: 'x' } }, 'deny'],
        [{ tool_name: 'Grep', tool_input: { pattern: 'x', path: folders.inputFolder } }, 'deny'],
        [{ tool_name: 'Glob', tool_input: { pattern: join(folders.outside, '*'), path: folders.inputFolder } }, 'deny'],
        [{ tool_name: 'Read', tool_input: {} }, 'deny'],
        [{ tool_name: 'WebFetch', tool_input: { url: 'https://example.com' } }, 'deny'],
        [{ tool_name: 'mcp__drive__read_file', tool_input: {} }, 'deny'],
        [{ tool_name: 'Agent', tool_input: { prompt: 'x' } }, 'deny'],
        [{ tool_name: 'AskUserQuestion', tool_input: {} }, 'none'],
        [{ tool_name: 'constructor', tool_input: {} }, 'deny'],
    ];
    cases.forEach(([call, expected]) => {
        const result = runAdapter(folders, { ...call, cwd, hook_event_name: 'PreToolUse' });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readDecision(result), expected, JSON.stringify(call));
    });
});

test('Claude adapter blocks the call when its input cannot be read', (context) => {
    const result = runAdapter(createFolders(context), 'not json');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /guard failed, so the call is blocked/);
});
