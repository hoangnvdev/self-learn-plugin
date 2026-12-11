import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../lib/version.mjs';

const SCRIPTS = resolve(fileURLToPath(import.meta.url), '..', '..');
const SETUP = join(SCRIPTS, 'setup.mjs');

const createSandbox = (context) => {
    const root = mkdtempSync(join(tmpdir(), 'setup-'));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    return { home: join(root, 'coach'), notebook: join(root, 'notebook'), root };
};

const buildEnv = (sandbox) => {
    const env = {
        ...process.env,
        LEARNING_COACH_HOME: sandbox.home,
        CODEX_HOME: join(sandbox.root, 'codex'),
        COPILOT_HOME: join(sandbox.root, 'copilot'),
    };
    delete env.LEARNING_NOTEBOOK;
    delete env.LEARNING_COACH_INPUT;
    return env;
};

const runNode = (sandbox, script, ...args) =>
    spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: buildEnv(sandbox) });

const runSetup = (sandbox, ...args) => runNode(sandbox, SETUP, ...args);

test('setup creates a notebook, copies the scripts and saves the notebook path', (context) => {
    const sandbox = createSandbox(context);
    const result = runSetup(sandbox, '--notebook', sandbox.notebook);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`learning-coach ${VERSION.replaceAll('.', '\\.')} is set up`));
    assert.match(result.stdout, /\(new\)/);
    assert.match(readFileSync(join(sandbox.notebook, 'profile.md'), 'utf8'), /TODO/);
    assert.deepEqual(JSON.parse(readFileSync(join(sandbox.notebook, 'vocab', 'cards.json'), 'utf8')), { cards: [] });
    assert.equal(existsSync(join(sandbox.notebook, '.git')), false);
    assert.equal(JSON.parse(readFileSync(join(sandbox.home, 'config.json'), 'utf8')).notebook, sandbox.notebook);
    assert.equal(JSON.parse(readFileSync(join(sandbox.home, 'app', 'version.json'), 'utf8')).version, VERSION);
    assert.ok(existsSync(join(sandbox.home, 'app', 'scripts', 'cards.mjs')));
    assert.ok(existsSync(join(sandbox.home, 'input')));
    assert.equal(existsSync(join(sandbox.home, 'app', 'scripts', 'test')), false);
    assert.equal(existsSync(`${sandbox.notebook}.setup-new`), false);
});

test('the copied scripts find the notebook through the config and use the input folder', (context) => {
    const sandbox = createSandbox(context);
    runSetup(sandbox, '--notebook', sandbox.notebook);
    const where = runNode(sandbox, join(sandbox.home, 'app', 'scripts', 'progress.mjs'), 'where');
    assert.equal(where.status, 0, where.stderr);
    const output = JSON.parse(where.stdout);
    assert.equal(resolve(output.notebook), resolve(sandbox.notebook));
    assert.equal(resolve(output.inputFile), join(sandbox.home, 'input', 'input.json'));
});

test('setup leaves an existing notebook as it was and refreshes the app copy', (context) => {
    const sandbox = createSandbox(context);
    runSetup(sandbox, '--notebook', sandbox.notebook);
    const profile = join(sandbox.notebook, 'profile.md');
    writeFileSync(profile, 'Role: tester');
    const leftover = join(sandbox.home, 'app', 'scripts', 'old.mjs');
    writeFileSync(leftover, '');
    const again = runSetup(sandbox);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /already there, left as it was/);
    assert.equal(readFileSync(profile, 'utf8'), 'Role: tester');
    assert.equal(existsSync(leftover), false);
});

test('setup turns an empty folder into a notebook', (context) => {
    const sandbox = createSandbox(context);
    mkdirSync(sandbox.notebook);
    const result = runSetup(sandbox, '--notebook', sandbox.notebook);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(sandbox.notebook, 'profile.md')));
});

test('setup refuses a folder with other files and saves nothing', (context) => {
    const sandbox = createSandbox(context);
    mkdirSync(sandbox.notebook);
    writeFileSync(join(sandbox.notebook, 'notes.txt'), 'mine');
    const result = runSetup(sandbox, '--notebook', sandbox.notebook);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not empty/);
    assert.equal(readFileSync(join(sandbox.notebook, 'notes.txt'), 'utf8'), 'mine');
    assert.equal(existsSync(join(sandbox.home, 'config.json')), false);
    assert.equal(existsSync(join(sandbox.home, 'app')), false);
});

