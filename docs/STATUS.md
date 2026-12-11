# Usage and decisions

Last updated: 2026-12-11. [CONTEXT.md](CONTEXT.md) is the agreed design; this file records how to use and develop what is built, and where it differs. Progress is logged in `development-status/`, which is local and ignored by git.

## Use

| Command | Purpose |
|---|---|
| `/learning-coach:english-at-work <text>` | Correct work text, log it, create cards |
| `/learning-coach:spaced-review [number]` | Review due cards |
| `/learning-coach:daily [topic]` | 5 minutes: up to 3 cards, 1 idea, 1 drill |
| `/learning-coach:vocab [topic]` | Learn 3 new phrases from a work scenario; they become cards |
| `/learning-coach:recap [level]` | Write the missing progress briefs in `progress/`, then show one level: week (default), month, quarter or year |

The notebook is `LEARNING_NOTEBOOK` if set, then the path setup saved in `~/.learning-coach/config.json`, then `~/learning-notebook`. The card script needs Node.js and Git.

To turn the plugin off in a sensitive repo, put this in its `.claude/settings.local.json`:

```json
{ "enabledPlugins": { "learning-coach@self-learn": false } }
```

## Develop

A plugin installed from GitHub is a copy in `~/.claude/plugins/cache/self-learn/learning-coach/<version>/`, so it changes only with an update. With a marketplace added from a local folder, Claude Code 2.1.341 ran the skills straight from that folder (seen 2026-12-10), so edits there can take effect without one. To ship an edit, bump `version` in `plugin.json` and in the README, run `node tools/build.mjs`, run `claude plugin update learning-coach@self-learn`, then start a new session. Use `claude --plugin-dir ./learning-coach` to try an edit before that. Moving or renaming the folder breaks the marketplace.

Edit skills in `src/skills/`, never in `learning-coach/skills/`: those files are generated. `node tools/build.mjs` writes them; `--check` fails when they are out of date. Source frontmatter holds `name`, `description`, `argument-hint` and `scripts` (the scripts the skill may run); the body uses `{{SCRIPTS}}`, `{{SHELL_TOOL}}`, `{{ARGUMENTS}}` and `{{SKILL:<name>}}`, which the build fills in for each agent. The build also writes the Codex and Copilot packages in `packages/`, each with a copy of the scripts, and their marketplace files. It deletes any other file in `packages/`.

```bash
node tools/build.mjs --check
npm test
claude plugin validate ./learning-coach --strict
```

To uninstall:

```bash
claude plugin uninstall learning-coach@self-learn
claude plugin marketplace remove self-learn
```

## Decisions

