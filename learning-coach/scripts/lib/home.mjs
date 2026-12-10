import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const HOME_ENV = 'LEARNING_COACH_HOME';
const HOME_FOLDER = '.learning-coach';
const BOM = String.fromCodePoint(0xfeff);

// The agent may write only in `input/`. The app copy and the config sit beside it, never inside it, so an agent
// steered by planted text cannot rewrite the scripts it is allowed to run or point them at another notebook.
export const getCoachHome = () => resolve(process.env[HOME_ENV] || join(homedir(), HOME_FOLDER));

export const getInputFolder = () => join(getCoachHome(), 'input');

export const getAppFolder = () => join(getCoachHome(), 'app');

export const getConfigPath = () => join(getCoachHome(), 'config.json');

export const readConfig = () => {
    const path = getConfigPath();
    if (!existsSync(path)) return {};
    const text = readFileSync(path, 'utf8');
    try {
        return JSON.parse(text.startsWith(BOM) ? text.slice(BOM.length) : text);
    } catch (error) {
        throw new Error(`The config file is not valid JSON (${error.message}): ${path}`);
    }
};
