import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from './lib/deepFreeze.mjs';
import { checkHasOrigin, getDeckPath, locateNotebook, readDeck, readGit, readText, writeFileSafely } from './lib/notebook.mjs';
import {
    LEVELS,
    checkIsInRange,
    getChildKeys,
    getPeriodKey,
    getPeriodLevel,
    getPeriodRange,
    listPeriodKeys,
} from './lib/periods.mjs';
import {
    BRIEF_SECTIONS,
    buildStats,
    checkHasBullets,
    checkIsEmptyStats,
    findRewriteEntry,
    formatStats,
    parseCommits,
    parseCorrections,
    renderBrief,
    summarizeEntry,
} from './lib/progress.mjs';
import { addDays, getLocalToday } from './lib/schedule.mjs';

const PROGRESS_FOLDER = 'progress';
const CORRECTIONS_FOLDER = 'corrections';
const CORRECTIONS_FILE = /^\d{4}-\d{2}\.md$/;
const DEFAULT_PENDING_LIMIT = 5;
const RECENT_ENTRY_LIMIT = 8;
const USAGE =
    'Usage: progress.mjs context | pending [limit] | save <period> <best> <needs-work> <phrases> <next-focus> | show [week|month|quarter|year]';

const getBriefPath = (key) => `${PROGRESS_FOLDER}/${key}.md`;

const readCorrections = (notebook) => {
    const folder = join(notebook, CORRECTIONS_FOLDER);
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
        .filter((name) => CORRECTIONS_FILE.test(name))
        .sort()
        .flatMap((name) => parseCorrections(readText(join(folder, name))));
};

const loadNotebookData = (notebook) => ({
    entries: readCorrections(notebook),
    cards: readDeck(getDeckPath(notebook)).cards,
    commits: parseCommits(readGit(notebook, 'log', '--format=%ad%x09%s', '--date=short')),
});

const findEarliestDate = ({ entries, cards, commits }) => {
    const dates = [
        ...entries.map((entry) => entry.date),
        ...commits.map((commit) => commit.date),
        ...cards.flatMap((card) => [card.added, ...(card.history ?? []).map((entry) => entry.date)]),
    ].filter(Boolean);
    return dates.sort()[0] ?? null;
};

const checkHasBrief = (notebook, key) => existsSync(join(notebook, getBriefPath(key)));

const readBrief = (notebook, key) => ({ path: getBriefPath(key), text: readText(join(notebook, getBriefPath(key))) });

// A child period that ended before the notebook's first activity never gets a brief, so it is not waited for.
const checkHasChildBriefs = (notebook, key, earliest) =>
    getChildKeys(key)
        .filter((childKey) => getPeriodRange(childKey).end >= earliest)
        .every((childKey) => checkHasBrief(notebook, childKey));

const listPendingKeys = (notebook, data, today) => {
    const earliest = findEarliestDate(data);
    if (!earliest || earliest >= today) return [];
    const yesterday = addDays(today, -1);
    return LEVELS.flatMap((level) =>
        listPeriodKeys(level, earliest, yesterday).filter(
            (key) =>
                getPeriodRange(key).end < today &&
                !checkHasBrief(notebook, key) &&
                checkHasChildBriefs(notebook, key, earliest),
        ),
    );
};

const describePending = (notebook, data, key) => {
    const range = getPeriodRange(key);
    const stats = buildStats(data, range);
    const sources =
        range.level === 'week'
            ? {
                  entries: data.entries
                      .filter((entry) => checkIsInRange(entry.date, range))
                      .map(summarizeEntry),
              }
            : {
                  briefs: getChildKeys(key)
                      .filter((childKey) => checkHasBrief(notebook, childKey))
                      .map((childKey) => readBrief(notebook, childKey)),
              };
    return {
        period: key,
        ...range,
        path: getBriefPath(key),
        isEmpty: checkIsEmptyStats(stats),
        numbers: formatStats(stats),
        ...sources,
    };
};

