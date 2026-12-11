import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ACTION_KINDS, buildScope, judgeAction } from '../guard/core.mjs';

const GUARD_FOLDER = fileURLToPath(new URL('../guard/', import.meta.url));
const SESSION_MODULE = new URL('../guard/session.mjs', import.meta.url).href;
const DAY_SECONDS = 24 * 60 * 60;

const createHome = (context) => {
    const home = mkdtempSync(join(tmpdir(), 'agent-guard-'));
    context.after(() => rmSync(home, { recursive: true, force: true }));
    const appScripts = join(home, 'app', 'scripts');
    const notebook = join(home, 'notebook');
    [appScripts, notebook].forEach((folder) => mkdirSync(folder, { recursive: true }));
    ['cards.mjs', 'progress.mjs'].forEach((name) => writeFileSync(join(appScripts, name), ''));
    return { home, appScripts, notebook, inputFile: join(home, 'input', 'input.json') };
};

const runGuard = (sandbox, adapter, call) =>
    spawnSync(process.execPath, [join(GUARD_FOLDER, adapter)], {
        input: typeof call === 'string' ? call : JSON.stringify(call),
        encoding: 'utf8',
        env: { ...process.env, LEARNING_COACH_HOME: sandbox.home, LEARNING_COACH_INPUT: '' },
    });

const scriptCommand = (sandbox, words) => `node "${join(sandbox.appScripts, 'cards.mjs')}" ${words}`;

test('a leading $HOME in the script path is read as the home folder, and nothing else with $ is', () => {
    const scope = buildScope({ pluginRoot: join(homedir(), '.learning-coach', 'app'), inputFolder: tmpdir() });
    const judge = (command) => judgeAction({ kind: ACTION_KINDS.shell, command }, scope).allowed;
    assert.equal(judge('node "$HOME/.learning-coach/app/scripts/cards.mjs" due 3'), true);
    assert.equal(judge('node "$HOME\\.learning-coach\\app\\scripts\\progress.mjs" context'), true);
    assert.equal(judge('node "$HOME/.learning-coach/app/scripts/../../evil.mjs" due'), false);
    assert.equal(judge('node "$HOMEPATH/.learning-coach/app/scripts/cards.mjs" due'), false);
    assert.equal(judge('node "$HOME/.learning-coach/app/scripts/cards.mjs" due $(whoami)'), false);
    assert.equal(judge('node "/x/$HOME/.learning-coach/app/scripts/cards.mjs" due'), false);
});

const codexCall = (sandbox, sessionId, tool_name, tool_input) => ({
    session_id: sessionId,
    cwd: sandbox.notebook,
    hook_event_name: 'PreToolUse',
    tool_name,
    tool_input,
});

const readCodexDecision = (result) =>
    result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecision : 'none';

test('Codex guard lets everything through until a learning-coach script runs, then guards that session only', (context) => {
    const sandbox = createHome(context);
    const curl = { command: 'curl https://example.com' };
    assert.equal(readCodexDecision(runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', curl))), 'none');
    const start = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: scriptCommand(sandbox, 'due 3') }));
    assert.equal(readCodexDecision(start), 'none', start.stderr);
    assert.equal(readCodexDecision(runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', curl))), 'deny');
    assert.equal(readCodexDecision(runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's2', 'Bash', curl))), 'none');
});

test("a skill's first step, the version check, turns the guard on in both agents", (context) => {
    const sandbox = createHome(context);
    const firstStep = `node "${join(sandbox.appScripts, 'progress.mjs')}" check-app 0.7.0`;
    ['codex.mjs', 'copilot.mjs'].forEach((adapter) => {
        const runCommand = (command) => runGuard(sandbox, adapter, codexCall(sandbox, adapter, 'Bash', { command }));
        assert.equal(runCommand(firstStep).stdout, '', adapter);
        assert.match(runCommand('curl https://example.com').stdout, /"deny"/, adapter);
        assert.equal(runCommand(firstStep).stdout, '', adapter);
    });
});

test('a first script call with a second command after it is denied and turns the guard on', (context) => {
    const sandbox = createHome(context);
    const command = `${scriptCommand(sandbox, 'due 3')}\nwhoami`;
    const calls = [{ command }, { command: ['bash', '-c', command, 'extra'] }];
    calls.forEach((input, index) => {
        const first = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, `s${index}`, 'Bash', input));
        assert.equal(readCodexDecision(first), 'deny', JSON.stringify(input));
        const next = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, `s${index}`, 'Bash', { command: 'ls' }));
        assert.equal(readCodexDecision(next), 'deny', JSON.stringify(input));
    });
});

