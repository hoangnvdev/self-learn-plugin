import { deepFreeze } from './lib/deepFreeze.mjs';
import { checkHasOrigin, getDeckPath, locateNotebook, readDeck, writeDeck } from './lib/notebook.mjs';
import { addCards, applyGrades, getCardId, getDueCards, getLocalToday, getNextDueDate } from './lib/schedule.mjs';

const DEFAULT_LIMIT = 10;
const CARD_FIELD_COUNT = 3;
const USAGE =
    'Usage: cards.mjs due [limit] | cards.mjs grade <id>=<again|hard|good> ... | cards.mjs add <front> <back> <example> ...';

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
        hasOrigin: checkHasOrigin(notebook),
        today,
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

const parseNewCards = (args) => {
    if (args.length === 0 || args.length % CARD_FIELD_COUNT !== 0) throw new Error(USAGE);
    const newCards = [];
    for (let start = 0; start < args.length; start += CARD_FIELD_COUNT) {
        const [front, back, example] = args.slice(start, start + CARD_FIELD_COUNT);
        newCards.push({ front, back, example });
    }
    return newCards;
};

const addNewCards = (notebook, deck, today, args) => {
    const { cards, added, skipped } = addCards(deck.cards, parseNewCards(args), today);
    if (added.length > 0) writeDeck(getDeckPath(notebook), { ...deck, cards });
    return {
        notebook,
        hasOrigin: checkHasOrigin(notebook),
        added: added.map(({ back, due }) => ({ back, due })),
        skipped,
        totalCards: cards.length,
    };
};

const COMMANDS = deepFreeze({ due: listDue, grade: gradeCards, add: addNewCards });

const runCommand = ([command = '', ...args]) => {
    if (!Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
    const notebook = locateNotebook();
    const deck = readDeck(getDeckPath(notebook));
    return COMMANDS[command](notebook, deck, getLocalToday(), args);
};

try {
    console.log(JSON.stringify(runCommand(process.argv.slice(2)), null, 2));
} catch (error) {
    console.error(`cards: ${error.message}`);
    process.exitCode = 1;
}
