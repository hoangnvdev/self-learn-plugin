import { basename, resolve } from 'node:path';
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
const PATCH_PATH_PATTERN = /^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)\s*$/gm;

const readToolInput = (input) => {
    if (typeof input !== 'string') return input ?? {};
    try {
        return JSON.parse(input);
    } catch {
        return { command: input };
    }
};

const checkIsShellProgram = (program) => SHELL_PROGRAMS.includes(basename(String(program)).toLowerCase().replace(/\.exe$/, ''));

// An argument list runs without a shell, so `node <script> <words>` is rebuilt in the quoted form the guard
// checks; a shell wrapper (`bash -lc "…"`, `powershell -Command "…"`) is judged by the script it runs.
const readCommand = (input) => {
    const command = input.command ?? input.cmd ?? '';
    if (!Array.isArray(command)) return String(command);
    if (command.length >= 3 && checkIsShellProgram(command[0])) return String(command.at(-1));
    const [program, script, ...words] = command.map(String);
    return script === undefined ? program ?? '' : [program, `"${script}"`, ...words].join(' ');
};

const readPatchPaths = (input, cwd) => {
    const patch = String(input.command ?? input.patch ?? input.input ?? '');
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
