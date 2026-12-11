import { resolve } from 'node:path';
import { deepFreeze } from '../lib/deepFreeze.mjs';
import { ACTION_KINDS } from './core.mjs';

const MCP_PREFIX = 'mcp__';

// One table for Claude Code, GitHub Copilot and VS Code: the last two send Claude's names to `PreToolUse` hooks.
// A Copilot tool with no Claude match keeps its own name: `skill` and `report_intent` are let through, because a
// second skill could not start without them, and any other is denied as unknown during a session.
const TOOL_KINDS = deepFreeze({
    Bash: ACTION_KINDS.shell,
    PowerShell: ACTION_KINDS.shell,
    Read: ACTION_KINDS.read,
    Glob: ACTION_KINDS.search,
    Grep: ACTION_KINDS.search,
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
    skill: ACTION_KINDS.talk,
    report_intent: ACTION_KINDS.talk,
});

const PATH_KEY_PATTERN = /(?:paths?|uris?|^files?)$/i;
// A patch names its own files, so a path beside it proves nothing about what is written.
const PATCH_KEYS = deepFreeze(['patch', 'input']);

const findKind = (tool) => {
    if (tool.startsWith(MCP_PREFIX)) return ACTION_KINDS.mcp;
    return Object.hasOwn(TOOL_KINDS, tool) ? TOOL_KINDS[tool] : ACTION_KINDS.unknown;
};

// Every path in the call is judged, because the guard cannot know which one the tool will use. A call it cannot read
// in full gives no paths, which the guard denies.
const findPaths = (input, cwd) => {
    if (PATCH_KEYS.some((key) => Object.hasOwn(input, key))) return [];
    const values = Object.entries(input)
        .filter(([key]) => PATH_KEY_PATTERN.test(key))
        .flatMap(([, value]) => value)
        .filter((value) => value !== '' && value !== null && value !== undefined);
    return values.every((value) => typeof value === 'string') ? values.map((value) => resolve(cwd, value)) : [];
};

// Copilot may hand over the arguments as a JSON string rather than an object.
const readToolInput = (input) => {
    if (typeof input !== 'string') return input ?? {};
    try {
        return JSON.parse(input);
    } catch {
        return {};
    }
};

export const translateClaudeCall = ({ tool_name: tool = '', tool_input: rawInput, cwd = process.cwd() }) => {
    const input = readToolInput(rawInput);
    const kind = findKind(tool);
    return { kind, tool, command: input.command, paths: findPaths(input, cwd) };
};