| Decision | Reason |
|---|---|
| Plugin in `learning-coach/`, marketplace at the repo root | Matches `--plugin-dir ./learning-coach`; the marketplace file must be at the root of the repo people add |
| Local marketplace in phase 1, not phase 3 | A user-scope install needs one |
| Review ladder of 1, 3, 7, 14, 30, 60 days | Simple and predictable. `good` moves up, `hard` repeats, `again` returns to 1 day. `ease` is kept unused, so SM-2 remains possible |
| A script sets dates and edits cards, in reviews and when adding cards (`cards.mjs add`) | Models make mistakes with date arithmetic and JSON |
| Notebook format is inside `english-at-work/SKILL.md` | Reading a separate plugin file asked for permission and blocked logging |
| Daily load kept small: `cards.mjs add` lets at most 2 one-day cards fall on a date, `spaced-review` asks 5 by default, `english-at-work` adds 1 card per text, `vocab` teaches 3 phrases | The ladder brings every card back several times, so 2 new cards a day settle at about 6 reviews a day and batches land on one day (seen 2026-12-01) |
| `english-at-work` "Read aloud": `/` and `//` between thought groups, one focus word per group in `inline code` (coloured), `↗` on non-final groups and `↘` on final ones, no pause before a defining clause | Standard pronunciation teaching, checked 2026-12-01: Gilbert's prosody pyramid (*Clear Speech*), Baruch *Tools for Clear Speech*, Cruttenden on non-final rises, slash marking (ERIC ED397638). `\|` was misread as "I"; `__` looked too spacey |
| `daily` rotates five drill types, recorded as a `Drill:` field in its session entry | Keeps the drill varied |
| `vocab` is a new skill, not in CONTEXT.md; cards are added through `cards.mjs add` | The user asked for new vocabulary from scenarios on 2026-11-30; the script dates cards so the model does not write JSON |
| Progress briefs in `progress/`: week from its corrections, month from its weeks, quarter from its months, year from its quarters. `progress.mjs` finds missing ones, counts the numbers and saves; the model writes best, needs work, phrases and next focus. `daily` and `vocab` read the newest briefs and only the corrections after the last week, not `corrections/` | A year of corrections would be too much to read each session, and the old ones were never used (user, 2026-12-01). Counts by script so they are exact; a brief is saved only for a finished period and never rewritten |
| Weeks are days 1–7, 8–14, 15–21 and 22 to the end of each month, not Monday to Sunday | Every week sits inside one month, so each level rolls up into the next with no overlap |
| Cards keep `added` and a `history` of grades (`date`, `grade`, `interval`) | Needed to count reviews, `again` and cards that reached 30 days per period. Cards from before 0.4.0 have no history before their first review |
| `daily` records ideas in its session entry (`Idea:`), `vocab` its scenario (`Scenario:`) | Avoids repeats. Until 0.5.0 they lived in commit messages, read with `git log` |
| Notebook is local: every skill ends with `progress.mjs log`, which writes the entry and makes one local commit of `corrections/`, `sessions/`, `progress/` and `vocab/cards.json`. No skill pulls or pushes | The user wants the learning journey to stay local; publishing the notebook is the learner's choice (2026-12-01). One tested commit path replaces nine commit commands in the skills, which caused most notebook bugs |
| Keys `YYYY-MM-DD#cNN` (corrections) and `YYYY-MM-DD#sNN` (sessions), number padded to 2 digits; every entry has a `Summary:` line | The notebook should read like a document. Date first so keys group and filter by day (user, 2026-12-01). The script adds correction keys, because work text may hold quotes and backticks that cannot go through command arguments |
| Sensitive details become placeholders before logging | The notebook holds work text |
| Learner text reaches `progress.mjs log <kind>`, `progress.mjs save` and `cards.mjs add` only through a JSON input file (`~/.learning-coach/input/input.json` since 0.6.0, before that `~/.learning-coach/input.json`; or `LEARNING_COACH_INPUT`), written with the agent's file tool; arguments hold fixed words only. The file names its command in `"for"`, unknown keys are refused, and it is deleted after every read, valid or not. Skills allow `Edit(~/.learning-coach/**)` (0.5.1), narrowed to `Edit(~/.learning-coach/input/**)` in 0.6.0 | A shell expands `$(…)`, backticks and `$VAR` inside double-quoted arguments before Node starts. Tested 2026-12-02: `$(echo …)` in a quoted argument ran with no prompt under the skills' allow rule. A JSON heredoc is blocked by Claude Code's own checks; an MCP server was weighed and left for later. A home-folder path works for every learner's notebook and any agent that can write a file |
| `~/.learning-coach/` holds `input/` (the only folder an agent may write or read during a session), `app/` (script copy from `setup.mjs`, for agents other than Claude Code) and `config.json` (notebook path). `LEARNING_COACH_HOME` moves it all, for tests (0.6.0) | With the input file at the top, the guard and the allow rule covered the whole folder, so an agent could have rewritten the app scripts it may run, or the notebook path. Notebook path order: `LEARNING_NOTEBOOK`, then `config.json`, then the default. A config file was chosen over env var or `userConfig` because it works in every agent with no shell setup (departs from the two options in open question 3). The default became `~/learning-notebook` in 0.8.0 (user, 2026-12-10): it needs no `code` folder and does not carry the author's folder name |
| The Codex and Copilot packages carry a copy of the scripts (0.8.0); a missing notebook prints the full setup command, and Codex and Copilot skills name theirs | Someone who installs from GitHub has no clone, so no `setup.mjs`, and a relative path fails outside the repo (user, 2026-12-10). Requiring a clone and running through `npx` were the alternatives. Install, setup and update checked 2026-12-10 in all three agents with temporary home folders and GitHub's address redirected to a local copy |
| MIT License (`LICENSE`, and `license` in each plugin manifest) | Teammates and others may use and change the plugin freely (user, 2026-12-10) |
| `npx` installer in `installer/`, with its own version in the root `package.json` (2026-12-11) | The user wants an install as easy as an npm package. It calls each agent's plugin commands and then `setup.mjs`, so the plugin has one source and npm only delivers the installer. It never replaces a marketplace named `self-learn` from another source. Commands run from the home folder, because on Windows `cmd.exe` looks in the current folder first. Not published to npm yet |
| Author and owner stay `hoangnvdev` | It matches the public GitHub account, so teammates know who to ask (user, 2026-12-10) |
| Codex and Copilot guards (0.6.1): one user-level hook per agent, installed by `setup.mjs --agent`, that guards a session from its first learning-coach script call or skill-file mention (marker per hashed session id in `~/.learning-coach/guard/sessions/`, 7-day cleanup). Outside a guarded session a failing guard allows; inside, Copilot blocks (exit 1) and Codex is asked to block (deny JSON + exit 2). Copilot uses Claude's tool table (`guard/claude-tools.mjs`), Codex its own (`Bash`, `exec_command`, `apply_patch` with paths read from the patch). The guard reads a leading `$HOME/` in a script path as the home folder | Neither agent has skill-scoped hooks (docs read 2026-12-09). A hook that fails closed on every call would break all normal work when anything goes wrong. Payload details (Copilot `toolArgs` keys, Codex argv form) are not documented and not yet seen live |
| One package per agent (0.7.0), generated in `packages/codex/` and `packages/copilot/`, each with its own marketplace file (`.agents/plugins/`, `.github/plugin/`) that the agent reads before `.claude-plugin/` | With only the Claude marketplace file, Codex and Copilot would install the Claude skills, whose `${CLAUDE_PLUGIN_ROOT}` and `$ARGUMENTS` they do not document. Checked 2026-12-10 with real installs in temporary home folders (Codex CLI 0.161.0, Copilot CLI): each took its own package |
| Codex and Copilot skills begin with `progress.mjs check-app <version>` (0.7.0); the Claude skills do not | The script copy and the plugin update separately, so one can be old. As the first script call it also turns the guard on at the start of the skill. Claude Code runs the scripts inside the plugin and has a guard per skill, so it needs neither |
| Copilot skills carry `disable-model-invocation: true`, Codex skills an `agents/openai.yaml` with `allow_implicit_invocation: false`; no pre-approved commands on either | Skills start only when the learner asks, as in Claude Code. GitHub's docs do not list the Copilot field, but the CLI's code (1.0.60) reads it. Copilot's `allowed-tools: shell` would approve every command |
| `setup.mjs --agent codex` adds the notebook, its `.git` and the input folder to Codex's `writable_roots` (0.7.0) | The user wants saving to work from any folder, as in Claude Code (2026-12-10). Codex keeps `.git` in a writable folder read-only unless it is listed. A rule that allows only the two scripts would be narrower, but users report that allow rules still run inside the sandbox on Windows (openai/codex issues 54440, 41161) and that `$HOME` in a command skips rules (63384); not tested here. Cost: every Codex session in `workspace-write` mode can write to the notebook. Limit, found 2026-12-11: the setting counts only in that mode, the default in folders the user trusts. Elsewhere Codex is read-only and asks before each script that needs to write. Setup does not change `sandbox_mode`, because that would loosen every Codex session to save a few prompts. Setup replaces only its own lines between the markers (0.8.2): Codex adds new settings there, and setup 0.7.0 to 0.8.1 deleted them on its next run |
| Git output is read through temporary files, not pipes (0.7.0), and a Git that cannot start is reported as such | In Codex's Windows sandbox Node may not open a pipe to a child process (`spawnSync git EPERM`, Codex 0.175.0), which the scripts reported as "not the root of a git repo" (2026-12-10) |
| The scripts run notebook git with `-c core.hooksPath=/dev/null -c core.fsmonitor=false` (0.5.1) | The notebook's own hooks and fsmonitor would run with the learner's rights on every save. This also skips hooks the learner set up on purpose. Filter drivers from `.gitattributes` still run |
| A guard runs before every tool call once a skill starts (0.5.1): only the two scripts with plain words (plus two read-only commands for `english-at-work`), file reads and writes only in the input folder, none in the notebook (the scripts handle it, and `english-at-work` sends its correction through the input file as `log correction`); no web, MCP, sub-agents or unknown tools. Rules in `scripts/guard/core.mjs` (agent-neutral), Claude adapter `scripts/guard/claude.mjs` in each skill's `hooks` with `onFailure: block`. It stays on until `/clear` | Pasted text can carry prompt injection, and skill rules can be skipped, so the user asked for hooks (2026-12-02). A hook sees tool calls, not intent, so it limits what can happen instead of judging the text. Codex, Gemini CLI, Cursor and Copilot have similar hooks but do not read them from skills: their adapters wait for phase 3. Strict until `/clear` was the recommended choice; turning off after the last save was the alternative. Notebook file access was first allowed, then removed the same day: an agent could plant instructions in `profile.md`, `CLAUDE.md` or `.claude/`, and Claude Code loads the notebook's `CLAUDE.md` by itself when a file there is read |
| The Codex guard splits and trims patch lines as Codex does, and denies a patch with control or line-separator characters in a path (0.9.0) | JavaScript and Codex end lines at different characters, so a patch could name one path to the guard and another to Codex. Checked 2026-12-11 against the patch tool of Codex 0.175.0 with 180 variants |
| The scripts clean every string they print and every string from the input file (`lib/clean.mjs`): links become `[link removed]`; HTML, HTML comments, terminal control codes and invisible direction marks are removed. `context` returns `profile` and `skillMap` with code blocks dropped, cut at 6,000 characters. `daily` names docs pages instead of linking them (0.5.2) | The user's goal (2026-12-02): the plugin must not become a threat or a bridge to one. Anyone who could edit the notebook could plant text there. Cleaning in the scripts works in any agent with no hooks. Removed instead of flagged, because none of it is needed to practise English. Bare domains without `www.` or a scheme (`evil.example/x`) are not caught |

## Differences from CONTEXT.md section 3

Checked against the Claude Code docs on 2026-11-25.

- `skillOverrides` does not apply to plugin skills. Use `enabledPlugins` or `/plugin`.
- `claude plugin details` counts manual-only skills in its always-on figure. Use `/skill-doctor` instead.
- Plugin agents also accept `autoCompactWindow`, `omitClaudeMd`, `color` and `experimental.cacheTtl`. `permissionMode`, `hooks`, `mcpServers` and `initialPrompt` are ignored. `isolation` can only be `worktree`.
- `disable-model-invocation` also stops a skill being preloaded into agents, so `examiner` and `curriculum-builder` cannot preload these skills.
- Plugins added to a claude.ai account stay on in cloud sessions.
- `userConfig` in `plugin.json` can ask each user for the notebook path.
