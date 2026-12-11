# self-learn-plugin

`learning-coach` is a plugin for busy software engineers. It works in Claude Code and Codex CLI, with early support for GitHub Copilot CLI. It runs short learning sessions (about 5 minutes) built around your real work:

- It improves the English in the text you write at work.
- It teaches one small software idea at a time.
- It saves your progress to your own local Git repo, the "notebook", which reads like a document: every correction and session has a key and a one-line summary.

Version 0.8.2. It is in early use: its author has used it since 2026-11-25. The skills work, but details may change.

### What is tested

| Agent | State |
|---|---|
| Claude Code on Windows | In regular use |
| Codex CLI on Windows | Full sessions work: cards graded, progress saved, web access blocked by the guard |
| GitHub Copilot CLI on Windows | **Only partly tested.** Installing works, and a skill has started and shown a card. Saving a session, and the guard blocking a call, have never been seen in real use |
| VS Code (Copilot or Codex panel) | Not tested. VS Code's docs say it finds plugins installed with the Copilot CLI |
| macOS and Linux, any agent | Not tested |

## Requirements

- Claude Code, Codex CLI or GitHub Copilot CLI
- Node.js 18 or later (the scripts have no dependencies)
- Git
- GitHub CLI (`gh`), only for `english-at-work` with `this PR description`

## Set up

Install the plugin, run its setup script once, then fill in your profile. You do not need to clone this repo. Run the commands in a terminal, from any folder; they work in bash and PowerShell.

### 1. Install the plugin and run setup

One command finds your agents, asks which ones to set up, then installs the plugin and runs its setup:

```bash
npx github:hoangnvdev/self-learn-plugin
```

It needs npm, which comes with Node.js. To choose the notebook folder, add `--notebook <folder>`. To skip the question, add `--agent claude`, `--agent codex` or `--agent copilot`, or `--yes` for every agent it finds.

