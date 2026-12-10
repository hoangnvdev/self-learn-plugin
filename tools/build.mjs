import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../learning-coach/scripts/lib/deepFreeze.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_SKILLS_DIR = join(REPO_ROOT, 'src', 'skills');
const SKILL_FILE = 'SKILL.md';
const FRONTMATTER_FENCE = '---';
const CRLF = '\r\n';
const PLACEHOLDER_PATTERN = /\{\{([A-Z_]+)(?::([a-z-]+))?\}\}/g;
const CLAUDE_SCRIPTS = '${CLAUDE_PLUGIN_ROOT}/scripts';
const PLUGIN_MANIFEST = join('learning-coach', '.claude-plugin', 'plugin.json');
const VERSION_MODULE = join('learning-coach', 'scripts', 'lib', 'version.mjs');

const buildClaudeFrontmatter = (skill) => {
    const scriptRules = skill.scripts.map((script) => `Bash(node "${CLAUDE_SCRIPTS}/${script}.mjs" *)`);
    return [
        `name: ${skill.name}`,
        `description: ${skill.description}`,
        `argument-hint: ${skill.argumentHint}`,
        'disable-model-invocation: true',
        `allowed-tools: ${[...scriptRules, 'Edit(~/.learning-coach/input/**)'].join(' ')}`,
        'hooks:',
        '  PreToolUse:',
        '    - matcher: "*"',
        '      hooks:',
        '        - type: command',
        '          command: node',
        `          args: ["${CLAUDE_SCRIPTS}/guard/claude.mjs"]`,
        '          onFailure: block',
    ];
};

export const AGENTS = deepFreeze({
    claude: {
        skillsDir: join('learning-coach', 'skills'),
        placeholders: { SCRIPTS: CLAUDE_SCRIPTS, SHELL_TOOL: 'the Bash tool' },
        formatSkillCommand: (skillName) => `/learning-coach:${skillName}`,
        buildFrontmatter: buildClaudeFrontmatter,
    },
});

const readFrontmatterField = (fields, key, skillName) => {
    const line = fields.find((entry) => entry.startsWith(`${key}: `));
    if (!line) throw new Error(`${skillName}: source frontmatter has no "${key}"`);
    return line.slice(key.length + 2);
};

export const parseSourceSkill = (dirName, text) => {
    const eol = text.includes(CRLF) ? CRLF : '\n';
    const lines = text.split(eol);
    const end = lines.indexOf(FRONTMATTER_FENCE, 1);
    if (lines[0] !== FRONTMATTER_FENCE || end === -1) throw new Error(`${dirName}: no frontmatter`);
    const fields = lines.slice(1, end);
    const name = readFrontmatterField(fields, 'name', dirName);
    if (name !== dirName) throw new Error(`${dirName}: name "${name}" does not match its folder`);
    return {
        name,
        description: readFrontmatterField(fields, 'description', name),
        argumentHint: readFrontmatterField(fields, 'argument-hint', name),
        scripts: readFrontmatterField(fields, 'scripts', name).split(' '),
        body: lines.slice(end + 1).join(eol),
        eol,
    };
};

export const readSourceSkills = (sourceDir = SOURCE_SKILLS_DIR) =>
    readdirSync(sourceDir).map((dirName) => parseSourceSkill(dirName, readFileSync(join(sourceDir, dirName, SKILL_FILE), 'utf8')));

const fillPlaceholders = (agent, skill, skillNames) =>
    skill.body.replace(PLACEHOLDER_PATTERN, (placeholder, key, argument) => {
        if (key === 'SKILL') {
            if (!skillNames.includes(argument)) throw new Error(`${skill.name}: ${placeholder} names no skill`);
            return agent.formatSkillCommand(argument);
        }
        if (!(key in agent.placeholders)) throw new Error(`${skill.name}: unknown placeholder ${placeholder}`);
        return agent.placeholders[key];
    });

export const renderSkill = (agent, skill, skillNames) =>
    [FRONTMATTER_FENCE, ...agent.buildFrontmatter(skill), FRONTMATTER_FENCE, fillPlaceholders(agent, skill, skillNames)].join(skill.eol);

export const readPluginVersion = () => JSON.parse(readFileSync(join(REPO_ROOT, PLUGIN_MANIFEST), 'utf8')).version;

const buildVersionModule = (version) => ({
    path: VERSION_MODULE,
    text: `export const VERSION = '${version}';\n`,
});

export const buildOutputs = (skills = readSourceSkills(), version = readPluginVersion()) => {
    const skillNames = skills.map((skill) => skill.name);
    const skillOutputs = Object.values(AGENTS).flatMap((agent) =>
        skills.map((skill) => ({
            path: join(agent.skillsDir, skill.name, SKILL_FILE),
            text: renderSkill(agent, skill, skillNames),
        })));
    return [...skillOutputs, buildVersionModule(version)];
};

export const findStaleOutputs = (outputs, root = REPO_ROOT) =>
    outputs.filter(({ path, text }) => {
        const target = join(root, path);
        return !existsSync(target) || readFileSync(target, 'utf8') !== text;
    });

const writeOutputs = (outputs, root = REPO_ROOT) => {
    outputs.forEach(({ path, text }) => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
    });
};

const runCli = (args) => {
    const outputs = buildOutputs();
    if (args.includes('--check')) {
        const stale = findStaleOutputs(outputs);
        stale.forEach(({ path }) => console.error(`Out of date: ${path}`));
        if (stale.length > 0) {
            console.error('Run: node tools/build.mjs');
            process.exitCode = 1;
        }
        return;
    }
    writeOutputs(outputs);
    console.log(`Wrote ${outputs.length} files.`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runCli(process.argv.slice(2));
}
