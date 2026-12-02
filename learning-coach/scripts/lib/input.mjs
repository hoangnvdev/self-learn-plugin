import { existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { cleanValue } from './clean.mjs';
import { readText } from './notebook.mjs';

const INPUT_ENV = 'LEARNING_COACH_INPUT';

// Learner text arrives in a file, never in command arguments: a shell expands `$(…)` and backticks inside
// quoted arguments before the script starts, so no check in here could stop it. Any agent that can write a
// file can use this; the path sits in the home folder so one allow rule fits every learner's notebook.
export const getInputPath = () => resolve(process.env[INPUT_ENV] || join(homedir(), '.learning-coach', 'input.json'));

export const checkIsPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const parseInput = (path) => {
    try {
        return JSON.parse(readText(path));
    } catch (error) {
        throw new Error(`The input file is not valid JSON (${error.message}).`);
    }
};

const checkInputShape = (input, purpose, allowedKeys) => {
    if (!checkIsPlainObject(input)) throw new Error('The input file must hold one JSON object.');
    if (input.for !== purpose) {
        throw new Error(`The input file is for "${input.for}", not "${purpose}". Write it again for this command.`);
    }
    const unknownKeys = Object.keys(input).filter((key) => key !== 'for' && !allowedKeys.includes(key));
    if (unknownKeys.length > 0) throw new Error(`Unknown key in the input file: ${unknownKeys.join(', ')}.`);
};

// Removed whether or not it is valid, so a leftover can never be read by a later command.
export const takeInput = (purpose, allowedKeys) => {
    const path = getInputPath();
    if (!existsSync(path)) throw new Error(`No input file. Write ${path} first. Nothing was saved.`);
    try {
        const input = parseInput(path);
        checkInputShape(input, purpose, allowedKeys);
        return cleanValue(input);
    } catch (error) {
        throw new Error(`${error.message} Nothing was saved. The file was removed.`);
    } finally {
        rmSync(path, { force: true });
    }
};

export const readLines = (value, name) => {
    if (typeof value === 'string') return value;
    if (Array.isArray(value) && value.every((line) => typeof line === 'string')) return value.join('\n');
    throw new Error(`"${name}" must be text or a list of text lines.`);
};
