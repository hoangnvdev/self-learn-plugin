import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../../learning-coach/scripts/lib/deepFreeze.mjs';
import { AGENTS, findAgents, installPlugin, MARKETPLACE, PLUGIN, REPOSITORY } from '../agents.mjs';
import { parseChoice, parseOptions } from '../options.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERSION = '9.8.7';
const readRepoJson = (...path) => JSON.parse(readFileSync(join(REPO_ROOT, ...path), 'utf8'));

const PLUGIN_LISTS = deepFreeze({
    claude: [{ id: 'learning-coach@self-learn', version: VERSION }],
    codex: { installed: [{ pluginId: 'learning-coach@self-learn', version: VERSION }] },
    copilot: [{ name: 'learning-coach', marketplace: 'self-learn', version: VERSION }],
});

const createRunner = (name, marketplaces, answers = {}) => {
    const calls = [];
    const listed = name === 'codex' ? { marketplaces } : marketplaces;
    const outputs = {
        'plugin marketplace list --json': JSON.stringify(listed),
        'plugin list --json': JSON.stringify(PLUGIN_LISTS[name]),
        ...answers,
    };
    const run = (command, args) => {
        const line = args.join(' ');
        calls.push(line);
        const output = Object.hasOwn(outputs, line) ? outputs[line] : '';
        return { isSuccess: output !== null, output: output ?? '', errorText: output === null ? 'it broke' : '' };
    };
    return { run, calls };
};

const MARKETPLACE_BUILDERS = deepFreeze({
    claude: (repository) => ({ name: 'self-learn', source: 'github', repo: repository, installLocation: 'C:/x' }),
    codex: (repository) => ({ name: 'self-learn', root: 'C:/x', marketplaceSource: { sourceType: 'git', source: `https://github.com/${repository}.git` } }),
    copilot: (repository) => ({ name: 'self-learn', source: `GitHub: ${repository}`, isDefault: false }),
});

test('a first install adds the marketplace, and a later one refreshes it, in every agent', () => {
    Object.entries(AGENTS).forEach(([name, agent]) => {
        const first = createRunner(name, []);
        const { version, setupScript } = installPlugin(agent, first.run);
        assert.equal(version, VERSION);
        assert.match(setupScript.replaceAll('\\', '/'), /self-learn\/learning-coach\/(9\.8\.7\/)?scripts\/setup\.mjs$/);
        assert.ok(first.calls.includes(`plugin marketplace add ${REPOSITORY}`), name);
        const again = createRunner(name, [MARKETPLACE_BUILDERS[name](REPOSITORY)]);
        installPlugin(agent, again.run);
        assert.equal(again.calls.includes(`plugin marketplace add ${REPOSITORY}`), false, name);
        assert.ok(again.calls.includes(agent.refreshArgs.join(' ')), name);
    });
});

test('a marketplace of the same name from another source is left alone', () => {
    Object.entries(AGENTS).forEach(([name, agent]) => {
        const others = [
            MARKETPLACE_BUILDERS[name](`${REPOSITORY}-evil`),
            MARKETPLACE_BUILDERS[name](`evil/${REPOSITORY}`),
            { name: 'self-learn', source: 'C:/code/my-fork' },
            { name: 'self-learn', source: `Local: C:/${REPOSITORY}` },
            { name: 'self-learn', source: 'directory', path: `C:/${REPOSITORY}`, installLocation: REPOSITORY },
            { name: 'self-learn', source: `https://evil.example/${REPOSITORY}.git` },
            { name: 'self-learn', source: `https://github.com.evil.example/${REPOSITORY}` },
        ];
        others.forEach((other) => {
            const { run, calls } = createRunner(name, [other]);
            assert.throws(() => installPlugin(agent, run), /another source, so nothing was changed/, JSON.stringify(other));
            assert.deepEqual(calls, ['plugin marketplace list --json'], name);
        });
    });
});

test('a failed step stops the install and shows why', () => {
    const { run } = createRunner('codex', [], { 'plugin add learning-coach@self-learn': null });
    assert.throws(() => installPlugin(AGENTS.codex, run), /codex plugin add learning-coach@self-learn" failed:\nit broke/);
});

test('an agent whose output is not JSON, or that does not list the plugin, is reported', () => {
    const old = createRunner('claude', [], { 'plugin marketplace list --json': 'Configured marketplaces:' });
    assert.throws(() => installPlugin(AGENTS.claude, old.run), /Update Claude Code/);
    const empty = createRunner('claude', [], { 'plugin list --json': '[]' });
    assert.throws(() => installPlugin(AGENTS.claude, empty.run), /does not list/);
});

test('only agents that start are found', () => {
    assert.deepEqual(findAgents((command) => ({ isSuccess: command !== 'copilot' })), ['claude', 'codex']);
});

test('options are read, and unknown ones refused', () => {
    assert.deepEqual(parseOptions(['--agent', 'codex', '--agent', 'codex', '--notebook', 'C:/my notes', '--yes']), {
        agents: ['codex'], notebook: 'C:/my notes', isYes: true, isHelp: false,
    });
    [['--agent', 'cursor'], ['--agent'], ['--notebook', '--yes'], ['extra']].forEach((args) =>
        assert.throws(() => parseOptions(args), /Usage: npx learning-coach/, args.join(' ')));
});

test('the answer to "which agents" is all, some, or asked again', () => {
    const found = ['claude', 'codex', 'copilot'];
    assert.deepEqual(parseChoice('', found), found);
    assert.deepEqual(parseChoice('3, 1 1', found), ['copilot', 'claude']);
    ['0', '4', 'codex', '-1', '1.5'].forEach((answer) => assert.equal(parseChoice(answer, found), null, answer));
});

test('every word sent through the Windows shell is plain', () => {
    Object.values(AGENTS).forEach((agent) =>
        [[agent.command], agent.refreshArgs, ...agent.installSteps, [REPOSITORY]].flat().forEach((word) => assert.match(word, /^[a-z@/-]+$/)));
});

test('the names match the marketplace and plugin files', () => {
    assert.equal(readRepoJson('.claude-plugin', 'marketplace.json').name, MARKETPLACE);
    assert.equal(readRepoJson('learning-coach', '.claude-plugin', 'plugin.json').name, PLUGIN);
});

test('the command in package.json starts and shows its usage', () => {
    const result = spawnSync(process.execPath, [join(REPO_ROOT, readRepoJson('package.json').bin['learning-coach']), '--help'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Usage: npx learning-coach/);
});