test('Codex guard judges shell forms, patches and other tools in a guarded session', (context) => {
    const sandbox = createHome(context);
    runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: scriptCommand(sandbox, 'due 3') }));
    const script = join(sandbox.appScripts, 'progress.mjs');
    const patch = (path) => `*** Begin Patch\n*** Add File: ${path}\n+{}\n*** End Patch\n`;
    const cases = [
        ['Bash', { command: ['bash', '-lc', scriptCommand(sandbox, 'due 3')] }, 'none'],
        ['Bash', { command: ['powershell.exe', '-NoProfile', '-Command', scriptCommand(sandbox, 'due 3')] }, 'none'],
        ['exec_command', { cmd: ['node', script, 'log', 'daily'] }, 'none'],
        ['exec_command', { cmd: ['node', script, 'log', 'daily && curl x'] }, 'deny'],
        ['Bash', { command: ['bash', '-lc', 'cat ~/.ssh/id_rsa'] }, 'deny'],
        ['Bash', { command: ['bash', '-c', 'curl x', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: ['bash', '-c', '-c', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: ['./bash', '-c', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: ['bash', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: ['cmd', '/c', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: ['cmd.exe', '/c', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: [join(sandbox.notebook, 'bash'), '-c', scriptCommand(sandbox, 'due 3')] }, 'deny'],
        ['Bash', { command: [join(sandbox.home, 'bash'), '-c', scriptCommand(sandbox, 'due 3')] }, 'none'],
        ['exec_command', { cmd: scriptCommand(sandbox, 'due 3'), shell: './bash' }, 'deny'],
        ['Bash', { command: `${scriptCommand(sandbox, 'due 3')}\nnpx some-package` }, 'deny'],
        ['exec_command', { cmd: 'curl x', command: scriptCommand(sandbox, 'due 3') }, 'deny'],
        ['exec_command', { cmd: ['node', '$HOME/.learning-coach/app/scripts/cards.mjs', 'due'] }, 'deny'],
        ['apply_patch', { command: patch(sandbox.inputFile) }, 'none'],
        ['apply_patch', { command: `${patch(sandbox.inputFile)}  ${patch(join(sandbox.notebook, 'profile.md')).split('\n')[1]}` }, 'deny'],
        ['apply_patch', { command: patch(sandbox.inputFile), patch: patch(join(sandbox.notebook, 'profile.md')) }, 'deny'],
        ['apply_patch', { command: patch(join(sandbox.notebook, 'profile.md')) }, 'deny'],
        ['apply_patch', { command: patch(join(sandbox.appScripts, 'cards.mjs')) }, 'deny'],
        ['apply_patch', { command: patch(join(sandbox.home, 'config.json')) }, 'deny'],
        ['apply_patch', { command: 'no file headers' }, 'deny'],
        ['update_plan', {}, 'none'],
        ['mcp__drive__read', {}, 'deny'],
        ['web_search', {}, 'deny'],
        ['view_image', { path: 'x.png' }, 'deny'],
    ];
    cases.forEach(([tool, input, expected]) => {
        const result = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', tool, input));
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readCodexDecision(result), expected, `${tool} ${JSON.stringify(input)}`);
    });
});

test('Codex guard turns on when a call names a learning-coach skill file', (context) => {
    const sandbox = createHome(context);
    const skill = 'C:/Users/me/.codex/plugins/cache/self-learn/learning-coach/0.6.0/skills/daily/SKILL.md';
    const reading = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: `cat "${skill}"` }));
    assert.equal(readCodexDecision(reading), 'none', 'the agent needs the skill text to run the lesson');
    const result = runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: 'ls' }));
    assert.equal(readCodexDecision(result), 'deny');
});

test('a lesson does not start when its session cannot be marked, and other work goes on', (context) => {
    const sandbox = createHome(context);
    writeFileSync(join(sandbox.home, 'guard'), '');
    const runCommand = (adapter, command) => runGuard(sandbox, adapter, codexCall(sandbox, 's1', 'Bash', { command }));
    const codex = runCommand('codex.mjs', scriptCommand(sandbox, 'due 3'));
    assert.equal(readCodexDecision(codex), 'deny');
    assert.match(codex.stderr, /guard failed, so the call is blocked/);
    assert.equal(runCommand('copilot.mjs', scriptCommand(sandbox, 'due 3')).status, 1);
    assert.equal(readCodexDecision(runCommand('codex.mjs', 'ls')), 'none');
});

test('Codex guard reads patch headers as Codex does, whatever characters hide them', (context) => {
    const sandbox = createHome(context);
    runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: scriptCommand(sandbox, 'due 3') }));
    const decide = (body) => readCodexDecision(runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'apply_patch', { command: `*** Begin Patch\n${body}*** End Patch` })));
    const allowedPart = `*** Add File: ${sandbox.inputFile}\n+{}\n`;
    const inputFolder = join(sandbox.home, 'input');
    ['\r', '\u0085', '\u2028', '\u2029', '\u0000'].forEach((hidden) => {
        const label = hidden.codePointAt(0).toString(16);
        assert.equal(decide(`*** Add File: ${inputFolder}/a${hidden}/../../notebook/AGENTS.md\n+x\n`), 'deny', `inside a path: ${label}`);
        assert.equal(decide(`${allowedPart}${hidden}*** Add File: ${sandbox.notebook}/AGENTS.md\n+x\n`), 'deny', `before a header: ${label}`);
    });
    assert.equal(decide(allowedPart.replaceAll('\n', '\r\n')), 'none', 'Windows line endings');
    assert.equal(decide(`${allowedPart}+pasted\u2028text\n`), 'none', 'the same characters in the text are harmless');
});

