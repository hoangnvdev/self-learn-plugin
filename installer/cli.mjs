#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { AGENTS, findAgents, installPlugin } from './agents.mjs';
import { parseChoice, parseOptions, USAGE } from './options.mjs';

const COMMAND_TIMEOUT_MS = 5 * 60 * 1000;
const IS_WINDOWS = process.platform === 'win32';

// npm installs agents on Windows as .cmd files, which Node starts only through a shell. That is safe here because
// every command and argument is a fixed word from this package; the learner's input never reaches this function.
// Run from the home folder: cmd.exe looks in the current folder first, where a project could hold a fake `codex.cmd`.
const runAgent = (command, args) => {
    const options = { cwd: homedir(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT_MS };
    const result = IS_WINDOWS
        ? spawnSync([command, ...args].join(' '), { ...options, shell: true })
        : spawnSync(command, args, options);
    return {
        isSuccess: result.status === 0,
        output: (result.stdout ?? '').trim(),
        errorText: (result.stderr ?? '').trim() || (result.error?.message ?? ''),
    };
};

const askForAgents = async (found) => {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
        console.log('Found:');
        found.forEach((name, index) => console.log(`  ${index + 1}. ${AGENTS[name].label}`));
        console.log('\nFor each agent you choose, this installs the plugin. It also creates a notebook on this computer if you have none.');
        console.log('In Codex and Copilot it adds a guard hook; in Codex it also lets sessions write to the notebook.\n');
        for (;;) {
            const chosen = parseChoice(await prompt.question('Set up which? Enter for all, or numbers such as "1 2" (Ctrl+C to stop): '), found);
            if (chosen) return chosen;
            console.log(`Please type numbers from 1 to ${found.length}.`);
        }
    } finally {
        prompt.close();
    }
};

const chooseAgents = async (options) => {
    const found = findAgents(runAgent);
    const missing = options.agents.filter((name) => !found.includes(name));
    if (missing.length > 0) throw new Error(`Not found on this computer: ${missing.map((name) => AGENTS[name].label).join(', ')}.`);
    if (options.agents.length > 0) return options.agents;
    if (found.length === 0) throw new Error('No supported agent found. Install Claude Code, Codex CLI or GitHub Copilot CLI first.');
    if (options.isYes) return found;
    if (!process.stdin.isTTY) throw new Error(`Cannot ask here. Add --yes or --agent.\n\n${USAGE}`);
    return askForAgents(found);
};

const installAgent = (name) => {
    const agent = AGENTS[name];
    console.log(`\n${agent.label}: installing...`);
    try {
        const { version, setupScript } = installPlugin(agent, runAgent);
        console.log(`${agent.label}: learning-coach ${version} is installed.`);
        return { agent, setupScript };
    } catch (error) {
        console.error(`${agent.label}: not installed. ${error.message}`);
        return null;
    }
};

// Every package carries the same scripts, so one setup run covers all the agents.
const runSetup = (installed, notebook) => {
    const agentArgs = installed.flatMap(({ agent }) => agent.setupArgs);
    const notebookArgs = notebook ? ['--notebook', notebook] : [];
    const { status } = spawnSync(process.execPath, [installed[0].setupScript, ...notebookArgs, ...agentArgs], { stdio: 'inherit' });
    return status === 0;
};

const showNextSteps = (installed) => {
    console.log('\nTo start, open a new session in your agent and type:');
    installed.forEach(({ agent }) => {
        console.log(`- ${agent.label}: ${agent.startCommand}`);
        if (agent.note) console.log(`  ${agent.note}`);
    });
};

const runInstaller = async (args) => {
    const options = parseOptions(args);
    if (options.isHelp) {
        console.log(USAGE);
        return;
    }
    if (!runAgent('git', ['--version']).isSuccess) throw new Error('Git is needed. Install Git, then try again.');
    const names = await chooseAgents(options);
    const installed = names.map(installAgent).filter(Boolean);
    if (installed.length < names.length) process.exitCode = 1;
    if (installed.length === 0) return;
    console.log('\nSetup:');
    if (!runSetup(installed, options.notebook)) {
        throw new Error('The plugin is installed, but setup did not finish. Fix the problem above, then run this again.');
    }
    showNextSteps(installed);
};

try {
    await runInstaller(process.argv.slice(2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
