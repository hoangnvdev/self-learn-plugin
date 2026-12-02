import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from './lib/deepFreeze.mjs';
import { SESSION_KINDS, appendSession, keyNewCorrections, parseCorrections, parseSessions } from './lib/entries.mjs';
import { commitNotebookChanges, getDeckPath, locateNotebook, readDeck, readText, writeFileSafely } from './lib/notebook.mjs';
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
    renderBrief,
    summarizeEntry,
} from './lib/progress.mjs';
import { addDays, getLocalToday } from './lib/schedule.mjs';

const PROGRESS_FOLDER = 'progress';
const CORRECTIONS_FOLDER = 'corrections';
const SESSIONS_FOLDER = 'sessions';
const MONTH_FILE = /^\d{4}-\d{2}\.md$/;
const DEFAULT_PENDING_LIMIT = 5;
const RECENT_ENTRY_LIMIT = 8;
const PAST_ITEM_LIMIT = 30;
const RECENT_DRILL_LIMIT = 10;
const CORRECTION_KIND = 'correction';
const FIELD_NAME = /^[A-Z][A-Za-z ]*$/;
const USAGE = [
    'Usage: progress.mjs where | context | pending [limit] | show [week|month|quarter|year]',
    '| save <period> <best> <needs-work> <phrases> <next-focus>',
    `| log correction | log <${SESSION_KINDS.join('|')}> <summary> [Field=value ...]`,
].join(' ');

const getBriefPath = (key) => `${PROGRESS_FOLDER}/${key}.md`;

const getMonthFile = (folder, date) => `${folder}/${date.slice(0, 7)}.md`;

const readMonthFiles = (notebook, folder, parse) => {
    const path = join(notebook, folder);
    if (!existsSync(path)) return [];
    return readdirSync(path)
        .filter((name) => MONTH_FILE.test(name))
        .sort()
        .flatMap((name) => parse(readText(join(path, name))));
};

const readOptionalText = (path) => (existsSync(path) ? readText(path) : '');

const loadNotebookData = (notebook) => ({
    entries: readMonthFiles(notebook, CORRECTIONS_FOLDER, parseCorrections),
    sessions: readMonthFiles(notebook, SESSIONS_FOLDER, parseSessions),
    cards: readDeck(getDeckPath(notebook)).cards,
});

const findEarliestDate = ({ entries, sessions, cards }) => {
    const dates = [
        ...entries.map((entry) => entry.date),
        ...sessions.map((session) => session.date),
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
            ? { entries: data.entries.filter((entry) => checkIsInRange(entry.date, range)).map(summarizeEntry) }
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

const listNewestFieldValues = (sessions, kind, field, limit) =>
    sessions
        .filter((session) => session.kind === kind && session.fields[field])
        .map((session) => session.fields[field])
        .reverse()
        .slice(0, limit);

const showWhere = (notebook, data, today) => ({
    notebook,
    today,
    correctionsFile: getMonthFile(CORRECTIONS_FOLDER, today),
    correctionsFileExists: existsSync(join(notebook, getMonthFile(CORRECTIONS_FOLDER, today))),
});

const showContext = (notebook, data, today) => {
    const newestWeek = listSavedKeys(notebook, 'week').at(-1);
    const coveredUntil = newestWeek ? getPeriodRange(newestWeek).end : '';
    return {
        notebook,
        today,
        briefs: LEVELS.map((level) => findNewestBrief(notebook, level)).filter(Boolean),
        recent: data.entries
            .filter((entry) => entry.date > coveredUntil)
            .slice(-RECENT_ENTRY_LIMIT)
            .map(summarizeEntry),
        rewrite: findRewriteEntry(data.entries, data.sessions),
        ideas: listNewestFieldValues(data.sessions, 'daily', 'Idea', PAST_ITEM_LIMIT),
        drills: listNewestFieldValues(data.sessions, 'daily', 'Drill', RECENT_DRILL_LIMIT),
        scenarios: listNewestFieldValues(data.sessions, 'vocab', 'Scenario', PAST_ITEM_LIMIT),
        pendingCount: listPendingKeys(notebook, data, today).length,
    };
};

const listPending = (notebook, data, today, [limitText]) => {
    const keys = listPendingKeys(notebook, data, today);
    return {
        notebook,
        pendingCount: keys.length,
        pending: keys.slice(0, parseLimit(limitText)).map((key) => describePending(notebook, data, key)),
    };
};

const saveBrief = (notebook, data, today, [key, ...sectionTexts]) => {
    if (!key || sectionTexts.length !== BRIEF_SECTIONS.length) throw new Error(USAGE);
    if (!listPendingKeys(notebook, data, today).includes(key)) {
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

const flattenText = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

const parseFields = (args) =>
    Object.fromEntries(
        args.map((arg) => {
            const separator = arg.indexOf('=');
            const name = flattenText(arg.slice(0, separator));
            const value = flattenText(arg.slice(separator + 1));
            if (separator < 1 || !FIELD_NAME.test(name) || value === '') {
                throw new Error(`Field "${arg}" must look like Name=value, with a capitalised name.\n${USAGE}`);
            }
            return [name, value];
        }),
    );

const logCorrection = (notebook, today) => {
    const file = getMonthFile(CORRECTIONS_FOLDER, today);
    const path = join(notebook, file);
    if (!existsSync(path)) throw new Error(`No corrections file for this month: ${file}. Nothing was saved.`);
    const { text, keys } = keyNewCorrections(readText(path), today);
    if (keys.length === 0) throw new Error(`No new entry dated ${today} in ${file}. Nothing was saved.`);
    writeFileSafely(path, text);
    return { keys, message: `${keys[0]} correction${keys.length > 1 ? ` (+${keys.length - 1} more)` : ''}` };
};

const logSession = (notebook, today, kind, [summaryText, ...fieldArgs]) => {
    const summary = flattenText(summaryText);
    if (summary === '') throw new Error(`A session needs a one-line summary.\n${USAGE}`);
    const fields = parseFields(fieldArgs);
    const file = getMonthFile(SESSIONS_FOLDER, today);
    const path = join(notebook, file);
    const { text, key } = appendSession(readOptionalText(path), today.slice(0, 7), today, { kind, summary, fields });
    writeFileSafely(path, text);
    return { keys: [key], message: `${key} ${kind}: ${summary}` };
};

const logEntry = (notebook, data, today, [kind, ...args]) => {
    if (kind !== CORRECTION_KIND && !SESSION_KINDS.includes(kind)) throw new Error(USAGE);
    const { keys, message } = kind === CORRECTION_KIND ? logCorrection(notebook, today) : logSession(notebook, today, kind, args);
    return { notebook, keys, commit: commitNotebookChanges(notebook, message) };
};

const COMMANDS = deepFreeze({
    where: showWhere,
    context: showContext,
    pending: listPending,
    save: saveBrief,
    show: showLevel,
    log: logEntry,
});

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
