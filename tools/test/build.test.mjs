import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENTS, buildOutputs, findStaleOutputs, parseSourceSkill, readSourceSkills, renderSkill } from '../build.mjs';

const BUILD_SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build.mjs');

const makeSource = (body, scripts = 'progress') =>
    ['---', 'name: demo', 'description: A demo.', 'argument-hint: "[x]"', `scripts: ${scripts}`, '---', body].join('\r\n');

test('committed skills match the sources', () => {
    assert.deepEqual(findStaleOutputs(buildOutputs()).map(({ path }) => path), []);
});

test('--check exits 0 when nothing is stale', () => {
    const result = spawnSync(process.execPath, [BUILD_SCRIPT, '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
});

test('every source skill is built for every agent, plus the version module', () => {
    const skills = readSourceSkills();
    assert.equal(buildOutputs(skills).length, skills.length * Object.keys(AGENTS).length + 1);
});

test('the version module carries the plugin version', () => {
    const versionModule = buildOutputs(readSourceSkills(), '9.8.7').at(-1);
    assert.equal(versionModule.text, "export const VERSION = '9.8.7';\n");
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

test('a stale or missing output is reported', () => {
    const outputs = [{ path: join('learning-coach', 'skills', 'ghost', 'SKILL.md'), text: 'x' }];
    assert.equal(findStaleOutputs(outputs).length, 1);
});
