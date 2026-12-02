import { cleanText, cleanValue } from './lib/clean.mjs';
import { deepFreeze } from './lib/deepFreeze.mjs';
import { checkIsPlainObject, getInputPath, takeInput } from './lib/input.mjs';
import { getDeckPath, locateNotebook, readDeck, writeDeck } from './lib/notebook.mjs';
import { addCards, applyGrades, getCardId, getDueCards, getLocalToday, getNextDueDate } from './lib/schedule.mjs';

const DEFAULT_LIMIT = 10;
const CARD_FIELDS = deepFreeze(['front', 'back', 'example']);
const ADD_KEYS = deepFreeze(['cards']);
const USAGE = [
    'Usage: cards.mjs due [limit] | cards.mjs grade <id>=<again|hard|good> ... | cards.mjs add.',
    'add reads its cards from the input file, never from arguments:',
    '{"for": "add", "cards": [{"front": "…", "back": "…", "example": "…"}]}.',
].join(' ');

const parseLimit = (text) => {
    const limit = text === undefined ? DEFAULT_LIMIT : Number(text);
    if (!Number.isInteger(limit) || limit < 1) {
        throw new Error(`Limit must be a whole number of 1 or more.\n${USAGE}`);
    }
    return limit;
};

const parseGrades = (args) => {
    if (args.length === 0) throw new Error(USAGE);
    const grades = new Map();
    for (const arg of args) {
        const [id, grade, ...rest] = arg.split('=');
        if (!grade || rest.length > 0) throw new Error(USAGE);
        if (grades.has(id)) throw new Error(`Card "${id}" is graded twice.`);
        grades.set(id, grade);
    }
    return grades;
};

const toListedCard = (card) => {
    const { front, back, example, due, interval } = card;
    return { id: getCardId(card), front, back, example, due, interval };
};

const listDue = (notebook, deck, today, [limitText]) => {
    const dueCards = getDueCards(deck.cards, today);
    return {
        notebook,
        today,
        inputFile: getInputPath(),
        totalCards: deck.cards.length,
        dueCount: dueCards.length,
        nextDue: getNextDueDate(deck.cards, today),
        cards: dueCards.slice(0, parseLimit(limitText)).map(toListedCard),
    };
};

const gradeCards = (notebook, deck, today, args) => {
    const grades = parseGrades(args);
    const cards = applyGrades(deck.cards, grades, today);
    writeDeck(getDeckPath(notebook), { ...deck, cards });
    return {
        notebook,
        graded: cards
            .filter((card) => grades.has(getCardId(card)))
            .map(({ back, interval, due }) => ({ back, interval, due })),
        stillDue: getDueCards(cards, today).length,
        nextDue: getNextDueDate(cards, today),
    };
};

const parseNewCards = (input) => {
    if (!Array.isArray(input.cards) || input.cards.length === 0) throw new Error(`"cards" must be a non-empty list.\n${USAGE}`);
    return input.cards.map((card, index) => {
        if (!checkIsPlainObject(card)) throw new Error(`New card ${index + 1} must be an object.\n${USAGE}`);
        const unknownKeys = Object.keys(card).filter((key) => !CARD_FIELDS.includes(key));
        if (unknownKeys.length > 0) throw new Error(`New card ${index + 1} has unknown keys: ${unknownKeys.join(', ')}.`);
        const { front, back, example } = card;
        return { front, back, example };
    });
};

const addNewCards = (notebook, deck, today, args, input) => {
    if (args.length > 0) throw new Error(USAGE);
    const { cards, added, skipped } = addCards(deck.cards, parseNewCards(input), today);
    if (added.length > 0) writeDeck(getDeckPath(notebook), { ...deck, cards });
    return {
        notebook,
        added: added.map(({ back, due }) => ({ back, due })),
        skipped,
        totalCards: cards.length,
    };
};

const COMMANDS = deepFreeze({ due: listDue, grade: gradeCards, add: addNewCards });

const runCommand = ([command = '', ...args]) => {
    if (!Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
    const input = command === 'add' ? takeInput('add', ADD_KEYS) : null;
    const notebook = locateNotebook();
    const deck = readDeck(getDeckPath(notebook));
    return COMMANDS[command](notebook, deck, getLocalToday(), args, input);
};

try {
    console.log(JSON.stringify(cleanValue(runCommand(process.argv.slice(2))), null, 2));
} catch (error) {
    console.error(cleanText(`cards: ${error.message}`));
    process.exitCode = 1;
}