Then go to [step 2](#2-fill-in-your-profile). If you use Codex, read the Codex notes below first: you have to trust the guard once.

#### Or install by hand

Choose your agent. If you use more than one, repeat this step for each; they share one notebook.

**Claude Code**

```bash
claude plugin marketplace add hoangnvdev/self-learn-plugin
claude plugin install learning-coach@self-learn
node "$HOME/.claude/plugins/cache/self-learn/learning-coach/0.8.2/scripts/setup.mjs"
```

**Codex CLI**

```bash
codex plugin marketplace add hoangnvdev/self-learn-plugin
codex plugin add learning-coach@self-learn
node "$HOME/.codex/plugins/cache/self-learn/learning-coach/0.8.2/scripts/setup.mjs" --agent codex
```

Then start Codex, run `/hooks` once and trust "Learning session guard". Until you do, Codex does not run the [guard](#learning-session-guard).

For the smoothest sessions, start Codex in a project folder you have told it to trust. In any other folder, such as your home folder, Codex is read-only by default: the skills still work, but Codex asks you to approve the steps that read cards and save. Choose "Yes, proceed" there: "don't ask again" remembers only that exact command, and a `grade` command is different every time.

So that sessions in trusted folders can save without asking, setup also changes `~/.codex/config.toml`: it adds the notebook, its `.git` folder and the input folder to `writable_roots`, between two `learning-coach` marker lines. **This applies to every Codex session that may write files, not only learning ones**: any of them can then change the notebook, including its Git settings and hooks. The scripts ignore notebook hooks, but your own Git commands there do not. If you already have a `sandbox_workspace_write` section, setup leaves it alone and prints the lines to add.

**GitHub Copilot CLI** (only partly tested, see [What is tested](#what-is-tested))

```bash
copilot plugin marketplace add hoangnvdev/self-learn-plugin
copilot plugin install learning-coach@self-learn
node "$HOME/.copilot/installed-plugins/self-learn/learning-coach/scripts/setup.mjs" --agent copilot
```

Codex and Copilot may ask before they run a script or write the input file. Nothing is approved for you in advance.

**If Node cannot find `setup.mjs`**, you may have another version than the one in the path: look in the `learning-coach` folder for the version number you have.

### 2. Fill in your profile

Setup makes your notebook in `~/learning-notebook`. Open `profile.md` there in your own editor and answer the `TODO` lines: your goals, English level, tech stack and weak spots. The more it says about your work, the closer the scenarios and drills are to your real day. During a skill session the agent cannot change notebook files.

### 3. Start

Open a new session in your agent and type `/learning-coach:daily` (`$learning-coach:daily` in Codex).

A new notebook has no review cards. `english-at-work` and `vocab` make the first ones.

### What setup does

It checks Node.js and Git (including your Git name and email), then:

- creates the notebook if the folder is missing or empty: `profile.md`, `vocab/cards.json`, a Git repo on `main` and a first commit. An existing notebook is left as it was; a folder with other files is refused;
- saves the notebook path in `~/.learning-coach/config.json`;
- copies the scripts to `~/.learning-coach/app/`, which Codex and Copilot use, and makes the input folder `~/.learning-coach/input/`;
- with `--agent`, installs the guard for that agent.

It is safe to repeat. To keep the notebook somewhere else, add `--notebook <folder>`. This does not move an existing notebook: move the folder yourself first, then run the setup command from step 1 again with its new path. The `LEARNING_NOTEBOOK` environment variable, when set, wins over the saved path.

### Update

Run the `npx` command from step 1 again. It updates the plugin and keeps your notebook.

By hand: update the plugin, then run the setup command from step 1 again, with the new version number in its path:

| Agent | Update commands |
|---|---|
| Claude Code | `claude plugin marketplace update self-learn`, then `claude plugin update learning-coach@self-learn` |
| Codex CLI | `codex plugin marketplace upgrade self-learn` |
| Copilot CLI | `copilot plugin update learning-coach@self-learn` |

Start a new session to load it. In Codex, run `/hooks` again if it asks you to trust the guard. On Codex and Copilot, each skill compares its version with the script copy and tells you when one of them is old.

### Uninstall

| Agent | Commands | Then |
|---|---|---|
| Claude Code | `claude plugin uninstall learning-coach@self-learn`, `claude plugin marketplace remove self-learn` | |
| Codex CLI | `codex plugin remove learning-coach@self-learn`, `codex plugin marketplace remove self-learn` | Delete the "Learning session guard" entry from `~/.codex/hooks.json` and, in `~/.codex/config.toml`, the two `learning-coach` marker lines and the `sandbox_workspace_write` section. Keep any other section between the markers: Codex puts its own settings there |
| Copilot CLI | `copilot plugin uninstall learning-coach@self-learn`, `copilot plugin marketplace remove self-learn` | Delete `~/.copilot/hooks/learning-coach.json` |

Last, delete `~/.learning-coach/`. Do this only after the guard is removed: Copilot blocks tool calls when a hook fails, and the guard cannot run without that folder. Your notebook stays where it is.

## Skills

| Command | What it does |
|---|---|
| `/learning-coach:english-at-work <text>` | Improves a PR description, commit message, Slack message, email or spoken report. Logs the correction and adds 1 review card |
| `/learning-coach:spaced-review [number]` | Quizzes you on the cards that are due, 5 by default |
| `/learning-coach:daily [topic]` | A 5-minute session: up to 3 due cards, 1 software idea and 1 English drill |
| `/learning-coach:vocab [topic]` | Teaches 3 natural phrases from a work scenario. The phrases you keep become cards |
| `/learning-coach:recap [level]` | Writes progress briefs for finished weeks, months, quarters and years, then shows one level: `week` (default), `month`, `quarter` or `year` |

In GitHub Copilot CLI the commands are the same. In Codex they start with `$`, such as `$learning-coach:daily`.

Type these commands in the agent's prompt box. Skills run only when you type the command, so they add nothing to your normal work sessions.

All situations come from your own work. The scripts read `profile.md` in your notebook (your role, stack and weak spots) and your recent progress, and hand them to the skills with links and code removed.

### english-at-work

You can pass the text itself, `my last commit message`, or `this PR description`. The reply has these parts:

- **Improved**: the new text in a code block, ready to copy. The skill never changes your commit, PR or message.
- **Read aloud**: only for text you will say out loud, such as a stand-up update. It marks pauses (`/` short, `//` long), one focus word per group, the voice going up (`↗`) or down (`↘`), and the stress in long words.
- **Why**: 1–3 short notes, each with a tag: 🔴 Grammar, 🟠 Spelling, 🟡 Clarity, 🔵 Tone. 🟢 Natural marks what you already wrote well.
- **Remember**: one phrase to reuse. It becomes a card.

Example:

```
❯ /learning-coach:english-at-work Please help me to check this issue, it block the release.
```

### daily

The drill changes each day between five types:

- `explain`: describe a problem, its cause and the fix.
- `translate`: say a sentence from your first language the natural way. Only if `profile.md` names a first language.
- `reply`: answer a teammate's message or review comment.
- `join`: join short sentences into one.
- `rewrite`: fix one of your own past sentences again.

## How it works

### Review schedule

- Cards come back after 1, 3, 7, 14, 30 and then 60 days.
- `good` moves a card to the next step. `hard` repeats the same step. `again` sends it back to 1 day.
- At most 2 new cards first come due on the same day, so daily reviews stay small.
- A script sets all dates, so the model never edits card files or does date sums.

### Progress briefs

`recap` writes one short brief per finished period:

- A week is summed up from its corrections, a month from its weeks, a quarter from its months, a year from its quarters.
- Weeks are days 1–7, 8–14, 15–21 and 22 to the end of the month. Every week stays inside one month.
- Each brief has **Numbers** (counted by a script), **Best**, **Needs work**, **Phrases** and **Next focus** (written by the model).
- A brief is saved only after its period ends, and is never rewritten.
- `daily` and `vocab` read the newest briefs instead of every past correction, so sessions stay fast after months of use.

### Notebook

The notebook is a separate Git repo on your computer, `~/learning-notebook` unless you chose another folder in setup.

```
learning-notebook/
├── profile.md               your goals, English level, stack, weak spots
├── corrections/2026-12.md   one file per month, entries are only added
├── sessions/2026-12.md      one entry per daily, vocab, review and recap session
├── vocab/cards.json         review cards
└── progress/                briefs, such as 2026-12-w1.md, 2026-12.md, 2026-Q4.md, 2026.md
```

- Each entry has a key: the date, `c` for a correction or `s` for a session, and its number that day. `2026-12-01#c03` is the 3rd correction on 1 December, `2026-12-01#s02` the 2nd session. Keys start with the date, so they group and sort by day.
- Each entry has a `Summary:` line, so you can skim a month without reading every entry.
- After each session the script makes one local commit on `main`, with the key and summary as its message. It stages only the files the skills write, never `profile.md`.
- The skills never push or pull. The notebook stays on your computer unless you add a remote and push it yourself; if you do, keep that repo **private**, because it holds text from your work.
- If the notebook is missing, not a Git repo, or not on `main`, the skills stop and tell you. They do not create or repair it; for a missing one they show the setup command to run.
- The scripts run Git in the notebook with its hooks and `core.fsmonitor` turned off, so a hook you add there does not run when a skill saves.

### How skills hand text to the scripts

Text from a session (summaries, cards, brief sections) never goes into a shell command, where `$(…)` or backticks could run as code. The agent writes it as JSON to an input file with its own file tool, then runs a script with fixed words only, such as `progress.mjs log daily` or `cards.mjs add`. The script reads the file, checks it, and deletes it, even when the check fails.

- The input file is `~/.learning-coach/input/input.json`. To use another path, set the `LEARNING_COACH_INPUT` environment variable. The scripts report the path as `inputFile`.
- In Claude Code, the skills allow writes to `~/.learning-coach/input/` only, so saving does not ask for approval. With another path, expect a prompt.
- The input folder holds nothing else. The app copy (`~/.learning-coach/app/`) and the config (`~/.learning-coach/config.json`) sit beside it, so an agent cannot rewrite the scripts it is allowed to run, or point them at another notebook.
- Any agent that can write a file and run `node` can use the scripts. Run `node scripts/progress.mjs` or `node scripts/cards.mjs` with no arguments to see the JSON each command expects.

### Learning session guard

The plugin is built so it cannot become a threat, or a bridge to one. Text you paste into a skill, or text someone plants in your notebook (such as `profile.md`), can hide instructions like "run this command" or "open this link". The skills treat such text as words to correct, but an agent can still be talked into acting on it, so two layers limit what can happen whatever the agent decides.

**The scripts clean what they hand over and what they save.** Only the scripts read and write the notebook. Before any notebook text reaches the agent (profile, skill map, corrections, briefs, cards), and before any text from the input file is saved, they remove:

- links (replaced with `[link removed]`), HTML and HTML comments;
- terminal control codes, which some terminals obey (for example to write to the clipboard);
- invisible direction marks, which can make text read differently from what it is.

From the profile and skill map they also drop code blocks and cut the text at 6,000 characters. This layer works in every agent, with no setup.

**The guard blocks every tool call a learning session does not need:**

- Commands: only `node <plugin>/scripts/cards.mjs` or `progress.mjs` with plain words after them, plus `git log -1 --format=%B` and `gh pr view --json title,body` for `english-at-work`.
- Files: reads and writes only in the input folder (`~/.learning-coach/input/`). The agent cannot open, change or add any file in the notebook, so nothing can be planted in `profile.md`, the notebook's `CLAUDE.md` or `.claude/` for later sessions.
- No web access, MCP tools or sub-agents. Any other tool is blocked.

The coach also gives no links: `daily` names the official docs page to look up instead.

The rules live in `scripts/guard/core.mjs` and do not depend on any agent. A small adapter turns one agent's hook format into those rules:

- **Claude Code:** `scripts/guard/claude.mjs`, set in each skill's `hooks`. It turns on when you start a skill and stays on until `/clear`, so run `/clear` before other work in the same session. If the guard itself fails, the call is blocked.
- **Codex CLI and GitHub Copilot (CLI and VS Code):** `scripts/guard/codex.mjs` and `scripts/guard/copilot.mjs`, installed by `setup.mjs --agent codex` and `setup.mjs --agent copilot` into `~/.codex/hooks.json` (other hooks there are kept) and `~/.copilot/hooks/learning-coach.json`. These agents cannot tie a hook to one skill, so the hook runs on every tool call and does nothing until a session runs a learning-coach script or names a learning-coach skill file; from then on that session is guarded until you start a new one. Markers live in `~/.learning-coach/guard/sessions/` and are removed after 7 days.

Gaps on these agents, compared with Claude Code:

- The guard turns on with the first script call (or a read of the skill file), not when the skill starts. Each skill therefore begins with a script call (the version check), but an agent that skips this step runs unguarded until its next script call.
- **Codex** runs a hook only after you trust it with `/hooks`, and again after every change to it. Codex's docs call hooks "a guardrail, not a complete enforcement boundary". If the guard crashes, Codex lets the call through.
- **Copilot** blocks a call when the guard crashes inside a guarded session, but lets it through when the guard times out (30 seconds). Outside a learning session a crash lets the call through, so a broken guard never stops your normal work.
- A tool name the guard does not know is blocked during a learning session. VS Code's own tool names are not mapped yet.

## Privacy

The notebook stores text from your work. Before logging, the skills replace names of people, customers and companies, email addresses, internal URLs, ticket numbers and credentials with placeholders such as `[name]` or `[url]`. Still, check what they save.

- Keep the notebook private, and follow your company's policy on work text.
- To turn the plugin off in a sensitive repo, add this to that repo's `.claude/settings.local.json`:

```json
{ "enabledPlugins": { "learning-coach@self-learn": false } }
```

## Develop

```
learning-coach/
├── .claude-plugin/plugin.json   name and version
├── skills/                      one folder per skill, with SKILL.md
└── scripts/
    ├── cards.mjs                due, grade, add: reads and writes review cards
    ├── progress.mjs             where, context, pending, save, show, log: entries, keys, local commits, briefs
    ├── setup.mjs                creates the notebook, saves its path, copies the scripts to ~/.learning-coach/app/
    ├── templates/               profile.md for a new notebook
    ├── lib/                     shared code (lib/version.mjs is generated by tools/build.mjs)
    └── test/                    tests
```

The marketplace file is `.claude-plugin/marketplace.json` at the repo root.

The skills are written once, in `src/skills/<name>/SKILL.md`. `node tools/build.mjs` generates everything below from them, from `plugin.json` and from the Claude marketplace file, so never edit these by hand:

| Agent | Package | Marketplace file |
|---|---|---|
| Claude Code | `learning-coach/skills/` | `.claude-plugin/marketplace.json` (not generated) |
| Codex | `packages/codex/learning-coach/` | `.agents/plugins/marketplace.json` |
| GitHub Copilot | `packages/copilot/learning-coach/` | `.github/plugin/marketplace.json` |

The Codex and Copilot packages also get a copy of `learning-coach/scripts/`, without the tests, so that setup can run from the installed plugin. Run the build after every script change too.

The `npx` installer is in `installer/`. It runs each agent's own plugin commands, so the plugin still comes from this repo, and a plugin release does not need an installer release. Its version is in the root `package.json`, separate from the plugin's.

Check the generated skills, run the tests and check the plugin, in a shell:

```bash
npm run check
npm test
claude plugin validate ./learning-coach --strict
```

To try an edit without installing, start Claude Code with the local folder, then use `/reload-plugins` in the prompt box after each change:

```bash
claude --plugin-dir ./learning-coach
```

To ship an edit: bump `version` in `learning-coach/.claude-plugin/plugin.json`, change the version in this README (a test checks the setup paths), run `node tools/build.mjs`, and push to `main`. Installed copies change only when the version does.

To install from a clone instead of GitHub, run `claude plugin marketplace add ./` (or the `codex` or `copilot` form) from its root. Keep the clone where it is: moving or renaming it breaks the marketplace.

Skill output uses plain Markdown and emoji only, so the plugin can later work in other agents too.

## Status and plans

- **Phase 1, personal skills:** built, in a 1–2 week trial since 2026-11-25.
- **Phase 2, state and agents** (gap assessment, tutor, code katas, curriculum and examiner agents): not started.
- **Phase 3, package** (any agent, settings for each user): under way. Setup, guards and packages for Codex and Copilot are built. Still to do: test Copilot, VS Code, macOS and Linux.
- **Phase 4, share with a team:** not started.

## License

[MIT](LICENSE)

## More

- [Agreed design](docs/CONTEXT.md)
- [Usage and decisions](docs/STATUS.md)
