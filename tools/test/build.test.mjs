import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../../learning-coach/scripts/lib/deepFreeze.mjs';
import { AGENTS, buildOutputs, findLeftovers, findStaleOutputs, parseSourceSkill, readSourceSkills, renderSkill } from '../build.mjs';

const BUILD_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build.mjs');
const REPO_ROOT = resolve(dirname(BUILD_SCRIPT), '..');
const OTHER_AGENTS = deepFreeze(['codex', 'copilot']);

const makeSource = (body, scripts = 'progress') =>
    ['---', 'name: demo', 'description: A demo.', 'argument-hint: "[x]"', `scripts: ${scripts}`, '---', body].join('\r\n');

test('committed skills match the sources', () => {
    assert.deepEqual(findStaleOutputs(buildOutputs()).map(({ path }) => path), []);
});

test('--check exits 0 when nothing is stale', () => {
    const result = spawnSync(process.execPath, [BUILD_SCRIPT, '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
});

const PLUGIN = deepFreeze({ name: 'learning-coach', version: '9.8.7', description: 'A coach.', author: { name: 'someone' } });

const buildOutputMap = () =>
    new Map(buildOutputs(readSourceSkills(), PLUGIN).map(({ path, text }) => [path.replaceAll('\\', '/'), text]));

test('every source skill is built for every agent', () => {
    const outputs = buildOutputMap();
    const skillsDirs = Object.values(AGENTS).map((agent) => agent.skillsDir.replaceAll('\\', '/'));
    readSourceSkills().forEach((skill) =>
        skillsDirs.forEach((skillsDir) => assert.ok(outputs.has(`${skillsDir}/${skill.name}/SKILL.md`), `${skillsDir} ${skill.name}`)));
});

test('the version module and every package manifest carry the plugin version', () => {
    const outputs = buildOutputMap();
    assert.equal(outputs.get('learning-coach/scripts/lib/version.mjs'), "export const VERSION = '9.8.7';\n");
    ['packages/codex/learning-coach/.codex-plugin/plugin.json', 'packages/copilot/learning-coach/plugin.json'].forEach((path) =>
        assert.equal(JSON.parse(outputs.get(path)).version, '9.8.7', path));
});

test('each marketplace file points at its own agent package, never at the Claude plugin', () => {
    const outputs = buildOutputMap();
    const codex = JSON.parse(outputs.get('.agents/plugins/marketplace.json')).plugins[0].source.path;
    const copilot = JSON.parse(outputs.get('.github/plugin/marketplace.json')).plugins[0].source;
    assert.ok(outputs.has(`${codex.slice('./'.length)}/.codex-plugin/plugin.json`));
    assert.ok(outputs.has(`${copilot.slice('./'.length)}/plugin.json`));
});

test('Codex and Copilot skills hold nothing only Claude Code understands, and start with the version check', () => {
    const skills = [...buildOutputMap()].filter(([path]) => path.startsWith('packages/') && path.endsWith('SKILL.md'));
    assert.ok(skills.length > 0);
    skills.forEach(([path, text]) => {
        assert.doesNotMatch(text, /CLAUDE_|\$ARGUMENTS|allowed-tools|hooks:|\{\{/, path);
        const [firstCommand] = text.match(/node "[^"]+"[^`]*/);
        assert.equal(firstCommand, 'node "$HOME/.learning-coach/app/scripts/progress.mjs" check-app 9.8.7', path);
    });
});

test('skills start only when the learner asks, on every agent', () => {
    const outputs = buildOutputMap();
    readSourceSkills().forEach(({ name }) => {
        assert.match(outputs.get(`learning-coach/skills/${name}/SKILL.md`), /^disable-model-invocation: true\r?$/m);
        assert.match(outputs.get(`packages/copilot/learning-coach/skills/${name}/SKILL.md`), /^disable-model-invocation: true\r?$/m);
        assert.match(outputs.get(`packages/codex/learning-coach/skills/${name}/agents/openai.yaml`), /allow_implicit_invocation: false/);
    });
});

test('every skill advises a separate session, before it starts and in its first message', () => {
    const outputs = buildOutputMap();
    readSourceSkills().forEach((skill) =>
        Object.entries(AGENTS).forEach(([name, agent]) => {
            const text = outputs.get(`${agent.skillsDir.replaceAll('\\', '/')}/${skill.name}/SKILL.md`);
            assert.match(text, /^description: .*Best started in a separate session\.$/m, `${name} ${skill.name}`);
            assert.match(text, name === 'claude' ? /💡 Lessons work best in a separate session\..*until you type `\/clear`/ : /💡 Lessons work best in a separate session\..*in a new session\./);
        }));
});

test('the Codex and Copilot packages carry every script setup needs, and no tests', () => {
    const outputs = buildOutputMap();
    OTHER_AGENTS.forEach((agent) => {
        const scripts = `packages/${agent}/learning-coach/scripts`;
        ['setup.mjs', 'cards.mjs', 'progress.mjs', 'guard/codex.mjs', 'guard/copilot.mjs', 'templates/profile.md'].forEach((path) =>
            assert.ok(outputs.has(`${scripts}/${path}`), `${agent} ${path}`));
        assert.equal(outputs.get(`${scripts}/lib/version.mjs`), "export const VERSION = '9.8.7';\n");
        assert.equal([...outputs.keys()].some((path) => path.startsWith(`${scripts}/test/`)), false);
    });
});

test('each Codex and Copilot skill names the setup command for its own agent', () => {
    const outputs = buildOutputMap();
    OTHER_AGENTS.forEach((agent) =>
        readSourceSkills().forEach(({ name }) =>
            assert.ok(outputs.get(`packages/${agent}/learning-coach/skills/${name}/SKILL.md`).includes(`/scripts/setup.mjs" --agent ${agent}\``), `${agent} ${name}`)));
});

test('the setup paths in the README name the current version', () => {
    const { version } = JSON.parse(readFileSync(join(REPO_ROOT, 'learning-coach', '.claude-plugin', 'plugin.json'), 'utf8'));
    const named = [...readFileSync(join(REPO_ROOT, 'README.md'), 'utf8').matchAll(/self-learn\/learning-coach\/(\d+\.\d+\.\d+)\//g)];
    assert.ok(named.length > 0);
    named.forEach(([path, found]) => assert.equal(found, version, path));
});

test('a generated file whose source is gone is reported as left over', (context) => {
    const root = mkdtempSync(join(tmpdir(), 'build-'));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    const folder = join('packages', 'codex');
    mkdirSync(join(root, folder), { recursive: true });
    ['kept.mjs', 'old.mjs'].forEach((name) => writeFileSync(join(root, folder, name), ''));
    assert.deepEqual(findLeftovers([{ path: join(folder, 'kept.mjs'), text: '' }], root), [join(folder, 'old.mjs')]);
});

test('a skill with no section to put the version check before is refused', () => {
    const skill = parseSourceSkill('demo', makeSource('Run it.'));
    assert.throws(() => renderSkill(AGENTS.codex, skill, ['demo'], '9.8.7'), /no "## " section/);
});

test('Claude frontmatter allows only the scripts the skill lists', () => {
    const skill = parseSourceSkill('demo', makeSource('Run it.'));
    const text = renderSkill(AGENTS.claude, skill, ['demo']);
    assert.match(text, /allowed-tools: Bash\(node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/progress\.mjs" \*\) Edit\(~\/\.learning-coach\/input\/\*\*\)\r\n/);
    assert.doesNotMatch(text, /cards\.mjs/);
});

test('placeholders are filled and line endings kept', () => {
    const skill = parseSourceSkill('demo', makeSource('Run `node "{{SCRIPTS}}/progress.mjs"` with {{SHELL_TOOL}}, then {{SKILL:demo}}.'));
    const text = renderSkill(AGENTS.claude, skill, ['demo']);
    assert.ok(text.endsWith('Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/progress.mjs"` with the Bash tool, then /learning-coach:demo.'));
    assert.equal(text.split('\r\n').length, text.split('\n').length);
});

test('an unknown placeholder or skill name is refused', () => {
    const unknown = parseSourceSkill('demo', makeSource('{{NOPE}}'));
    assert.throws(() => renderSkill(AGENTS.claude, unknown, ['demo']), /unknown placeholder/);
    const missingSkill = parseSourceSkill('demo', makeSource('{{SKILL:ghost}}'));
    assert.throws(() => renderSkill(AGENTS.claude, missingSkill, ['demo']), /names no skill/);
});

test('a source whose name does not match its folder is refused', () => {
    assert.throws(() => parseSourceSkill('other', makeSource('x')), /does not match its folder/);
});

test('a stale or missing output is reported, and line endings alone do not count', (context) => {
    const root = mkdtempSync(join(tmpdir(), 'build-'));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, 'same.md'), 'one\r\ntwo\r\n');
    writeFileSync(join(root, 'changed.md'), 'one\r\n2\r\n');
    const outputs = ['same.md', 'changed.md', 'missing.md'].map((path) => ({ path, text: 'one\ntwo\n' }));
    assert.deepEqual(findStaleOutputs(outputs, root).map(({ path }) => path), ['changed.md', 'missing.md']);
});
