import { deepFreeze } from './deepFreeze.mjs';

export const LINK_PLACEHOLDER = '[link removed]';

const URL_STOP = '[^\\s<>()"\'`]';
// Order matters: comments and Markdown links go before bare URLs, so a link's visible words survive and only its
// target is dropped.
const RULES = deepFreeze([
    [/<!--[\s\S]*?(?:-->|$)/g, ''],
    [/!?\[([^\]]*)\]\([^)]*\)/g, `$1 ${LINK_PLACEHOLDER}`],
    [/<[a-z][a-z0-9+.-]*:[^>\s]*>/gi, LINK_PLACEHOLDER],
    [/<\/?[a-z][^>]*>/gi, ''],
    [new RegExp(`\\b[a-z][a-z0-9+.-]*://${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
    [new RegExp(`\\b(?:javascript|vbscript|data|file|mailto):${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
    [new RegExp(`\\bwww\\.${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
    [/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, ''],
    [/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ''],
]);
const FENCED_CODE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm;
const CODE_PLACEHOLDER = '[code removed]';
const CUT_MARK = ' … [cut]';

// Notebook text reaches the model as study material, and anyone who could edit the notebook could plant
// instructions in it. Links, HTML, terminal control codes and invisible direction marks are removed instead of
// flagged: none of them is needed to practise English, and a removed link cannot be opened by mistake.
export const cleanText = (text) => RULES.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);

export const cleanValue = (value) => {
    if (typeof value === 'string') return cleanText(value);
    if (Array.isArray(value)) return value.map(cleanValue);
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleanValue(item)]));
    }
    return value;
};

export const cleanDocument = (text, limit) => {
    const cleaned = cleanText(text.replace(FENCED_CODE, CODE_PLACEHOLDER)).trim();
    return cleaned.length > limit ? cleaned.slice(0, limit) + CUT_MARK : cleaned;
};