test('without a notebook, the scripts print a setup command that works from any folder', (context) => {
    const sandbox = createSandbox(context);
    const home = join(sandbox.root, 'user');
    mkdirSync(home);
    const env = { ...buildEnv(sandbox), HOME: home, USERPROFILE: home };
    const missing = spawnSync(process.execPath, [join(SCRIPTS, 'cards.mjs'), 'due'], { encoding: 'utf8', env });
    assert.equal(missing.status, 1);
    const [, setupPath] = /run this in a terminal: node "([^"]+)"/.exec(missing.stderr);
    const setup = spawnSync(process.execPath, [setupPath], { encoding: 'utf8', env, cwd: home });
    assert.equal(setup.status, 0, setup.stderr);
    assert.ok(existsSync(join(home, 'learning-notebook', 'profile.md')));
});

test('setup refuses unknown arguments', (context) => {
    const sandbox = createSandbox(context);
    [['--path', sandbox.notebook], ['--agent', 'cursor'], ['--agent'], ['--notebook']].forEach((args) => {
        const result = runSetup(sandbox, ...args);
        assert.equal(result.status, 1, args.join(' '));
        assert.match(result.stderr, /Usage: node setup\.mjs/);
    });
});

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

test('setup adds the Codex guard to hooks.json, keeps other hooks and replaces an older guard entry', (context) => {
    const sandbox = createSandbox(context);
    const hooksPath = join(sandbox.root, 'codex', 'hooks.json');
    mkdirSync(dirname(hooksPath));
    const ownHook = { matcher: 'Bash', hooks: [{ type: 'command', command: 'python mine.py' }] };
    const oldGuard = { matcher: '*', hooks: [{ type: 'command', command: 'node "/old/app/scripts/guard/codex.mjs"' }] };
    writeFileSync(hooksPath, JSON.stringify({ hooks: { PreToolUse: [ownHook, oldGuard], Stop: [] }, other: 1 }));
    const result = runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /run \/hooks once and trust it/);
    const settings = readJson(hooksPath);
    assert.equal(settings.other, 1);
    assert.deepEqual(settings.hooks.Stop, []);
    assert.equal(settings.hooks.PreToolUse.length, 2);
    assert.deepEqual(settings.hooks.PreToolUse[0], ownHook);
    const guard = settings.hooks.PreToolUse[1];
    assert.equal(guard.matcher, '*');
    const appGuard = join(sandbox.home, 'app', 'scripts', 'guard', 'codex.mjs').replaceAll('\\', '/');
    assert.equal(guard.hooks[0].command, `node "${appGuard}"`);
});

test('setup leaves a broken hooks.json alone and says so', (context) => {
    const sandbox = createSandbox(context);
    const hooksPath = join(sandbox.root, 'codex', 'hooks.json');
    mkdirSync(dirname(hooksPath));
    writeFileSync(hooksPath, '{ broken');
    const result = runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not valid JSON/);
    assert.equal(readFileSync(hooksPath, 'utf8'), '{ broken');
});

test('setup writes its own Copilot hook file, run by the installed guard', (context) => {
    const sandbox = createSandbox(context);
    const result = runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'copilot', '--agent', 'copilot');
    assert.equal(result.status, 0, result.stderr);
    const settings = readJson(join(sandbox.root, 'copilot', 'hooks', 'learning-coach.json'));
    assert.equal(settings.version, 1);
    const [hook] = settings.hooks.PreToolUse;
    assert.equal(hook.bash, hook.powershell);
    const guardPath = /^node "(.+)"$/.exec(hook.bash)[1];
    assert.ok(existsSync(guardPath));
    assert.equal(result.stdout.match(/Copilot guard/g).length, 1);
});

const CODEX_CONFIG = 'model = "some-model"\n\n[windows]\nsandbox = "unelevated"\n';

const writeCodexConfig = (sandbox, text) => {
    const path = join(sandbox.root, 'codex', 'config.toml');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return path;
};

