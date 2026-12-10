import { deepFreeze } from '../lib/deepFreeze.mjs';
import { translateClaudeCall } from './claude-tools.mjs';
import { runSessionGuard } from './session-guard.mjs';

const BLOCK_EXIT_CODE = 1;

// From GitHub's hooks reference: the names Copilot maps to Claude's when it sends the `PreToolUse` shape. The
// table also covers a camelCase `preToolUse` payload, which carries the runtime names.
const RUNTIME_TO_CLAUDE = deepFreeze({
    bash: 'Bash',
    powershell: 'PowerShell',
    view: 'Read',
    create: 'Write',
    edit: 'Edit',
    str_replace_editor: 'Edit',
    apply_patch: 'Edit',
    grep: 'Grep',
    rg: 'Grep',
    glob: 'Glob',
    web_fetch: 'WebFetch',
    web_search: 'WebSearch',
    ask_user: 'AskUserQuestion',
    update_todo: 'TodoWrite',
    task: 'Agent',
});

const toClaudeName = (tool) => (Object.hasOwn(RUNTIME_TO_CLAUDE, tool) ? RUNTIME_TO_CLAUDE[tool] : tool);

const translateCopilotCall = (call) =>
    translateClaudeCall({
        tool_name: toClaudeName(String(call.tool_name ?? call.toolName ?? '')),
        tool_input: call.tool_input ?? call.toolArgs,
        cwd: call.cwd,
    });

runSessionGuard({
    translateCall: translateCopilotCall,
    readSessionId: (call) => call.session_id ?? call.sessionId,
    formatDenial: (reason) => ({ permissionDecision: 'deny', permissionDecisionReason: reason }),
    reportFailure: (message) => {
        process.stderr.write(message);
        process.exitCode = BLOCK_EXIT_CODE;
    },
});
