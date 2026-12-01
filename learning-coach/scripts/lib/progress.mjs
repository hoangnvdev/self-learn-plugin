import { deepFreeze } from './deepFreeze.mjs';
import { checkIsInRange } from './periods.mjs';
import { GRADES, getCardId } from './schedule.mjs';

export const MISTAKE_TAGS = deepFreeze(['Grammar', 'Spelling', 'Clarity', 'Tone']);
export const BRIEF_SECTIONS = deepFreeze([
    { key: 'best', title: 'Best' },
    { key: 'needsWork', title: 'Needs work' },
    { key: 'phrases', title: 'Phrases' },
    { key: 'nextFocus', title: 'Next focus' },
]);

const MASTERED_INTERVAL = 30;
const HARDEST_CARD_COUNT = 3;
const MS_PER_DAY = 86_400_000;
const RECAP_SUBJECT = /^Recap:/;
const DRILLED_REWRITE = /\(drill: rewrite (\d{4}-\d{2}-\d{2}#\d+)\)/g;
const ENTRY_HEADING = /^## (\d{4}-\d{2}-\d{2}): (.*)$/;
const SECTION_LABEL = /^\*\*(.+)\*\*$/;
const BULLET = /^- (.*)$/;
const QUOTE = /^> ?(.*)$/;
const TAG_AT_START = new RegExp(`^(${MISTAKE_TAGS.join('|')})\\b`);
const LEVEL_TITLES = deepFreeze({ week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' });

const collectSections = (lines) => {
    const sections = {};
    let current = null;
    for (const line of lines) {
        const label = line.match(SECTION_LABEL);
        if (label) {
            current = label[1];
            sections[current] = [];
        } else if (current) {
            sections[current].push(line);
        }
    }
    return sections;
};

const pickMatches = (lines = [], pattern) =>
    lines.map((line) => line.match(pattern)?.[1]?.trimEnd()).filter((text) => text !== undefined);

const joinQuote = (lines) => pickMatches(lines, QUOTE).join('\n').trim();

// Keyed by position within the day, not by title: two texts on one day may share a title.
const buildEntryKey = (date, entries) => `${date}#${entries.filter((entry) => entry.date === date).length + 1}`;

const buildEntry = (key, date, title, lines) => {
    const sections = collectSections(lines);
    const why = pickMatches(sections.Why, BULLET);
    return {
        key,
        date,
        title,
        original: joinQuote(sections.Original),
        improved: joinQuote(sections.Improved),
        why,
        remember: pickMatches(sections.Remember, BULLET),
        tags: why.map((note) => note.match(TAG_AT_START)?.[1]).filter(Boolean),
    };
};

export const parseCorrections = (text) => {
    const entries = [];
    let heading = null;
    let lines = [];
    const closeEntry = () => {
        if (heading) entries.push(buildEntry(buildEntryKey(heading[1], entries), heading[1], heading[2].trim(), lines));
    };
    for (const line of text.split(/\r?\n/)) {
        const match = line.match(ENTRY_HEADING);
        if (!match) {
            lines.push(line);
            continue;
        }
        closeEntry();
        heading = match;
        lines = [];
    }
    closeEntry();
    return entries;
};

export const parseCommits = (log) =>
    (log ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => {
            const [date, ...subject] = line.split('\t');
            return { date, subject: subject.join('\t') };
        });

const countTags = (entries) =>
    Object.fromEntries(
        MISTAKE_TAGS.map((tag) => [tag, entries.reduce((sum, entry) => sum + entry.tags.filter((found) => found === tag).length, 0)]),
    );

const checkReachedMastery = (card, range) => {
    const history = card.history ?? [];
    const firstMastered = history.find((entry) => entry.interval >= MASTERED_INTERVAL);
    return Boolean(firstMastered) && checkIsInRange(firstMastered.date, range);
};

const countDaysInRange = (range) =>
    Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / MS_PER_DAY) + 1;

export const buildStats = ({ entries, cards, commits }, range) => {
    const periodEntries = entries.filter((entry) => checkIsInRange(entry.date, range));
    const practiceDays = new Set(
        commits
            .filter((commit) => checkIsInRange(commit.date, range) && !RECAP_SUBJECT.test(commit.subject))
            .map((commit) => commit.date),
    );
    const reviewsByCard = cards.map((card) => ({
        card,
        reviews: (card.history ?? []).filter((entry) => checkIsInRange(entry.date, range)),
    }));
    const reviews = reviewsByCard.flatMap((item) => item.reviews);
    const hardest = reviewsByCard
        .map(({ card, reviews: cardReviews }) => ({
            id: getCardId(card),
            back: card.back,
            again: cardReviews.filter((entry) => entry.grade === GRADES.AGAIN).length,
        }))
        .filter((item) => item.again > 0)
        .sort((first, second) => second.again - first.again)
        .slice(0, HARDEST_CARD_COUNT);
    return {
        days: countDaysInRange(range),
        practiceDays: practiceDays.size,
        texts: periodEntries.length,
        mistakes: countTags(periodEntries),
        cardsAdded: cards.filter((card) => card.added && checkIsInRange(card.added, range)).length,
        reviews: reviews.length,
        again: reviews.filter((entry) => entry.grade === GRADES.AGAIN).length,
        mastered: cards.filter((card) => checkReachedMastery(card, range)).length,
        hardest,
    };
};

export const checkIsEmptyStats = (stats) => stats.practiceDays === 0 && stats.texts === 0 && stats.reviews === 0;

const formatPercent = (part, whole) => (whole === 0 ? '' : ` (${Math.round((part / whole) * 100)}%)`);

export const formatStats = (stats) => {
    const mistakes = MISTAKE_TAGS.map((tag) => `${tag} ${stats.mistakes[tag]}`).join(', ');
    const lines = [
        `- Days practised: ${stats.practiceDays} of ${stats.days}`,
        `- Texts corrected: ${stats.texts} (${mistakes})`,
        `- Cards: ${stats.cardsAdded} added, ${stats.reviews} reviews, ${stats.again} again${formatPercent(stats.again, stats.reviews)}, ${stats.mastered} reached ${MASTERED_INTERVAL} days`,
    ];
    if (stats.hardest.length > 0) {
        lines.push(`- Hardest cards: ${stats.hardest.map((item) => `${item.back} (${item.again} again)`).join(', ')}`);
    }
    return lines.join('\n');
};

const formatBullets = (text) =>
    text
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/^[-*]\s*/, ''))
        .filter(Boolean)
        .map((line) => `- ${line}`)
        .join('\n');

export const renderBrief = (key, range, stats, sections) => {
    const parts = [
        `# ${LEVEL_TITLES[range.level]} ${key}: ${range.start} to ${range.end}`,
        `## Numbers\n\n${formatStats(stats)}`,
        ...BRIEF_SECTIONS.map(({ key: sectionKey, title }) => `## ${title}\n\n${formatBullets(sections[sectionKey])}`),
    ];
    return `${parts.join('\n\n')}\n`;
};

export const checkHasBullets = (text) => typeof text === 'string' && formatBullets(text) !== '';

export const summarizeEntry = ({ date, title, why, remember }) => ({ date, title, why, remember });

export const findRewriteEntry = (entries, commits) => {
    const drilledKeys = new Set(
        commits.flatMap((commit) => [...commit.subject.matchAll(DRILLED_REWRITE)].map((match) => match[1])),
    );
    const candidates = entries.filter((entry) => !drilledKeys.has(entry.key) && entry.original && entry.improved);
    const newest = candidates.at(-1);
    if (!newest) return null;
    const { key, date, title, original, improved } = newest;
    return { key, date, title, original, improved };
};
