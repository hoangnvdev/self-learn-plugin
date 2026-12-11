import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addWritableRoots, formatWritableRoots } from './lib/codexConfig.mjs';
import { deepFreeze } from './lib/deepFreeze.mjs';
import { getAppFolder, getConfigPath, getInputFolder, readConfig } from './lib/home.mjs';
import { GIT_START_FOLDER, expandHome, getDeckPath, getNotebookPath, runGit, validateNotebook, writeDeck, writeFileSafely } from './lib/notebook.mjs';
import { VERSION } from './lib/version.mjs';

const SCRIPTS_FOLDER = dirname(fileURLToPath(import.meta.url));
const MIN_NODE_MAJOR = 18;
const NOTEBOOK_BRANCH_REF = 'refs/heads/main';
const PROFILE_FILE = 'profile.md';
const PROFILE_TEMPLATE = join(SCRIPTS_FOLDER, 'templates', PROFILE_FILE);
const STARTER_FILES = deepFreeze([PROFILE_FILE, 'vocab/cards.json']);
const SKIPPED_FOLDERS = deepFreeze(['test']);
const STAGING_SUFFIX = '.setup-new';
const USAGE = 'Usage: node setup.mjs [--notebook <path>] [--agent codex] [--agent copilot]';
const GUARD_TIMEOUT_SECONDS = 30;
const GUARD_STATUS = 'Learning session guard';
const CODEX_GUARD = 'codex.mjs';

const readOptionValue = (args, index) => {
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(USAGE);
    return value;
};

const parseArgs = (args) => {
    const options = { agents: [] };
    for (let index = 0; index < args.length; index += 2) {
        const value = readOptionValue(args, index);
        if (args[index] === '--notebook') options.notebook = resolve(expandHome(value));
        else if (args[index] === '--agent' && Object.hasOwn(AGENT_INSTALLERS, value)) options.agents.push(value);
        else throw new Error(USAGE);
    }
    return options;
};

const formatGuardCommand = (appScripts, adapter) => `node "${join(appScripts, 'guard', adapter).replaceAll('\\', '/')}"`;

const readJsonFile = (path, fallback) => {
    if (!existsSync(path)) return fallback;
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        throw new Error(`${path} is not valid JSON (${error.message}); fix it, then run setup again. Nothing was changed there.`);
    }
};

const checkIsCodexGuardEntry = (entry) =>
    Array.isArray(entry?.hooks) && entry.hooks.some((hook) => String(hook?.command ?? '').includes(`/guard/${CODEX_GUARD}`));

const getCodexHome = () => resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));

// hooks.json is the learner's own Codex file: other hooks in it are kept, and an older guard entry is replaced.
const installCodexHook = (appScripts) => {
    const path = join(getCodexHome(), 'hooks.json');
    const settings = readJsonFile(path, {});
    const hooks = settings.hooks ?? {};
    const entry = {
        matcher: '*',
        hooks: [{ type: 'command', command: formatGuardCommand(appScripts, CODEX_GUARD), timeout: GUARD_TIMEOUT_SECONDS, statusMessage: GUARD_STATUS }],
    };
    const others = (hooks.PreToolUse ?? []).filter((existing) => !checkIsCodexGuardEntry(existing));
    writeFileSafely(path, `${JSON.stringify({ ...settings, hooks: { ...hooks, PreToolUse: [...others, entry] } }, null, 2)}\n`);
    return `- Codex guard: ${path}. In Codex, run /hooks once and trust it: Codex skips a hook until you do.`;
};

// Codex keeps `.git` inside a writable folder read-only unless it is listed itself, and then no session can commit.
const allowCodexSaving = (notebook) => {
    const path = join(getCodexHome(), 'config.toml');
    const folders = [notebook, join(notebook, '.git'), getInputFolder()];
    const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const updated = addWritableRoots(current, folders);
    if (updated === null) {
        return `- Codex saving: ${path} already has sandbox settings, so setup left them alone. Add these folders to them yourself:\n${formatWritableRoots(folders)}`;
    }
    if (updated !== current) writeFileSafely(path, updated);
    return `- Codex saving: ${path} now lets Codex write to the notebook and the input folder, in every session started in a folder you trust. Elsewhere Codex is read-only and asks before it saves.`;
};

const installCodex = (appScripts, notebook) => [installCodexHook(appScripts), allowCodexSaving(notebook)].join('\n');

