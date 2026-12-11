import { basename, isAbsolute, resolve } from 'node:path';
import { deepFreeze } from '../lib/deepFreeze.mjs';
import { ACTION_KINDS } from './core.mjs';
import { runSessionGuard } from './session-guard.mjs';

const BLOCK_EXIT_CODE = 2;
const MCP_PREFIX = 'mcp__';
const SHELL_TOOLS = deepFreeze(['Bash', 'exec_command', 'shell', 'local_shell']);
const PATCH_TOOLS = deepFreeze(['apply_patch', 'Edit', 'Write']);
const TALK_TOOLS = deepFreeze(['update_plan']);
const FETCH_TOOLS = deepFreeze(['web_search']);
const SHELL_PROGRAMS = deepFreeze(['bash', 'sh', 'zsh', 'powershell', 'pwsh', 'cmd']);
const RUN_FLAGS = deepFreeze(['-c', '-lc', '-command', '/c']);
const PLAIN_FLAGS = deepFreeze(['-l', '-noprofile', '-nologo', '-noninteractive']);
const COMMAND_KEYS = deepFreeze(['command', 'cmd']);
const PATCH_KEYS = deepFreeze(['command', 'patch', 'input']);
const UNREADABLE_COMMAND = '';
// Codex trims a line before it looks for a file header, so an indented header counts too.
const PATCH_PATH_PATTERN = /^[^\S\n]*\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)\s*$/gm;

const readToolInput = (input) => {
    if (typeof input !== 'string') return input ?? {};
    try {
        return JSON.parse(input);
    } catch {
        return { command: input };
    }
};

const checkIsShellProgram = (program) => SHELL_PROGRAMS.includes(basename(program).toLowerCase().replace(/\.exe$/, ''));

const checkIsTrustedProgram = (program) => program === basename(program) || isAbsolute(program);

// Only `<shell> [plain flags] <run flag> <script>` is read: with anything after the script, or a second run flag, the
// last item is not the code that runs.
const readShellScript = ([program, ...rest]) => {
    const script = rest.at(-1);
    const flags = rest.slice(0, -1).map((flag) => flag.toLowerCase());
    const isReadable = checkIsTrustedProgram(program) && RUN_FLAGS.includes(flags.at(-1)) && flags.slice(0, -1).every((flag) => PLAIN_FLAGS.includes(flag));
    return isReadable ? script : UNREADABLE_COMMAND;
};

// An argument list runs without a shell, so `node <script> <words>` is rebuilt in the quoted form the guard
// checks; a shell wrapper (`bash -lc "…"`, `powershell -Command "…"`) is judged by the script it runs. Without a shell
// nothing expands `$HOME`, so there it would name a folder inside the project.
const readCommand = (input) => {
    const commands = COMMAND_KEYS.map((key) => input[key]).filter((value) => value !== undefined && value !== null);
    if (commands.length !== 1) return UNREADABLE_COMMAND;
    const [command] = commands;
    if (!Array.isArray(command)) return String(command);
    const [program = '', script, ...words] = command.map(String);
    if (checkIsShellProgram(program)) return readShellScript([program, script ?? '', ...words]);
    if (script === undefined) return program;
    return script.startsWith('$') ? UNREADABLE_COMMAND : [program, `"${script}"`, ...words].join(' ');
};

const readPatchPaths = (input, cwd) => {
    const patch = PATCH_KEYS.flatMap((key) => input[key] ?? []).join('\n');
    return [...patch.matchAll(PATCH_PATH_PATTERN)].map((match) => resolve(cwd, match[1]));
};

const translateCodexCall = ({ tool_name: tool = '', tool_input: rawInput, cwd = process.cwd() }) => {
    const input = readToolInput(rawInput);
    if (tool.startsWith(MCP_PREFIX)) return { kind: ACTION_KINDS.mcp, tool };
    if (SHELL_TOOLS.includes(tool)) return { kind: ACTION_KINDS.shell, tool, command: readCommand(input) };
    if (PATCH_TOOLS.includes(tool)) return { kind: ACTION_KINDS.write, tool, paths: readPatchPaths(input, cwd) };
    if (TALK_TOOLS.includes(tool)) return { kind: ACTION_KINDS.talk, tool };
    if (FETCH_TOOLS.includes(tool)) return { kind: ACTION_KINDS.fetch, tool };
    return { kind: ACTION_KINDS.unknown, tool };
};

const formatDenial = (reason) => ({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
});

const reportFailure = (message) => {
    process.stdout.write(JSON.stringify(formatDenial(message)));
    process.stderr.write(message);
    process.exitCode = BLOCK_EXIT_CODE;
};

runSessionGuard({
    translateCall: translateCodexCall,
    readSessionId: (call) => call.session_id,
    formatDenial,
    reportFailure,
});
