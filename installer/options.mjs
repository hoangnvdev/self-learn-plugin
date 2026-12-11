import { AGENTS } from './agents.mjs';

export const USAGE = `Usage: npx learning-coach [--agent claude|codex|copilot]... [--notebook <folder>] [--yes]

Installs or updates the learning-coach plugin, then runs its setup.

  --agent      set up this agent; repeat it for more than one
  --notebook   folder for your notebook (default: the one you use now, or ~/learning-notebook)
  --yes        set up every agent found, without asking
  --help       show this text`;

const readValue = (args, index) => {
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`${args[index]} needs a value.\n\n${USAGE}`);
    return value;
};

export const parseOptions = (args) => {
    const options = { agents: [], notebook: null, isYes: false, isHelp: false };
    for (let index = 0; index < args.length; index += 1) {
        const name = args[index];
        if (name === '--yes') options.isYes = true;
        else if (name === '--help') options.isHelp = true;
        else if (name === '--notebook') options.notebook = readValue(args, index++);
        else if (name === '--agent') {
            const agent = readValue(args, index++);
            if (!Object.hasOwn(AGENTS, agent)) throw new Error(`Unknown agent "${agent}".\n\n${USAGE}`);
            if (!options.agents.includes(agent)) options.agents.push(agent);
        } else throw new Error(`Unknown option "${name}".\n\n${USAGE}`);
    }
    return options;
};

// Returns null for an answer that is not understood, so the caller asks again instead of guessing.
export const parseChoice = (answer, found) => {
    const words = answer.split(/[\s,]+/).filter(Boolean);
    if (words.length === 0) return found;
    const positions = words.map((word) => (/^\d+$/.test(word) ? Number(word) - 1 : -1));
    if (positions.some((position) => !(position in found))) return null;
    return [...new Set(positions)].map((position) => found[position]);
};