const installCopilotHook = (appScripts) => {
    const path = join(resolve(process.env.COPILOT_HOME || join(homedir(), '.copilot')), 'hooks', 'learning-coach.json');
    const command = formatGuardCommand(appScripts, 'copilot.mjs');
    const settings = { version: 1, hooks: { PreToolUse: [{ type: 'command', bash: command, powershell: command, timeoutSec: GUARD_TIMEOUT_SECONDS }] } };
    writeFileSafely(path, `${JSON.stringify(settings, null, 2)}\n`);
    return `- Copilot guard: ${path} (Copilot CLI and VS Code read it).`;
};

const AGENT_INSTALLERS = deepFreeze({ codex: installCodex, copilot: installCopilotHook });

const checkCanRun = (command, args) => {
    try {
        execFileSync(command, args, { cwd: GIT_START_FOLDER, stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
};

const checkTools = () => {
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    if (nodeMajor < MIN_NODE_MAJOR) {
        throw new Error(`Node.js ${MIN_NODE_MAJOR} or newer is needed; this is ${process.versions.node}.`);
    }
    if (!checkCanRun('git', ['--version'])) throw new Error('Git is needed. Install Git, then run setup again.');
    if (!checkCanRun('git', ['var', 'GIT_AUTHOR_IDENT'])) {
        throw new Error('Git has no name and email yet. Run: git config --global user.name "Your Name" and git config --global user.email "you@example.com", then run setup again.');
    }
};

const checkIsEmptyFolder = (path) => readdirSync(path).length === 0;

const buildNotebook = (folder) => {
    mkdirSync(folder, { recursive: true });
    copyFileSync(PROFILE_TEMPLATE, join(folder, PROFILE_FILE));
    writeDeck(getDeckPath(folder), { cards: [] });
    runGit(folder, 'init', '-q');
    runGit(folder, 'symbolic-ref', 'HEAD', NOTEBOOK_BRANCH_REF);
    runGit(folder, 'add', '--', ...STARTER_FILES);
    runGit(folder, 'commit', '-q', '-m', 'Start the learning notebook', '--', ...STARTER_FILES);
};

// Built next to its final place and renamed in, so a failed run never leaves a half-made notebook behind.
const createNotebook = (notebook) => {
    const staging = `${notebook}${STAGING_SUFFIX}`;
    rmSync(staging, { recursive: true, force: true });
    try {
        buildNotebook(staging);
    } catch (error) {
        rmSync(staging, { recursive: true, force: true });
        throw error;
    }
    if (existsSync(notebook)) rmdirSync(notebook);
    renameSync(staging, notebook);
};

const prepareNotebook = (notebook) => {
    if (!existsSync(notebook) || checkIsEmptyFolder(notebook)) {
        createNotebook(notebook);
        return true;
    }
    try {
        validateNotebook(notebook);
    } catch (error) {
        throw new Error(`${error.message}\nThe folder is not empty, so setup will not make a notebook there. Choose another path with --notebook.`);
    }
    return false;
};

const checkIsCopied = (source) => !SKIPPED_FOLDERS.includes(relative(SCRIPTS_FOLDER, source).split(sep)[0]);

const installApp = () => {
    const app = getAppFolder();
    const appScripts = join(app, 'scripts');
    if (relative(SCRIPTS_FOLDER, appScripts) === '') return appScripts;
    const staging = `${app}${STAGING_SUFFIX}`;
    rmSync(staging, { recursive: true, force: true });
    cpSync(SCRIPTS_FOLDER, join(staging, 'scripts'), { recursive: true, filter: checkIsCopied });
    writeFileSync(join(staging, 'version.json'), `${JSON.stringify({ version: VERSION }, null, 2)}\n`);
    rmSync(app, { recursive: true, force: true });
    renameSync(staging, app);
    return appScripts;
};

const saveNotebookPath = (notebook) => {
    mkdirSync(getInputFolder(), { recursive: true });
    writeFileSafely(getConfigPath(), `${JSON.stringify({ ...readConfig(), notebook }, null, 2)}\n`);
};

const runSetup = (args) => {
    const options = parseArgs(args);
    checkTools();
    const notebook = options.notebook ?? getNotebookPath();
    const isCreated = prepareNotebook(notebook);
    const appScripts = installApp();
    saveNotebookPath(notebook);
    const agentLines = [...new Set(options.agents)].map((agent) => AGENT_INSTALLERS[agent](appScripts, notebook));
    const lines = [
        `learning-coach ${VERSION} is set up.`,
        `- Scripts: ${appScripts}`,
        `- Notebook: ${notebook} (${isCreated ? 'new' : 'already there, left as it was'})`,
        `- Config: ${getConfigPath()}`,
        ...agentLines,
    ];
    if (isCreated) lines.push(`Next: answer the TODO lines in ${join(notebook, PROFILE_FILE)}.`);
    console.log(lines.join('\n'));
};

try {
    runSetup(process.argv.slice(2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
