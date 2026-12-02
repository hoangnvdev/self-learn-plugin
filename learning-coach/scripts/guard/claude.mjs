import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepFreeze } from '../lib/deepFreeze.mjs';
import { getInputPath } from '../lib/input.mjs';
import { ACTION_KINDS, buildScope, judgeAction } from './core.mjs';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MCP_PREFIX = 'mcp__';
const BLOCK_EXIT_CODE = 2;
const CLEAR_HINT = ' The guard stays on until /clear; ask the learner to run /clear before other work.';

const TOOL_KINDS = deepFreeze({
    Bash: ACTION_KINDS.shell,
    PowerShell: ACTION_KINDS.shell,
    Read: ACTION_KINDS.read,
    Glob: ACTION_KINDS.read,
    Grep: ACTION_KINDS.read,
    Write: ACTION_KINDS.write,
    Edit: ACTION_KINDS.write,
    MultiEdit: ACTION_KINDS.write,
    NotebookEdit: ACTION_KINDS.write,
    WebFetch: ACTION_KINDS.fetch,
    WebSearch: ACTION_KINDS.fetch,
    Agent: ACTION_KINDS.delegate,
    Task: ACTION_KINDS.delegate,
    AskUserQuestion: ACTION_KINDS.talk,
    TodoWrite: ACTION_KINDS.talk,
    Skill: ACTION_KINDS.talk,
    ToolSearch: ACTION_KINDS.talk,
});

const findKind = (tool) => {
    if (tool.startsWith(MCP_PREFIX)) return ACTION_KINDS.mcp;
    return Object.hasOwn(TOOL_KINDS, tool) ? TOOL_KINDS[tool] : ACTION_KINDS.unknown;
};

const findPaths = (kind, input, cwd) => {
    const path = input.file_path ?? input.notebook_path ?? input.path;
    if (path) return [resolve(cwd, path)];
    return kind === ACTION_KINDS.read ? [cwd] : [];
};

const translateCall = ({ tool_name: tool = '', tool_input: input = {}, cwd = process.cwd() }) => {
    const kind = findKind(tool);
    return { kind, tool, command: input.command, paths: findPaths(kind, input, cwd) };
};

const buildDenial = (reason) => ({
    hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason + CLEAR_HINT,
    },
});

const runGuard = () => {
    const call = JSON.parse(readFileSync(0, 'utf8'));
    const scope = buildScope({
        pluginRoot: PLUGIN_ROOT,
        inputFolder: dirname(getInputPath()),
    });
    const verdict = judgeAction(translateCall(call), scope);
    if (!verdict.allowed) process.stdout.write(JSON.stringify(buildDenial(verdict.reason)));
};

try {
    runGuard();
} catch (error) {
    process.stderr.write(`Learning session guard failed, so the call is blocked: ${error.message}`);
    process.exitCode = BLOCK_EXIT_CODE;
}
