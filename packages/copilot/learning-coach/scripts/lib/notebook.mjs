import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from './deepFreeze.mjs';
import { readConfig } from './home.mjs';
import { validateDeck } from './schedule.mjs';

const DEFAULT_NOTEBOOK = '~/learning-notebook';
const SETUP_SCRIPT = fileURLToPath(new URL('../setup.mjs', import.meta.url)).replaceAll('\\', '/');
const NOTEBOOK_BRANCH = 'main';
const BOM = '\uFEFF';
// Only the files the skills write: `profile.md` and anything else the learner changes stay out of these commits.
const MANAGED_PATHS = deepFreeze(['corrections', 'sessions', 'progress', 'vocab/cards.json']);

// The notebook's own hooks and fsmonitor would run with the learner's rights on every save; the user chose to
// turn them off (2026-12-02), which also skips hooks the learner set up on purpose.
const SAFE_GIT_OPTIONS = deepFreeze(['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false']);

// Windows looks for `git` in the current folder before PATH, and that folder is the learner's project, which could hold
// a `git.exe` of its own. The scripts folder is one that neither a project nor the agent can write to.
export const GIT_START_FOLDER = fileURLToPath(new URL('..', import.meta.url));

const buildGitArgs = (notebook, args) => [...SAFE_GIT_OPTIONS, '-C', notebook, ...args];

export const expandHome = (path) => path.replace(/^~(?=$|[\\/])/, () => homedir());

// Output goes through temporary files instead of pipes: in Codex's Windows sandbox, Node may not open a pipe to a
// child process (spawn fails with EPERM, seen with Codex 0.175.0 on 2026-12-10).
const captureGit = (notebook, args) => {
    const folder = mkdtempSync(join(tmpdir(), 'learning-coach-git-'));
    const outputPath = join(folder, 'output');
    const errorPath = join(folder, 'error');
    const handles = [openSync(outputPath, 'w'), openSync(errorPath, 'w')];
    try {
        const { status, error } = spawnSync('git', buildGitArgs(notebook, args), { cwd: GIT_START_FOLDER, stdio: ['ignore', ...handles] });
        if (error) throw new Error(`Git could not start: ${error.message}`);
        return {
            isSuccess: status === 0,
            output: readFileSync(outputPath, 'utf8').trim(),
            errorText: readFileSync(errorPath, 'utf8').trim(),
        };
    } finally {
        handles.forEach((handle) => closeSync(handle));
        rmSync(folder, { recursive: true, force: true });
    }
};

export const readGit = (notebook, ...args) => {
    const { isSuccess, output } = captureGit(notebook, args);
    return isSuccess ? output : null;
};

export const runGit = (notebook, ...args) => {
    const { isSuccess, output, errorText } = captureGit(notebook, args);
    if (!isSuccess) throw new Error(`git ${args[0]} failed: ${errorText}`);
    return output;
};

// Commits locally and never pushes: whether the notebook is ever published is the learner's choice.
export const commitNotebookChanges = (notebook, message) => {
    const paths = MANAGED_PATHS.filter((path) => existsSync(join(notebook, path)));
    if (paths.length === 0 || runGit(notebook, 'status', '--porcelain', '--', ...paths) === '') return null;
    runGit(notebook, 'add', '--', ...paths);
    runGit(notebook, 'commit', '-q', '-m', message, '--', ...paths);
    return runGit(notebook, 'rev-parse', '--short', 'HEAD');
};

// realpath on both sides: Windows short names and symlinks make equal folders look different.
const checkIsSameFolder = (first, second) =>
    relative(realpathSync.native(first), realpathSync.native(second)) === '';

export const getNotebookPath = () =>
    resolve(expandHome(process.env.LEARNING_NOTEBOOK || readConfig().notebook || DEFAULT_NOTEBOOK));

export const locateNotebook = () => validateNotebook(getNotebookPath());

export const validateNotebook = (notebook) => {
    if (!existsSync(notebook)) throw new Error(`Notebook not found: ${notebook}. To create one, run this in a terminal: node "${SETUP_SCRIPT}"`);
    const root = readGit(notebook, 'rev-parse', '--show-toplevel');
    if (!root || !checkIsSameFolder(root, notebook)) {
        throw new Error(`Notebook is not the root of a git repo: ${notebook}`);
    }
    const branch = readGit(notebook, 'branch', '--show-current');
    if (branch !== NOTEBOOK_BRANCH) {
        throw new Error(`Notebook is on "${branch}", not "${NOTEBOOK_BRANCH}": ${notebook}`);
    }
    return notebook;
};

export const readText = (path) => {
    const text = readFileSync(path, 'utf8');
    return text.startsWith(BOM) ? text.slice(BOM.length) : text;
};

export const getDeckPath = (notebook) => join(notebook, 'vocab', 'cards.json');

export const readDeck = (deckPath) => {
    if (!existsSync(deckPath)) return { cards: [] };
    const deck = JSON.parse(readText(deckPath));
    validateDeck(deck);
    return deck;
};

// Write to a temporary file and rename, so an interrupted run cannot leave a half-written file.
export const writeFileSafely = (path, text) => {
    const temporaryPath = `${path}.tmp`;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(temporaryPath, text);
    renameSync(temporaryPath, path);
};

export const writeDeck = (deckPath, deck) => writeFileSafely(deckPath, `${JSON.stringify(deck, null, 2)}\n`);
