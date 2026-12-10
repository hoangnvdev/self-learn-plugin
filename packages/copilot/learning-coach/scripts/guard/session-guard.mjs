import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getAppFolder } from '../lib/home.mjs';
import { getInputPath } from '../lib/input.mjs';
import { buildScope, judgeAction } from './core.mjs';
import { checkIsSessionGuarded, checkStartsLearningSession, guardSession } from './session.mjs';

export const NEW_SESSION_HINT = ' The guard stays on for the rest of this session; ask the learner to start a new session before other work.';

const buildAppScope = () => buildScope({ pluginRoot: getAppFolder(), inputFolder: dirname(getInputPath()) });

// These hooks run on every tool call of every session, unlike Claude's, which a skill turns on. So a guard that
// fails outside a learning session lets the call through, and only a guarded session fails closed.
export const runSessionGuard = ({ translateCall, readSessionId, formatDenial, reportFailure }) => {
    let isGuarded = false;
    try {
        const call = JSON.parse(readFileSync(0, 'utf8'));
        const sessionId = readSessionId(call);
        isGuarded = checkIsSessionGuarded(sessionId);
        const scope = buildAppScope();
        const action = translateCall(call);
        if (!isGuarded) {
            if (checkStartsLearningSession(action, call, scope)) guardSession(sessionId);
            return;
        }
        const verdict = judgeAction(action, scope);
        if (!verdict.allowed) process.stdout.write(JSON.stringify(formatDenial(verdict.reason + NEW_SESSION_HINT)));
    } catch (error) {
        if (isGuarded) reportFailure(`Learning session guard failed, so the call is blocked: ${error.message}`);
    }
};
