import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from './deepFreeze.mjs';
import { readConfig } from './home.mjs';
import { validateDeck } from './schedule.mjs';

const DEFAULT_NOTEBOOK = '~/learning-notebook';
const SETUP_SCRIPT = fileURLToPath(new URL('../setup.mjs', import.meta.url)).replaceAll('\\', '/');
const NOTEBOOK_FILES = deepFreeze(['profile.md', 'vocab/cards.json']);
const BOM = '\uFEFF';

export const expandHome = (path) => path.replace(/^~(?=$|[\\/])/, () => homedir());

export const getNotebookPath = () =>
    resolve(expandHome(process.env.LEARNING_NOTEBOOK || readConfig().notebook || DEFAULT_NOTEBOOK));

export const locateNotebook = () => validateNotebook(getNotebookPath());

export const validateNotebook = (notebook) => {
    if (!existsSync(notebook)) throw new Error(`Notebook not found: ${notebook}. To create one, run this in a terminal: node "${SETUP_SCRIPT}"`);
    if (!NOTEBOOK_FILES.some((file) => existsSync(join(notebook, file)))) {
        throw new Error(`Not a learning notebook, because it has no ${NOTEBOOK_FILES.join(' or ')}: ${notebook}`);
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
