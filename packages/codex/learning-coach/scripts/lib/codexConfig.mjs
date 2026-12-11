const BLOCK_START = '# learning-coach: start (written by setup.mjs)';
const BLOCK_END = '# learning-coach: end';
const SANDBOX_TABLE = 'sandbox_workspace_write';
const SANDBOX_TABLE_PATTERN = new RegExp(`^\\s*\\[?\\s*["']?${SANDBOX_TABLE}\\b`, 'm');
const TOML_STRING = '"(?:[^"\\\\]|\\\\.)*"';
const OWN_LINES_PATTERN = new RegExp(`^\\s*\\[${SANDBOX_TABLE}\\]\\s*writable_roots\\s*=\\s*\\[(?:${TOML_STRING}|[\\s,])*\\]`);

export const formatWritableRoots = (folders) => {
    const lines = folders.map((folder) => `  ${JSON.stringify(folder.replaceAll('\\', '/'))},`);
    return [`[${SANDBOX_TABLE}]`, 'writable_roots = [', ...lines, ']'].join('\n');
};

// Codex adds its own new settings just before the end marker, because that comment closes the file. Only the lines
// setup wrote are replaced, and whatever else is between the markers moves below them.
const replaceBlock = (text, block) => {
    const start = text.indexOf(BLOCK_START);
    const end = text.indexOf(BLOCK_END, start);
    if (start === -1 || end === -1) return null;
    const inside = text.slice(start + BLOCK_START.length, end);
    const ownLines = OWN_LINES_PATTERN.exec(inside);
    if (!ownLines) return null;
    const others = inside.slice(ownLines[0].length).trim();
    return text.slice(0, start) + block + (others && `\n\n${others}`) + text.slice(end + BLOCK_END.length);
};

// Returns null when the learner already has this table: TOML allows it only once, and merging it safely would need
// a TOML parser, which these dependency-free scripts do not have.
export const addWritableRoots = (text, folders) => {
    const block = [BLOCK_START, formatWritableRoots(folders), BLOCK_END].join('\n');
    const replaced = replaceBlock(text, block);
    if (replaced !== null) return replaced;
    if (SANDBOX_TABLE_PATTERN.test(text)) return null;
    const separator = text.trim() === '' ? '' : '\n\n';
    return `${text.trimEnd()}${separator}${block}\n`;
};
