import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { deepFreeze } from '../lib/deepFreeze.mjs';

export const ACTION_KINDS = deepFreeze({
    shell: 'shell',
    read: 'read',
    write: 'write',
    search: 'search',
    fetch: 'fetch',
    mcp: 'mcp',
    delegate: 'delegate',
    talk: 'talk',
    unknown: 'unknown',
});

const SCRIPT_NAMES = deepFreeze(['cards.mjs', 'progress.mjs']);
// english-at-work reads the learner's own commit or PR text; only these exact read-only forms are let through.
const FIXED_COMMANDS = deepFreeze(['git log -1 --format=%B', 'gh pr view --json title,body']);
// The path lists the characters it accepts instead of the ones it refuses: PowerShell also ends a string at a curly
// quote, so a list of refused characters is easy to leave incomplete. Words are split by spaces and tabs only, because
// a line break starts a second command. The one `$` let through is a leading `$HOME/`, which bash and PowerShell
// both expand to the home folder: skills for agents without a plugin-root variable reach the app copy that way, and
// the guard expands it the same way before comparing paths.
const SCRIPT_COMMAND = /^node[ \t]+"((?:\$HOME[\\/])?[\p{L}\p{M}\p{N} _.,:\\/()'~@+&=#-]+)"(?:[ \t]+[A-Za-z0-9=#._-]+)*$/u;
const HOME_PREFIX = /^\$HOME(?=[\\/])/;

const allow = () => ({ allowed: true, reason: '' });
const deny = (reason) => ({ allowed: false, reason });

const resolveRealPath = (path) => {
    const absolute = resolve(path);
    if (existsSync(absolute)) return realpathSync.native(absolute);
    const parent = dirname(absolute);
    if (parent === absolute) return absolute;
    return join(resolveRealPath(parent), basename(absolute));
};

const checkIsInside = (path, folder) => {
    const fromFolder = relative(folder, path);
    return fromFolder === '' || (!fromFolder.startsWith('..') && !isAbsolute(fromFolder));
};

// The notebook is read and written only by the scripts, which clean what they hand over. With no file access
// there, an agent cannot be steered into planting text in profile.md, CLAUDE.md or .claude/ for later sessions,
// and Claude Code never loads the notebook's CLAUDE.md, which no hook would see.
export const buildScope = ({ pluginRoot, inputFolder }) =>
    deepFreeze({
        scripts: SCRIPT_NAMES.map((name) => join(resolveRealPath(pluginRoot), 'scripts', name)),
        fileFolders: [resolveRealPath(inputFolder)],
    });

const checkIsAllowedScript = (scriptPath, scope) => {
    const script = resolveRealPath(scriptPath.replace(HOME_PREFIX, () => homedir()));
    return scope.scripts.some((allowed) => relative(allowed, script) === '');
};

export const checkIsScriptCommand = (command, scope) => {
    const match = SCRIPT_COMMAND.exec(String(command ?? '').trim());
    return Boolean(match) && checkIsAllowedScript(match[1], scope);
};

const judgeShell = ({ command = '' }, scope) => {
    if (FIXED_COMMANDS.includes(command.trim())) return allow();
    if (checkIsScriptCommand(command, scope)) return allow();
    return deny('Only the learning-coach scripts, with plain words after them, may run during a learning session.');
};

const findOutsidePath = (paths, folders) =>
    paths.map(resolveRealPath).find((path) => !folders.some((folder) => checkIsInside(path, folder)));

const judgePaths = ({ paths = [] }, folders, verb) => {
    if (paths.length === 0) return deny(`No path given to ${verb}.`);
    const outside = findOutsidePath(paths, folders);
    if (outside === undefined) return allow();
    return deny(`Cannot ${verb} ${outside} during a learning session: only the input folder. The scripts handle the notebook.`);
};

const JUDGES = deepFreeze({
    [ACTION_KINDS.shell]: judgeShell,
    [ACTION_KINDS.read]: (action, scope) => judgePaths(action, scope.fileFolders, 'read'),
    [ACTION_KINDS.write]: (action, scope) => judgePaths(action, scope.fileFolders, 'write'),
    [ACTION_KINDS.search]: () => deny('No file search during a learning session: the scripts report every path a skill needs.'),
    [ACTION_KINDS.talk]: allow,
    [ACTION_KINDS.fetch]: () => deny('No network access during a learning session.'),
    [ACTION_KINDS.mcp]: () => deny('No MCP tools during a learning session.'),
    [ACTION_KINDS.delegate]: () => deny('No sub-agents during a learning session.'),
});

export const judgeAction = (action, scope) => {
    if (!Object.hasOwn(JUDGES, action.kind)) {
        return deny(`The tool "${action.tool ?? 'unknown'}" is not allowed during a learning session.`);
    }
    return JUDGES[action.kind](action, scope);
};
