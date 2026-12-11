import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCoachHome } from '../lib/home.mjs';
import { ACTION_KINDS, checkIsScriptCommand } from './core.mjs';

const MARKER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MARKER_NAME_LENGTH = 32;
const MISSING_SESSION_ID = 'no-session-id';
// A call that names a learning-coach skill file (an agent reading the skill with a tool) turns the guard on before
// the first script call, so the window in which a skill runs unguarded is as small as the agent allows.
const SKILL_FILE_PATTERN = /learning-coach[\\/].*skills[\\/]+[a-z-]+[\\/]+SKILL\.md/i;

// Wider than what the guard allows: a script call it would refuse, such as one with a second command after it, must
// still turn the guard on, or that call would start a session that stays unguarded.
const SCRIPT_CALL_PATTERN = /\bnode\b.*\bapp[\\/]+scripts[\\/]+(?:cards|progress)\.mjs/i;

const getMarkerFolder = () => join(getCoachHome(), 'guard', 'sessions');

// Hashed so a session id from the agent can never form a path of its own.
const getMarkerPath = (sessionId) => {
    const digest = createHash('sha256').update(String(sessionId || MISSING_SESSION_ID)).digest('hex');
    return join(getMarkerFolder(), digest.slice(0, MARKER_NAME_LENGTH));
};

export const checkIsSessionGuarded = (sessionId) => existsSync(getMarkerPath(sessionId));

const removeOldMarkers = (now) => {
    const folder = getMarkerFolder();
    readdirSync(folder)
        .map((name) => join(folder, name))
        .filter((path) => now - (statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? now) > MARKER_MAX_AGE_MS)
        .forEach((path) => rmSync(path, { force: true }));
};

export const guardSession = (sessionId, now = Date.now()) => {
    mkdirSync(getMarkerFolder(), { recursive: true });
    writeFileSync(getMarkerPath(sessionId), new Date(now).toISOString());
    removeOldMarkers(now);
};

export const checkCallsScript = (action, rawCall, scope) =>
    action.kind === ACTION_KINDS.shell && (checkIsScriptCommand(action.command, scope) || SCRIPT_CALL_PATTERN.test(JSON.stringify(rawCall)));

export const checkNamesSkillFile = (rawCall) => SKILL_FILE_PATTERN.test(JSON.stringify(rawCall));
