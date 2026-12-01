import { deepFreeze } from './deepFreeze.mjs';
import { addDays } from './schedule.mjs';

export const LEVELS = deepFreeze(['week', 'month', 'quarter', 'year']);

// Weeks are cut from each month (days 1, 8, 15, 22 to the end), not Monday to Sunday,
// so every week sits inside one month and each level rolls up into the next without overlap.
const WEEK_START_DAYS = deepFreeze([1, 8, 15, 22]);
const MONTHS_PER_QUARTER = 3;
const QUARTERS_PER_YEAR = 4;

const KEY_PATTERNS = deepFreeze({
    week: /^(\d{4})-(\d{2})-w([1-4])$/,
    month: /^(\d{4})-(\d{2})$/,
    quarter: /^(\d{4})-Q([1-4])$/,
    year: /^(\d{4})$/,
});

const padNumber = (value) => String(value).padStart(2, '0');

const formatMonth = (year, month) => `${year}-${padNumber(month)}`;

const getLastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

const splitDate = (date) => date.split('-').map(Number);

const getQuarter = (month) => Math.ceil(month / MONTHS_PER_QUARTER);

export const getPeriodKey = (level, date) => {
    const [year, month, day] = splitDate(date);
    if (level === 'year') return String(year);
    if (level === 'quarter') return `${year}-Q${getQuarter(month)}`;
    if (level === 'month') return formatMonth(year, month);
    const weekIndex = WEEK_START_DAYS.findLastIndex((start) => day >= start);
    return `${formatMonth(year, month)}-w${weekIndex + 1}`;
};

export const getPeriodLevel = (key) => LEVELS.find((level) => KEY_PATTERNS[level].test(key)) ?? null;

const getMonthRange = (year, month) => ({
    start: `${formatMonth(year, month)}-01`,
    end: `${formatMonth(year, month)}-${padNumber(getLastDayOfMonth(year, month))}`,
});

export const getPeriodRange = (key) => {
    const level = getPeriodLevel(key);
    if (!level) throw new Error(`Unknown period "${key}". Use 2026-12-w1, 2026-12, 2026-Q4 or 2026.`);
    const [, ...parts] = key.match(KEY_PATTERNS[level]);
    const [year, second, third] = parts.map(Number);
    if (level === 'year') return { level, start: `${year}-01-01`, end: `${year}-12-31` };
    if (level === 'quarter') {
        const firstMonth = (second - 1) * MONTHS_PER_QUARTER + 1;
        const lastMonth = firstMonth + MONTHS_PER_QUARTER - 1;
        return { level, start: getMonthRange(year, firstMonth).start, end: getMonthRange(year, lastMonth).end };
    }
    if (level === 'month') return { level, ...getMonthRange(year, second) };
    const startDay = WEEK_START_DAYS[third - 1];
    const nextStartDay = WEEK_START_DAYS[third];
    const endDay = nextStartDay ? nextStartDay - 1 : getLastDayOfMonth(year, second);
    return {
        level,
        start: `${formatMonth(year, second)}-${padNumber(startDay)}`,
        end: `${formatMonth(year, second)}-${padNumber(endDay)}`,
    };
};

export const getChildKeys = (key) => {
    const { level, start } = getPeriodRange(key);
    if (level === 'week') return [];
    const [year, month] = splitDate(start);
    if (level === 'month') return WEEK_START_DAYS.map((_, index) => `${key}-w${index + 1}`);
    if (level === 'quarter') {
        return Array.from({ length: MONTHS_PER_QUARTER }, (_, index) => formatMonth(year, month + index));
    }
    return Array.from({ length: QUARTERS_PER_YEAR }, (_, index) => `${year}-Q${index + 1}`);
};

export const listPeriodKeys = (level, fromDate, toDate) => {
    const keys = [];
    let key = getPeriodKey(level, fromDate);
    while (getPeriodRange(key).start <= toDate) {
        keys.push(key);
        key = getPeriodKey(level, addDays(getPeriodRange(key).end, 1));
    }
    return keys;
};

export const checkIsInRange = (date, range) => date >= range.start && date <= range.end;
