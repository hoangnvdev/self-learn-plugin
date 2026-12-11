import { deepFreeze } from './deepFreeze.mjs';

export const LINK_PLACEHOLDER = '[link removed]';

const URL_STOP = '[^\\s<>()"\'`]';
// U+FE0F is invisible too, but stays: common emoji need it.
const INVISIBLE_CHARACTERS =
    /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0E\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E0FFF}]/gu;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const HIDDEN_RULES = deepFreeze([[CONTROL_CHARACTERS, ''], [INVISIBLE_CHARACTERS, '']]);
// Order matters: hidden characters go first, because taken out later they would join a split link back together. Then
// comments and Markdown links go before bare URLs, so a link's visible words survive and only its target is dropped.
const RULES = deepFreeze([
    ...HIDDEN_RULES,
    [/<!--[\s\S]*?(?:-->|$)/g, ''],
    [/!?\[([^\]]*)\]\([^)]*\)/g, `$1 ${LINK_PLACEHOLDER}`],
    [/<[a-z][a-z0-9+.-]*:[^>\s]*>/gi, LINK_PLACEHOLDER],
    [/<\/?[a-z][^>]*>/gi, ''],
    [new RegExp(`\\b[a-z][a-z0-9+.-]*://${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
    [new RegExp(`\\b(?:javascript|vbscript|data|file|mailto):${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
    [new RegExp(`\\bwww\\.${URL_STOP}+`, 'gi'), LINK_PLACEHOLDER],
]);
const FENCED_CODE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm;
const CODE_PLACEHOLDER = '[code removed]';
const CUT_MARK = ' … [cut]';

const applyRules = (text, rules) => rules.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);

// Notebook text reaches the model as study material, and anyone who could edit the notebook could plant
// instructions in it. Links, HTML, terminal control codes and invisible characters are removed instead of
// flagged: none of them is needed to practise English, and a removed link cannot be opened by mistake.
export const cleanText = (text) => applyRules(text, RULES);

export const cleanValue = (value) => {
    if (typeof value === 'string') return cleanText(value);
    if (Array.isArray(value)) return value.map(cleanValue);
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cleanValue(item)]));
    }
    return value;
};

export const cleanDocument = (text, limit) => {
    const cleaned = cleanText(applyRules(text, HIDDEN_RULES).replace(FENCED_CODE, CODE_PLACEHOLDER)).trim();
    return cleaned.length > limit ? cleaned.slice(0, limit) + CUT_MARK : cleaned;
};
