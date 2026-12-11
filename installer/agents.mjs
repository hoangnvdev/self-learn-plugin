import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { deepFreeze } from '../learning-coach/scripts/lib/deepFreeze.mjs';

export const REPOSITORY = 'hoangnvdev/self-learn-plugin';
export const MARKETPLACE = 'self-learn';
export const PLUGIN = 'learning-coach';
const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`;

// The whole source must match: a fork or another host can hold this repository's name inside a longer one.
const OWN_SOURCE = new RegExp(`^(?:GitHub: |https://github\\.com/|ssh://git@github\\.com/|git@github\\.com:)?${REPOSITORY}(?:\\.git)?/?$`, 'i');

const checkIsOwnMarketplace = ({ repo, url, source, marketplaceSource }) =>
    [repo, url, source, marketplaceSource?.source].some((value) => typeof value === 'string' && OWN_SOURCE.test(value));

const getAgentHome = (variable, folder) => resolve(process.env[variable] || join(homedir(), folder));

const findVersionedPlugin = (home, version) => join(home, 'plugins', 'cache', MARKETPLACE, PLUGIN, version);

export const AGENTS = deepFreeze({
    claude: {
        label: 'Claude Code',
        command: 'claude',
        refreshArgs: ['plugin', 'marketplace', 'update', MARKETPLACE],
        // `install` leaves an installed plugin at its old version, so `update` always follows it.
        installSteps: [['plugin', 'install', PLUGIN_ID], ['plugin', 'update', PLUGIN_ID]],
        readMarketplaces: (output) => output,
        readPlugins: (output) => output.map(({ id, version }) => ({ id, version })),
        findPluginFolder: (version) => findVersionedPlugin(getAgentHome('CLAUDE_CONFIG_DIR', '.claude'), version),
        setupArgs: [],
        startCommand: `/${PLUGIN}:daily`,
        note: null,
    },
    codex: {
        label: 'Codex CLI',
        command: 'codex',
        refreshArgs: ['plugin', 'marketplace', 'upgrade', MARKETPLACE],
        installSteps: [['plugin', 'add', PLUGIN_ID]],
        readMarketplaces: (output) => output.marketplaces,
        readPlugins: (output) => output.installed.map(({ pluginId, version }) => ({ id: pluginId, version })),
        findPluginFolder: (version) => findVersionedPlugin(getAgentHome('CODEX_HOME', '.codex'), version),
        setupArgs: ['--agent', 'codex'],
        startCommand: `$${PLUGIN}:daily`,
        note: 'Run /hooks once in Codex and trust "Learning session guard". Start Codex in a folder you trust, or it asks before it saves.',
    },
    copilot: {
        label: 'GitHub Copilot CLI',
        command: 'copilot',
        refreshArgs: ['plugin', 'marketplace', 'update', MARKETPLACE],
        installSteps: [['plugin', 'install', PLUGIN_ID], ['plugin', 'update', PLUGIN_ID]],
        readMarketplaces: (output) => output,
        readPlugins: (output) => output.map(({ name, marketplace, version }) => ({ id: `${name}@${marketplace}`, version })),
        findPluginFolder: () => join(getAgentHome('COPILOT_HOME', '.copilot'), 'installed-plugins', MARKETPLACE, PLUGIN),
        setupArgs: ['--agent', 'copilot'],
        startCommand: `/${PLUGIN}:daily`,
        note: 'Copilot is only partly tested. Please report problems on GitHub.',
    },
});

const runStep = (agent, args, run) => {
    const { isSuccess, output, errorText } = run(agent.command, args);
    if (!isSuccess) throw new Error(`"${agent.command} ${args.join(' ')}" failed:\n${errorText || output}`);
    return output;
};

const readJsonStep = (agent, args, run) => {
    const output = runStep(agent, args, run);
    try {
        return JSON.parse(output);
    } catch {
        throw new Error(`"${agent.command} ${args.join(' ')}" did not return JSON. Update ${agent.label}, then try again.`);
    }
};

const prepareMarketplace = (agent, run) => {
    const marketplaces = agent.readMarketplaces(readJsonStep(agent, ['plugin', 'marketplace', 'list', '--json'], run));
    const existing = marketplaces.find(({ name }) => name === MARKETPLACE);
    if (!existing) {
        runStep(agent, ['plugin', 'marketplace', 'add', REPOSITORY], run);
        return;
    }
    // Another source under this name may be someone else's plugin or a developer's local folder, so it is never replaced.
    if (!checkIsOwnMarketplace(existing)) {
        throw new Error(`A marketplace named "${MARKETPLACE}" is already there from another source, so nothing was changed. Remove it first with: ${agent.command} plugin marketplace remove ${MARKETPLACE}`);
    }
    runStep(agent, agent.refreshArgs, run);
};

export const installPlugin = (agent, run) => {
    prepareMarketplace(agent, run);
    agent.installSteps.forEach((args) => runStep(agent, args, run));
    const plugins = agent.readPlugins(readJsonStep(agent, ['plugin', 'list', '--json'], run));
    const installed = plugins.find(({ id }) => id === PLUGIN_ID);
    if (!installed) throw new Error(`${agent.label} does not list ${PLUGIN_ID} after the install.`);
    return { version: installed.version, setupScript: join(agent.findPluginFolder(installed.version), 'scripts', 'setup.mjs') };
};

export const findAgents = (run) =>
    Object.keys(AGENTS).filter((name) => run(AGENTS[name].command, ['--version']).isSuccess);
