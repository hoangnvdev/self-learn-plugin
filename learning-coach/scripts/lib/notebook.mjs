import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { deepFreeze } from './deepFreeze.mjs';
import { readConfig } from './home.mjs';
import { validateDeck } from './schedule.mjs';

const DEFAULT_NOTEBOOK = '~/code/self-learn-english';
const NOTEBOOK_BRANCH = 'main';
const BOM = '\uFEFF';
// Only the files the skills write: `profile.md` and anything else the learner changes stay out of these commits.
const MANAGED_PATHS = deepFreeze(['corrections', 'sessions', 'progress', 'vocab/cards.json']);

// The notebook's own hooks and fsmonitor would run with the learner's rights on every save; the user chose to
// turn them off (2026-12-02), which also skips hooks the learner set up on purpose.
const SAFE_GIT_OPTIONS = deepFreeze(['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false']);

const buildGitArgs = (notebook, args) => [...SAFE_GIT_OPTIONS, '-C', notebook, ...args];

export const expandHome = (path) => path.replace(/^~(?=$|[\\/])/, () => homedir());

export const readGit = (notebook, ...args) => {
    try {
        return execFileSync('git', buildGitArgs(notebook, args), {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
    } catch {
        return null;
    }
};

export const runGit = (notebook, ...args) => {
    try {
        return execFileSync('git', buildGitArgs(notebook, args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
        throw new Error(`git ${args[0]} failed: ${String(error.stderr ?? error.message).trim()}`);
    }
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
    if (!existsSync(notebook)) throw new Error(`Notebook not found: ${notebook}. Run setup.mjs to create one.`);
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