test("setup takes back Codex's access to the notebook's .git, which older versions gave", (context) => {
    const sandbox = createSandbox(context);
    const toLine = (path) => `  "${path.replaceAll('\\', '/')}",`;
    const folders = [sandbox.notebook, join(sandbox.notebook, '.git'), join(sandbox.home, 'input')].map(toLine);
    const oldBlock = ['# learning-coach: start (written by setup.mjs)', '[sandbox_workspace_write]', 'writable_roots = [', ...folders, ']', '# learning-coach: end', ''];
    const configPath = writeCodexConfig(sandbox, CODEX_CONFIG + oldBlock.join('\n'));
    runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    const updated = readFileSync(configPath, 'utf8');
    assert.equal(updated.includes('.git"'), false);
    assert.ok(updated.includes(folders[0]) && updated.includes(folders[2]), updated);
});

test('setup lets Codex write to the notebook and the input folder, once, and keeps other settings', (context) => {
    const sandbox = createSandbox(context);
    const configPath = writeCodexConfig(sandbox, CODEX_CONFIG);
    runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    const first = readFileSync(configPath, 'utf8');
    assert.ok(first.startsWith(CODEX_CONFIG.trimEnd()));
    const folders = [sandbox.notebook, join(sandbox.home, 'input')];
    folders.forEach((folder) => assert.ok(first.includes(`  "${folder.replaceAll('\\', '/')}",`), folder));
    runSetup(sandbox, '--agent', 'codex');
    assert.equal(readFileSync(configPath, 'utf8'), first);
    const moved = join(sandbox.root, 'moved');
    runSetup(sandbox, '--notebook', moved, '--agent', 'codex');
    const last = readFileSync(configPath, 'utf8');
    assert.equal(last.match(/\[sandbox_workspace_write\]/g).length, 1);
    assert.ok(last.includes('/moved"'));
    assert.equal(last.includes('/notebook"'), false);
});

test('setup keeps the settings Codex adds between the markers', (context) => {
    const sandbox = createSandbox(context);
    const configPath = writeCodexConfig(sandbox, CODEX_CONFIG);
    runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    const added = 'network_access = true\n\n[marketplaces.self-learn]\nsource = "x"\n\n[projects."c:/code/a]b"]\ntrust_level = "trusted"';
    const first = readFileSync(configPath, 'utf8');
    writeFileSync(configPath, first.replace('# learning-coach: end', () => `${added}\n# learning-coach: end`));
    const moved = join(sandbox.root, 'moved [1]');
    runSetup(sandbox, '--notebook', moved, '--agent', 'codex');
    const second = readFileSync(configPath, 'utf8');
    assert.ok(second.includes(`# learning-coach: end\n\n${added}\n`), second);
    assert.ok(second.includes('/moved [1]"'));
    assert.equal(second.includes('/notebook"'), false);
    runSetup(sandbox, '--agent', 'codex');
    assert.equal(readFileSync(configPath, 'utf8'), second);
});

test('setup leaves a marked block it no longer recognises alone', (context) => {
    const sandbox = createSandbox(context);
    const text = '# learning-coach: start (written by setup.mjs)\n[sandbox_workspace_write]\nnetwork_access = true\n# learning-coach: end\n';
    const configPath = writeCodexConfig(sandbox, text);
    const result = runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
    assert.equal(readFileSync(configPath, 'utf8'), text);
    assert.match(result.stdout, /Add these folders to them yourself/);
});

test("setup leaves the learner's own Codex sandbox settings alone and prints the folders to add", (context) => {
    const sandbox = createSandbox(context);
    ['[sandbox_workspace_write]\nnetwork_access = true\n', 'sandbox_workspace_write.network_access = true\n'].forEach((text) => {
        const configPath = writeCodexConfig(sandbox, text);
        const result = runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'codex');
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readFileSync(configPath, 'utf8'), text);
        assert.match(result.stdout, /Add these folders to them yourself:\n\[sandbox_workspace_write\]/);
    });
});

test('setup changes no Codex settings when Codex is not asked for', (context) => {
    const sandbox = createSandbox(context);
    runSetup(sandbox, '--notebook', sandbox.notebook, '--agent', 'copilot');
    assert.equal(existsSync(join(sandbox.root, 'codex')), false);
});
