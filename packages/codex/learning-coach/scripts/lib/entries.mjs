import { deepFreeze } from './deepFreeze.mjs';

export const KEY_LETTERS = deepFreeze({ correction: 'c', session: 's' });
export const SESSION_KINDS = deepFreeze(['daily', 'vocab', 'review', 'recap']);
export const MISTAKE_TAGS = deepFreeze(['Grammar', 'Spelling', 'Clarity', 'Tone']);

const KEY_NUMBER_WIDTH = 2;
const HEADING_SEPARATOR = ' · ';
const KEYED_HEADING = /^## (\d{4}-\d{2}-\d{2})#([cs])(\d+) · (.+)$/;
const UNKEYED_HEADING = /^## (\d{4}-\d{2}-\d{2}) · (.+)$/;
const OLD_HEADING = /^## (\d{4}-\d{2}-\d{2}): (.+)$/;
const SUMMARY_LINE = /^Summary: (.+)$/;
const SECTION_LABEL = /^\*\*(.+)\*\*$/;
const BULLET = /^- (.*)$/;
const FIELD = /^- ([A-Z][A-Za-z ]*): (.*)$/;
const QUOTE = /^> ?(.*)$/;
const TAG_AT_START = new RegExp(`^(${MISTAKE_TAGS.join('|')})\\b`);
const LINE_BREAK = /\r?\n/;

export const formatKey = (date, kind, number) =>
    `${date}#${KEY_LETTERS[kind]}${String(number).padStart(KEY_NUMBER_WIDTH, '0')}`;

const matchHeading = (line) => {
    const keyed = line.match(KEYED_HEADING);
    if (keyed) return { date: keyed[1], letter: keyed[2], number: Number(keyed[3]), title: keyed[4].trim() };
    const unkeyed = line.match(UNKEYED_HEADING) ?? line.match(OLD_HEADING);
    if (unkeyed) return { date: unkeyed[1], letter: null, number: null, title: unkeyed[2].trim() };
    return null;
};

const splitEntries = (text) => {
    const entries = [];
    text.split(LINE_BREAK).forEach((line, lineIndex) => {
        const heading = matchHeading(line);
        if (heading) {
            entries.push({ ...heading, lineIndex, lines: [] });
        } else {
            entries.at(-1)?.lines.push(line);
        }
    });
    return entries;
};

// An unkeyed entry gets the key of its position within the day, so old notebooks and keyed ones number entries alike.
const assignKeys = (entries, kind) => {
    const countByDate = new Map();
    return entries.map((entry) => {
        const position = (countByDate.get(entry.date) ?? 0) + 1;
        countByDate.set(entry.date, position);
        return { ...entry, hasKey: entry.letter !== null, key: formatKey(entry.date, kind, entry.number ?? position) };
    });
};

const findSummary = (lines) => lines.map((line) => line.match(SUMMARY_LINE)?.[1]?.trim()).find(Boolean) ?? '';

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

export const parseCorrections = (text) =>
    assignKeys(splitEntries(text), 'correction').map(({ key, date, title, lines }) => {
        const sections = collectSections(lines);
        const why = pickMatches(sections.Why, BULLET);
        return {
            key,
            date,
            title,
            summary: findSummary(lines),
            original: joinQuote(sections.Original),
            improved: joinQuote(sections.Improved),
            why,
            remember: pickMatches(sections.Remember, BULLET),
            tags: why.map((note) => note.match(TAG_AT_START)?.[1]).filter(Boolean),
        };
    });

export const parseSessions = (text) =>
    assignKeys(splitEntries(text), 'session').map(({ key, date, title, lines }) => ({
        key,
        date,
        kind: title,
        summary: findSummary(lines),
        fields: Object.fromEntries(lines.map((line) => line.match(FIELD)).filter(Boolean).map((match) => [match[1], match[2].trim()])),
    }));

const formatQuote = (text) => text.split(LINE_BREAK).map((line) => (line.trim() === '' ? '>' : `> ${line}`));

const formatSection = (label, lines) => (lines.length > 0 ? ['', `**${label}**`, '', ...lines] : []);

export const appendCorrection = (text, month, date, { kind, summary, original, improved, why, remember }) => {
    const sameDay = parseCorrections(text).filter((entry) => entry.date === date).length;
    const key = formatKey(date, 'correction', sameDay + 1);
    const entry = [
        `## ${key}${HEADING_SEPARATOR}${kind}`,
        '',
        `Summary: ${summary}`,
        ...formatSection('Original', formatQuote(original)),
        ...formatSection('Improved', formatQuote(improved)),
        ...formatSection('Why', why.map((note) => `- ${note}`)),
        ...formatSection('Remember', remember.map((phrase) => `- ${phrase}`)),
    ];
    const base = text.trim() === '' ? `# Corrections ${month}` : text.trimEnd();
    return { text: `${base}\n\n${entry.join('\n')}\n`, key };
};

export const appendSession = (text, month, date, { kind, summary, fields }) => {
    const sameDay = parseSessions(text).filter((session) => session.date === date).length;
    const key = formatKey(date, 'session', sameDay + 1);
    const fieldLines = Object.entries(fields).map(([name, value]) => `- ${name}: ${value}`);
    const entry = [`## ${key}${HEADING_SEPARATOR}${kind}`, '', `Summary: ${summary}`, ...(fieldLines.length > 0 ? ['', ...fieldLines] : [])];
    const base = text.trim() === '' ? `# Sessions ${month}` : text.trimEnd();
    return { text: `${base}\n\n${entry.join('\n')}\n`, key };
};
