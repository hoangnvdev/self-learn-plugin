import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve } from 'node:path';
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

const checkIsLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

const resolveRealPath = (path) => {
    const absolute = resolve(path);
    if (existsSync(absolute)) return realpathSync.native(absolute);
    if (checkIsLink(absolute)) throw new Error(`${absolute} is a link to something missing, so the guard cannot tell where it leads.`);
    const parent = dirname(absolute);
    if (parent === absolute) return absolute;
    return join(resolveRealPath(parent), basename(absolute));
};

export const checkIsInside = (path, folder) => {
    const fromFolder = relative(folder, path);
    return fromFolder === '' || (!fromFolder.startsWith('..') && !isAbsolute(fromFolder));
};

const findRoot = (path) => parse(resolve(path)).root.toLowerCase();

// On Windows, looking up `//host/share/x` contacts that host and may sign in to it, so a path is looked up only when it
// starts at the same drive or share as the plugin or the input folder. Comparing with these, instead of refusing every
// network path, keeps lessons working for a learner whose home folder is on a network share.
const checkIsSafeToLookUp = (path, scope) => scope.roots.includes(findRoot(path));

// The notebook is read and written only by the scripts, which clean what they hand over. With no file access
// there, an agent cannot be steered into planting text in profile.md, CLAUDE.md or .claude/ for later sessions,
// and Claude Code never loads the notebook's CLAUDE.md, which no hook would see.
export const buildScope = ({ pluginRoot, inputFolder }) => {
    const realPluginRoot = resolveRealPath(pluginRoot);
    const realInputFolder = resolveRealPath(inputFolder);
    return deepFreeze({
        scripts: SCRIPT_NAMES.map((name) => join(realPluginRoot, 'scripts', name)),
        fileFolders: [realInputFolder],
        roots: [pluginRoot, inputFolder, realPluginRoot, realInputFolder].map(findRoot),
    });
};

const checkIsAllowedScript = (scriptPath, scope) => {
    const expandedPath = scriptPath.replace(HOME_PREFIX, () => homedir());
    if (!checkIsSafeToLookUp(expandedPath, scope)) return false;
    const script = resolveRealPath(expandedPath);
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

const checkIsAllowedFile = (path, scope) => {
    if (!checkIsSafeToLookUp(path, scope)) return false;
    const realPath = resolveRealPath(path);
    return scope.fileFolders.some((folder) => checkIsInside(realPath, folder));
};

const judgePaths = ({ paths = [] }, scope, verb) => {
    if (paths.length === 0) return deny(`No path given to ${verb}.`);
    const outside = paths.find((path) => !checkIsAllowedFile(path, scope));
    if (outside === undefined) return allow();
    return deny(`Cannot ${verb} ${outside} during a learning session: only the input folder. The scripts handle the notebook.`);
};

const JUDGES = deepFreeze({
    [ACTION_KINDS.shell]: judgeShell,
    [ACTION_KINDS.read]: (action, scope) => judgePaths(action, scope, 'read'),
    [ACTION_KINDS.write]: (action, scope) => judgePaths(action, scope, 'write'),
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