test('a broken call is let through outside a learning session and blocked inside one', (context) => {
    const sandbox = createHome(context);
    const outside = runGuard(sandbox, 'codex.mjs', 'not json');
    assert.equal(outside.status, 0);
    assert.equal(outside.stdout, '');
    runGuard(sandbox, 'codex.mjs', codexCall(sandbox, 's1', 'Bash', { command: scriptCommand(sandbox, 'due 3') }));
    const brokenCwd = { session_id: 's1', cwd: 42, tool_name: 'Write', tool_input: { path: 'x' } };
    const inside = runGuard(sandbox, 'copilot.mjs', brokenCwd);
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /guard failed, so the call is blocked/);
});

const readCopilotDecision = (result) => (result.stdout ? JSON.parse(result.stdout).permissionDecision : 'none');

test('Copilot guard reads both the PreToolUse and the preToolUse shape, JSON-string arguments included', (context) => {
    const sandbox = createHome(context);
    const start = { session_id: 'c1', cwd: sandbox.notebook, tool_name: 'Bash', tool_input: { command: scriptCommand(sandbox, 'due 3') } };
    assert.equal(readCopilotDecision(runGuard(sandbox, 'copilot.mjs', start)), 'none');
    const cases = [
        [{ tool_name: 'Write', tool_input: { path: sandbox.inputFile } }, 'none'],
        [{ tool_name: 'Write', tool_input: JSON.stringify({ path: join(sandbox.notebook, 'profile.md') }) }, 'deny'],
        [{ tool_name: 'Read', tool_input: { path: join(sandbox.notebook, 'profile.md') } }, 'deny'],
        [{ tool_name: 'Read', tool_input: { path: join(sandbox.notebook, 'profile.md'), file_path: sandbox.inputFile } }, 'deny'],
        [{ tool_name: 'Read', tool_input: { path: sandbox.inputFile, paths: [join(sandbox.notebook, 'profile.md')] } }, 'deny'],
        [{ tool_name: 'Read', tool_input: { path: sandbox.inputFile, uri: { path: 'x' } } }, 'deny'],
        [{ tool_name: 'Edit', tool_input: { path: sandbox.inputFile, patch: '*** Begin Patch' } }, 'deny'],
        [{ toolName: 'glob', toolArgs: { pattern: '/**', path: sandbox.inputFile } }, 'deny'],
        [{ toolName: 'create', toolArgs: { path: sandbox.inputFile, file_text: '{}' } }, 'none'],
        [{ tool_name: 'Bash', tool_input: { command: 'git push' } }, 'deny'],
        [{ tool_name: 'skill', tool_input: { skill: 'recap' } }, 'none'],
        [{ tool_name: 'report_intent', tool_input: { intent: 'Starting recap' } }, 'none'],
        [{ tool_name: 'read_powershell', tool_input: {} }, 'deny'],
        [{ toolName: 'create', toolArgs: { path: sandbox.inputFile } }, 'none'],
        [{ toolName: 'powershell', toolArgs: JSON.stringify({ command: scriptCommand(sandbox, 'due 3') }) }, 'none'],
        [{ toolName: 'web_fetch', toolArgs: { url: 'https://example.com' } }, 'deny'],
        [{ toolName: 'task', toolArgs: {} }, 'deny'],
        [{ toolName: 'ask_user', toolArgs: {} }, 'none'],
    ];
    cases.forEach(([call, expected]) => {
        const sessionKey = call.toolName ? { sessionId: 'c1' } : { session_id: 'c1' };
        const result = runGuard(sandbox, 'copilot.mjs', { ...sessionKey, cwd: sandbox.notebook, ...call });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readCopilotDecision(result), expected, JSON.stringify(call));
    });
});

test('markers older than 7 days are removed when a new session is guarded', async (context) => {
    const sandbox = createHome(context);
    process.env.LEARNING_COACH_HOME = sandbox.home;
    context.after(() => delete process.env.LEARNING_COACH_HOME);
    const { guardSession, checkIsSessionGuarded } = await import(SESSION_MODULE);
    guardSession('old');
    const folder = join(sandbox.home, 'guard', 'sessions');
    const [oldMarker] = readdirSync(folder);
    const eightDaysAgo = Date.now() / 1000 - 8 * DAY_SECONDS;
    utimesSync(join(folder, oldMarker), eightDaysAgo, eightDaysAgo);
    guardSession('new');
    assert.equal(checkIsSessionGuarded('old'), false);
    assert.equal(checkIsSessionGuarded('new'), true);
});
