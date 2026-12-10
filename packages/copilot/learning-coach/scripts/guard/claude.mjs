import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getInputPath } from '../lib/input.mjs';
import { translateClaudeCall } from './claude-tools.mjs';
import { buildScope, judgeAction } from './core.mjs';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BLOCK_EXIT_CODE = 2;
const CLEAR_HINT = ' The guard stays on until /clear; ask the learner to run /clear before other work.';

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
    const verdict = judgeAction(translateClaudeCall(call), scope);
    if (!verdict.allowed) process.stdout.write(JSON.stringify(buildDenial(verdict.reason)));
};

try {
    runGuard();
} catch (error) {
    process.stderr.write(`Learning session guard failed, so the call is blocked: ${error.message}`);
    process.exitCode = BLOCK_EXIT_CODE;
}
