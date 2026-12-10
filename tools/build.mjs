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
const FIRST_SECTION_PATTERN = /^## /m;
const CLAUDE_SCRIPTS = '${CLAUDE_PLUGIN_ROOT}/scripts';
// The guard accepts this exact prefix, which bash and PowerShell both expand.
const APP_SCRIPTS = '$HOME/.learning-coach/app/scripts';
const PLUGIN_MANIFEST = join('learning-coach', '.claude-plugin', 'plugin.json');
const MARKETPLACE_MANIFEST = join('.claude-plugin', 'marketplace.json');
const VERSION_MODULE = join('learning-coach', 'scripts', 'lib', 'version.mjs');
const CODEX_PACKAGE = 'packages/codex/learning-coach';
const COPILOT_PACKAGE = 'packages/copilot/learning-coach';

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

const buildCodexFrontmatter = (skill) => [`name: ${skill.name}`, `description: ${skill.description}`];

// No `allowed-tools`: Copilot's only matching value is `shell`, which would approve every command.
const buildCopilotFrontmatter = (skill) => [
    `name: ${skill.name}`,
    `description: ${skill.description}`,
    `argument-hint: ${skill.argumentHint}`,
    'disable-model-invocation: true',
];

// The version check comes first because the guard on these agents turns on at a session's first script call.
const buildAppCheckLines = (version) => [
    '## 0. Check the scripts',
    '',
    `Before anything else, run \`node "${APP_SCRIPTS}/progress.mjs" check-app ${version}\` with your shell tool, as its own command and exactly as written. If \`advice\` is not null, show it in one line and go on. If the command fails, say in one line that the learning-coach scripts are missing or out of date and that running its \`setup.mjs\` again fixes it, then stop. Otherwise do not mention this step.`,
    '',
    '',
];

const formatJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

const buildCodexSkillFiles = (skill) => [
    {
        path: join(CODEX_PACKAGE, 'skills', skill.name, 'agents', 'openai.yaml'),
        text: 'policy:\n  allow_implicit_invocation: false\n',
    },
];

const pickManifestFields = ({ name, version, description, author }) => ({ name, version, description, author });

const buildCodexPackageFiles = (plugin, marketplace) => [
    {
        path: join(CODEX_PACKAGE, '.codex-plugin', 'plugin.json'),
        text: formatJson({ ...pickManifestFields(plugin), skills: './skills/' }),
    },
    {
        path: join('.agents', 'plugins', 'marketplace.json'),
        text: formatJson({
            name: marketplace.name,
            plugins: [
                {
                    name: plugin.name,
                    source: { source: 'local', path: `./${CODEX_PACKAGE}` },
                    policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
                    category: 'Education',
                },
            ],
        }),
    },
];

const buildCopilotPackageFiles = (plugin, marketplace) => [
    {
        path: join(COPILOT_PACKAGE, 'plugin.json'),
        text: formatJson({ ...pickManifestFields(plugin), skills: 'skills/' }),
    },
    {
        path: join('.github', 'plugin', 'marketplace.json'),
        text: formatJson({
            name: marketplace.name,
            owner: marketplace.owner,
            metadata: { description: marketplace.description },
            plugins: [
                {
                    name: plugin.name,
                    source: `./${COPILOT_PACKAGE}`,
                    description: plugin.description,
                    version: plugin.version,
                },
            ],
        }),
    },
];

const OTHER_AGENT_PLACEHOLDERS = deepFreeze({
    SCRIPTS: APP_SCRIPTS,
    SHELL_TOOL: 'your shell tool',
    ARGUMENTS: 'the text the learner typed after the skill name',
});

export const AGENTS = deepFreeze({
    claude: {
        skillsDir: join('learning-coach', 'skills'),
        placeholders: { SCRIPTS: CLAUDE_SCRIPTS, SHELL_TOOL: 'the Bash tool', ARGUMENTS: '$ARGUMENTS' },
        formatSkillCommand: (skillName) => `/learning-coach:${skillName}`,
        buildFrontmatter: buildClaudeFrontmatter,
        buildFirstSection: () => [],
        buildSkillFiles: () => [],
        buildPackageFiles: () => [],
    },
    codex: {
        skillsDir: join(CODEX_PACKAGE, 'skills'),
        placeholders: OTHER_AGENT_PLACEHOLDERS,
        formatSkillCommand: (skillName) => `$learning-coach:${skillName}`,
        buildFrontmatter: buildCodexFrontmatter,
        buildFirstSection: buildAppCheckLines,
        buildSkillFiles: buildCodexSkillFiles,
        buildPackageFiles: buildCodexPackageFiles,
    },
    copilot: {
        skillsDir: join(COPILOT_PACKAGE, 'skills'),
        placeholders: OTHER_AGENT_PLACEHOLDERS,
        formatSkillCommand: (skillName) => `/learning-coach:${skillName}`,
        buildFrontmatter: buildCopilotFrontmatter,
        buildFirstSection: buildAppCheckLines,
        buildSkillFiles: () => [],
        buildPackageFiles: buildCopilotPackageFiles,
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

const insertFirstSection = (body, sectionLines, skill) => {
    if (sectionLines.length === 0) return body;
    const position = body.search(FIRST_SECTION_PATTERN);
    if (position === -1) throw new Error(`${skill.name}: no "## " section to put the first step before`);
    return body.slice(0, position) + sectionLines.join(skill.eol) + body.slice(position);
};

export const renderSkill = (agent, skill, skillNames, version) => {
    const body = insertFirstSection(fillPlaceholders(agent, skill, skillNames), agent.buildFirstSection(version), skill);
    return [FRONTMATTER_FENCE, ...agent.buildFrontmatter(skill), FRONTMATTER_FENCE, body].join(skill.eol);
};

const readRepoJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));

const buildVersionModule = (version) => ({
    path: VERSION_MODULE,
    text: `export const VERSION = '${version}';\n`,
});

export const buildOutputs = (
    skills = readSourceSkills(),
    plugin = readRepoJson(PLUGIN_MANIFEST),
    marketplace = readRepoJson(MARKETPLACE_MANIFEST),
) => {
    const skillNames = skills.map((skill) => skill.name);
    const agentOutputs = Object.values(AGENTS).flatMap((agent) => [
        ...skills.flatMap((skill) => [
            {
                path: join(agent.skillsDir, skill.name, SKILL_FILE),
                text: renderSkill(agent, skill, skillNames, plugin.version),
            },
            ...agent.buildSkillFiles(skill),
        ]),
        ...agent.buildPackageFiles(plugin, marketplace),
    ]);
    return [...agentOutputs, buildVersionModule(plugin.version)];
};

// Git on Windows may check files out with CRLF, so line endings alone never make a file stale.
const unifyLineEndings = (text) => text.replaceAll(CRLF, '\n');

export const findStaleOutputs = (outputs, root = REPO_ROOT) =>
    outputs.filter(({ path, text }) => {
        const target = join(root, path);
        return !existsSync(target) || unifyLineEndings(readFileSync(target, 'utf8')) !== unifyLineEndings(text);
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
