import { createHash } from 'node:crypto';
import { deepFreeze } from './deepFreeze.mjs';

export const GRADES = deepFreeze({ AGAIN: 'again', HARD: 'hard', GOOD: 'good' });
export const INTERVAL_LADDER = deepFreeze([1, 3, 7, 14, 30, 60]);

const FIRST_INTERVAL = INTERVAL_LADDER[0];
const LAST_INTERVAL = INTERVAL_LADDER.at(-1);
const ID_LENGTH = 8;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const formatDate = (year, month, day) =>
    [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');

export const getLocalToday = (now = new Date()) =>
    formatDate(now.getFullYear(), now.getMonth() + 1, now.getDate());

// Calendar arithmetic in UTC: adding days in local time can land on the wrong date across a DST change.
export const addDays = (date, days) => {
    const [year, month, day] = date.split('-').map(Number);
    const result = new Date(Date.UTC(year, month - 1, day + days));
    return formatDate(result.getUTCFullYear(), result.getUTCMonth() + 1, result.getUTCDate());
};

const checkIsRealDate = (date) =>
    typeof date === 'string' && DATE_PATTERN.test(date) && addDays(date, 0) === date;

const normalizePhrase = (phrase) => phrase.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const getCardId = (card) =>
    createHash('sha256').update(normalizePhrase(card.back)).digest('hex').slice(0, ID_LENGTH);

export const getNextInterval = (interval, grade) => {
    if (grade === GRADES.AGAIN) return FIRST_INTERVAL;
    if (grade === GRADES.HARD) return interval;
    return INTERVAL_LADDER.find((step) => step > interval) ?? Math.max(interval, LAST_INTERVAL);
};

const checkIsValidInterval = (interval) => Number.isInteger(interval) && interval >= FIRST_INTERVAL;

const checkIsValidHistoryEntry = (entry) =>
    Boolean(entry) &&
    checkIsRealDate(entry.date) &&
    Object.values(GRADES).includes(entry.grade) &&
    checkIsValidInterval(entry.interval);

const checkIsValidCard = (card) =>
    Boolean(card) &&
    typeof card.front === 'string' &&
    typeof card.back === 'string' &&
    checkIsRealDate(card.due) &&
    checkIsValidInterval(card.interval) &&
    (card.added === undefined || checkIsRealDate(card.added)) &&
    (card.history === undefined || (Array.isArray(card.history) && card.history.every(checkIsValidHistoryEntry)));

export const validateDeck = (deck) => {
    if (!Array.isArray(deck?.cards)) throw new Error('cards.json must be an object with a "cards" array.');
    const seenIds = new Set();
    deck.cards.forEach((card, index) => {
        if (!checkIsValidCard(card)) {
            throw new Error(
                `Card ${index + 1} needs text "front" and "back", a real "due" date (YYYY-MM-DD), a whole "interval" of 1 or more. "added", if present, must be a real date, and "history", if present, must be a list of { date, grade, interval } entries.`,
            );
        }
        const id = getCardId(card);
        if (seenIds.has(id)) throw new Error(`Card ${index + 1} repeats the phrase "${card.back}".`);
        seenIds.add(id);
    });
};

export const getDueCards = (cards, today) =>
    cards.filter((card) => card.due <= today).sort((a, b) => a.due.localeCompare(b.due));

export const getNextDueDate = (cards, today) =>
    cards.map((card) => card.due).filter((due) => due > today).sort()[0] ?? null;

const NEW_CARD_EASE = 2.5;
export const NEW_CARDS_PER_DAY = 2;

// Counts cards graded `again` as well as new ones, not only new ones: both cost the learner the same review time that day.
const countFirstStepCards = (cards, date) =>
    cards.filter((card) => card.due === date && card.interval === FIRST_INTERVAL).length;

const findFirstDueDate = (cards, today) => {
    let date = addDays(today, FIRST_INTERVAL);
    while (countFirstStepCards(cards, date) >= NEW_CARDS_PER_DAY) date = addDays(date, 1);
    return date;
};

const checkHasText = (value) => typeof value === 'string' && value.trim() !== '';

export const addCards = (cards, newCards, today) => {
    newCards.forEach((card, index) => {
        if (![card.front, card.back, card.example].every(checkHasText)) {
            throw new Error(`New card ${index + 1} needs a non-empty front, back and example.`);
        }
    });
    const knownIds = new Set(cards.map(getCardId));
    const added = [];
    const skipped = [];
    for (const { front, back, example } of newCards) {
        const card = { front: front.trim(), back: back.trim(), example: example.trim() };
        const id = getCardId(card);
        if (knownIds.has(id)) {
            skipped.push(card.back);
            continue;
        }
        knownIds.add(id);
        const due = findFirstDueDate([...cards, ...added], today);
        added.push({ ...card, due, interval: FIRST_INTERVAL, ease: NEW_CARD_EASE, added: today, history: [] });
    }
    return { cards: [...cards, ...added], added, skipped };
};

export const applyGrades = (cards, grades, today) => {
    const dueIds = new Set(getDueCards(cards, today).map(getCardId));
    const validGrades = Object.values(GRADES);
    for (const [id, grade] of grades) {
        if (!validGrades.includes(grade)) throw new Error(`Unknown grade "${grade}". Use ${validGrades.join(', ')}.`);
        // Only due cards can be graded, so running the same command twice cannot move a card ahead twice.
        if (!dueIds.has(id)) throw new Error(`No due card has the id "${id}".`);
    }
    return cards.map((card) => {
        const grade = grades.get(getCardId(card));
        if (!grade) return card;
        const interval = getNextInterval(card.interval, grade);
        const history = [...(card.history ?? []), { date: today, grade, interval }];
        return { ...card, interval, due: addDays(today, interval), history };
    });
};