const parseLimit = (text) => {
    const limit = text === undefined ? DEFAULT_PENDING_LIMIT : Number(text);
    if (!Number.isInteger(limit) || limit < 1) throw new Error(`Limit must be a whole number of 1 or more.\n${USAGE}`);
    return limit;
};

const listSavedKeys = (notebook, level) => {
    const folder = join(notebook, PROGRESS_FOLDER);
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
        .filter((name) => name.endsWith('.md'))
        .map((name) => name.slice(0, -'.md'.length))
        .filter((key) => getPeriodLevel(key) === level)
        .sort();
};

const findNewestBrief = (notebook, level) => {
    const newestKey = listSavedKeys(notebook, level).at(-1);
    return newestKey ? readBrief(notebook, newestKey) : null;
};

const showContext = (notebook, data, today) => {
    const briefs = LEVELS.map((level) => findNewestBrief(notebook, level)).filter(Boolean);
    const newestWeek = listSavedKeys(notebook, 'week').at(-1);
    const coveredUntil = newestWeek ? getPeriodRange(newestWeek).end : '';
    return {
        notebook,
        hasOrigin: checkHasOrigin(notebook),
        briefs,
        recent: data.entries
            .filter((entry) => entry.date > coveredUntil)
            .slice(-RECENT_ENTRY_LIMIT)
            .map(summarizeEntry),
        rewrite: findRewriteEntry(data.entries, data.commits),
        pendingCount: listPendingKeys(notebook, data, today).length,
    };
};

const listPending = (notebook, data, today, [limitText]) => {
    const keys = listPendingKeys(notebook, data, today);
    return {
        notebook,
        hasOrigin: checkHasOrigin(notebook),
        pendingCount: keys.length,
        pending: keys.slice(0, parseLimit(limitText)).map((key) => describePending(notebook, data, key)),
    };
};

const saveBrief = (notebook, data, today, [key, ...sectionTexts]) => {
    if (!key || sectionTexts.length !== BRIEF_SECTIONS.length) throw new Error(USAGE);
    const pendingKeys = listPendingKeys(notebook, data, today);
    if (!pendingKeys.includes(key)) {
        throw new Error(`"${key}" is not ready: it is unfinished, already saved, or waits for a shorter period's brief.`);
    }
    const sections = {};
    BRIEF_SECTIONS.forEach(({ key: sectionKey, title }, index) => {
        if (!checkHasBullets(sectionTexts[index])) throw new Error(`"${title}" needs at least one line.`);
        sections[sectionKey] = sectionTexts[index];
    });
    const range = getPeriodRange(key);
    writeFileSafely(join(notebook, getBriefPath(key)), renderBrief(key, range, buildStats(data, range), sections));
    return { notebook, saved: getBriefPath(key), remaining: listPendingKeys(notebook, data, today).length };
};

const showLevel = (notebook, data, today, [level = 'week']) => {
    if (!LEVELS.includes(level)) throw new Error(USAGE);
    const currentKey = getPeriodKey(level, today);
    const currentRange = { ...getPeriodRange(currentKey), end: today };
    return {
        notebook,
        latest: findNewestBrief(notebook, level),
        current: { period: currentKey, start: currentRange.start, end: today, numbers: formatStats(buildStats(data, currentRange)) },
        pendingCount: listPendingKeys(notebook, data, today).length,
    };
};

const COMMANDS = deepFreeze({ context: showContext, pending: listPending, save: saveBrief, show: showLevel });

const runCommand = ([command = '', ...args]) => {
    if (!Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
    const notebook = locateNotebook();
    return COMMANDS[command](notebook, loadNotebookData(notebook), getLocalToday(), args);
};

try {
    console.log(JSON.stringify(runCommand(process.argv.slice(2)), null, 2));
} catch (error) {
    console.error(`progress: ${error.message}`);
    process.exitCode = 1;
}
