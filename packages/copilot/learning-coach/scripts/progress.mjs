import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deepFreeze } from './lib/deepFreeze.mjs';
import { checkIsVersion, describeAppVersion } from './lib/appVersion.mjs';
import { checkIsPlainObject, getInputPath, readLines, takeInput } from './lib/input.mjs';
import { cleanDocument, cleanText, cleanValue } from './lib/clean.mjs';
import {
    MISTAKE_TAGS,
    SESSION_KINDS,
    appendCorrection,
    appendSession,
    parseCorrections,
    parseSessions,
} from './lib/entries.mjs';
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
const CHECK_APP_COMMAND = 'check-app';
const FIELD_NAME = /^[A-Z][A-Za-z ]*$/;
const SAVE_KEYS = deepFreeze(['period', ...BRIEF_SECTIONS.map(({ key }) => key)]);
const SESSION_KEYS = deepFreeze(['summary', 'fields']);
const CORRECTION_KEYS = deepFreeze(['kind', 'summary', 'original', 'improved', 'why', 'remember']);
const WHY_TAG = new RegExp(`^(${MISTAKE_TAGS.join('|')}): \\S`);
const LEARNER_FILES = deepFreeze({ profile: 'profile.md', skillMap: 'skill-map.md' });
const LEARNER_FILE_LIMIT = 6000;
const LINE_BREAK = /\r?\n/;
const USAGE = [
    'Usage: progress.mjs where | context | pending [limit] | show [week|month|quarter|year]',
    `| check-app <version> | save | log correction | log <${SESSION_KINDS.join('|')}>.`,
    'save and log <kind> read their text from the input file, never from arguments:',
    `{"for": "save", "period": "…", ${BRIEF_SECTIONS.map(({ key }) => `"${key}": […]`).join(', ')}}`,
    'or {"for": "log <kind>", "summary": "…", "fields": {"Name": "value"}}',
    'or {"for": "log correction", "kind": "…", "summary": "…", "original": "…", "improved": "…",',
    `"why": ["${MISTAKE_TAGS[0]}: …"], "remember": ["…"]}.`,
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
    inputFile: getInputPath(),
});

const readLearnerFile = (notebook, file) => {
    const path = join(notebook, file);
    return existsSync(path) ? cleanDocument(readText(path), LEARNER_FILE_LIMIT) : null;
};

const showContext = (notebook, data, today) => {
    const newestWeek = listSavedKeys(notebook, 'week').at(-1);
    const coveredUntil = newestWeek ? getPeriodRange(newestWeek).end : '';
    return {
        notebook,
        today,
        inputFile: getInputPath(),
        profile: readLearnerFile(notebook, LEARNER_FILES.profile),
        skillMap: readLearnerFile(notebook, LEARNER_FILES.skillMap),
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
        inputFile: getInputPath(),
        pendingCount: keys.length,
        pending: keys.slice(0, parseLimit(limitText)).map((key) => describePending(notebook, data, key)),
    };
};

