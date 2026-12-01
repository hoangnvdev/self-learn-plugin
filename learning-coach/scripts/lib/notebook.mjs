import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { validateDeck } from './schedule.mjs';

const DEFAULT_NOTEBOOK = '~/code/self-learn-english';
const NOTEBOOK_BRANCH = 'main';
const BOM = '\uFEFF';

const expandHome = (path) => path.replace(/^~(?=$|[\\/])/, () => homedir());

export const readGit = (notebook, ...args) => {
    try {
        return execFileSync('git', ['-C', notebook, ...args], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
    } catch {
        return null;
    }
};

export const checkHasOrigin = (notebook) => readGit(notebook, 'remote', 'get-url', 'origin') !== null;

// realpath on both sides: Windows short names and symlinks make equal folders look different.
const checkIsSameFolder = (first, second) =>
    relative(realpathSync.native(first), realpathSync.native(second)) === '';

export const locateNotebook = () => {
    const notebook = resolve(expandHome(process.env.LEARNING_NOTEBOOK || DEFAULT_NOTEBOOK));
    if (!existsSync(notebook)) throw new Error(`Notebook not found: ${notebook}`);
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