const saveBrief = (notebook, data, today, args, input) => {
    const key = input.period;
    if (args.length > 0 || typeof key !== 'string') throw new Error(USAGE);
    if (!listPendingKeys(notebook, data, today).includes(key)) {
        throw new Error(`"${key}" is not ready: it is unfinished, already saved, or waits for a shorter period's brief.`);
    }
    const sections = {};
    BRIEF_SECTIONS.forEach(({ key: sectionKey, title }) => {
        const text = readLines(input[sectionKey] ?? '', sectionKey);
        if (!checkHasBullets(text)) throw new Error(`"${title}" (${sectionKey}) needs at least one line.`);
        sections[sectionKey] = text;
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

const parseFields = (fields = {}) => {
    if (!checkIsPlainObject(fields)) throw new Error(`"fields" must be an object of "Name": "value".\n${USAGE}`);
    return Object.fromEntries(
        Object.entries(fields).map(([rawName, rawValue]) => {
            const name = flattenText(rawName);
            const value = typeof rawValue === 'string' ? flattenText(rawValue) : '';
            if (!FIELD_NAME.test(name) || value === '') {
                throw new Error(`Field "${rawName}" needs a capitalised name and a text value.\n${USAGE}`);
            }
            return [name, value];
        }),
    );
};

const readOneLine = (input, name) => {
    const text = typeof input[name] === 'string' ? flattenText(input[name]) : '';
    if (text === '') throw new Error(`A correction needs "${name}" as one line of text.\n${USAGE}`);
    return text;
};

const readBlock = (input, name) => {
    const text = readLines(input[name] ?? '', name).trim();
    if (text === '') throw new Error(`A correction needs "${name}".\n${USAGE}`);
    return text;
};

const readItems = (input, name) =>
    readLines(input[name] ?? [], name)
        .split(LINE_BREAK)
        .map(flattenText)
        .filter(Boolean);

const readWhy = (input) => {
    const why = readItems(input, 'why');
    const untagged = why.filter((note) => !WHY_TAG.test(note));
    if (why.length === 0 || untagged.length > 0) {
        throw new Error(`Each "why" line starts with ${MISTAKE_TAGS.join(', ')} and a colon.\n${USAGE}`);
    }
    return why;
};

const logCorrection = (notebook, today, input) => {
    const correction = {
        kind: readOneLine(input, 'kind'),
        summary: readOneLine(input, 'summary'),
        original: readBlock(input, 'original'),
        improved: readBlock(input, 'improved'),
        why: readWhy(input),
        remember: readItems(input, 'remember'),
    };
    const file = getMonthFile(CORRECTIONS_FOLDER, today);
    const path = join(notebook, file);
    const { text, key } = appendCorrection(readOptionalText(path), today.slice(0, 7), today, correction);
    writeFileSafely(path, text);
    return { keys: [key], file, message: `${key} correction: ${correction.summary}` };
};

const logSession = (notebook, today, kind, input) => {
    const summary = typeof input.summary === 'string' ? flattenText(input.summary) : '';
    if (summary === '') throw new Error(`A session needs a one-line summary.\n${USAGE}`);
    const fields = parseFields(input.fields);
    const file = getMonthFile(SESSIONS_FOLDER, today);
    const path = join(notebook, file);
    const { text, key } = appendSession(readOptionalText(path), today.slice(0, 7), today, { kind, summary, fields });
    writeFileSafely(path, text);
    return { keys: [key], file, message: `${key} ${kind}: ${summary}` };
};

const logEntry = (notebook, data, today, [kind, ...args], input) => {
    if (args.length > 0 || (kind !== CORRECTION_KIND && !SESSION_KINDS.includes(kind))) throw new Error(USAGE);
    const { keys, file, message } =
        kind === CORRECTION_KIND ? logCorrection(notebook, today, input) : logSession(notebook, today, kind, input);
    return { notebook, keys, file, commit: commitNotebookChanges(notebook, message) };
};

const COMMANDS = deepFreeze({
    where: showWhere,
    context: showContext,
    pending: listPending,
    save: saveBrief,
    show: showLevel,
    log: logEntry,
});

const findInputNeed = (command, [kind]) => {
    if (command === 'save') return { purpose: 'save', keys: SAVE_KEYS };
    if (command === 'log' && kind === CORRECTION_KIND) return { purpose: `log ${kind}`, keys: CORRECTION_KEYS };
    if (command === 'log' && SESSION_KINDS.includes(kind)) return { purpose: `log ${kind}`, keys: SESSION_KEYS };
    return null;
};

const checkApp = ([skillVersion, ...rest]) => {
    if (rest.length > 0 || !checkIsVersion(skillVersion)) throw new Error(USAGE);
    return describeAppVersion(skillVersion);
};

const runCommand = ([command = '', ...args]) => {
    if (command === CHECK_APP_COMMAND) return checkApp(args);
    if (!Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
    const need = findInputNeed(command, args);
    const input = need ? takeInput(need.purpose, need.keys) : null;
    const notebook = locateNotebook();
    return COMMANDS[command](notebook, loadNotebookData(notebook), getLocalToday(), args, input);
};

try {
    console.log(JSON.stringify(cleanValue(runCommand(process.argv.slice(2))), null, 2));
} catch (error) {
    console.error(cleanText(`progress: ${error.message}`));
    process.exitCode = 1;
}
