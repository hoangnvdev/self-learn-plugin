# self-learn-plugin

`learning-coach` is a Claude Code plugin for busy software engineers. It runs short learning sessions (about 5 minutes) built around your real work:

- It improves the English in the text you write at work.
- It teaches one small software idea at a time.
- It saves your progress to your own local Git repo, the "notebook", which reads like a document: every correction and session has a key and a one-line summary.

Version 0.7.0. It is in early use: the author has been trying it daily since 2026-11-25. The skills work, but details may change.

## Skills

| Command | What it does |
|---|---|
| `/learning-coach:english-at-work <text>` | Improves a PR description, commit message, Slack message, email or spoken report. Logs the correction and adds 1 review card |
| `/learning-coach:spaced-review [number]` | Quizzes you on the cards that are due, 5 by default |
| `/learning-coach:daily [topic]` | A 5-minute session: up to 3 due cards, 1 software idea and 1 English drill |
| `/learning-coach:vocab [topic]` | Teaches 3 natural phrases from a work scenario. The phrases you keep become cards |
| `/learning-coach:recap [level]` | Writes progress briefs for finished weeks, months, quarters and years, then shows one level: `week` (default), `month`, `quarter` or `year` |

In GitHub Copilot CLI the commands are the same. In Codex they start with `$`, such as `$learning-coach:daily`. Codex and Copilot support is new: full sessions work in Codex CLI on Windows. In Copilot CLI a skill has started and read its cards, but saving is not tested.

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

The notebook is a separate Git repo. By default it is `~/code/self-learn-english`. To use another folder, set the `LEARNING_NOTEBOOK` environment variable to its path.

```
self-learn-english/
├── profile.md               your goals, English level, stack, weak spots
├── corrections/2026-12.md   one file per month, entries are only added
├── sessions/2026-12.md      one entry per daily, vocab, review and recap session
├── vocab/cards.json         review cards
└── progress/                briefs, such as 2026-12-w1.md, 2026-12.md, 2026-Q4.md, 2026.md
```

- Each entry has a key: the date, `c` for a correction or `s` for a session, and its number that day. `2026-12-01#c03` is the 3rd correction on 1 December, `2026-12-01#s02` the 2nd session. Keys start with the date, so they group and sort by day.
- Each entry has a `Summary:` line, so you can skim a month without reading every entry.
- After each session the script makes one local commit on `main`, with the key and summary as its message. It stages only the files the skills write, never `profile.md`.
- The skills never push or pull. The notebook stays on your computer unless you choose to publish it yourself.
- If the notebook is missing, not a Git repo, or not on `main`, the skills stop and tell you. They do not create or repair it.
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
- **Codex CLI and GitHub Copilot (CLI and VS Code):** `scripts/guard/codex.mjs` and `scripts/guard/copilot.mjs`, installed by `node learning-coach/scripts/setup.mjs --agent codex --agent copilot` into `~/.codex/hooks.json` (other hooks there are kept) and `~/.copilot/hooks/learning-coach.json`. These agents cannot tie a hook to one skill, so the hook runs on every tool call and does nothing until a session runs a learning-coach script or names a learning-coach skill file; from then on that session is guarded until you start a new one. Markers live in `~/.learning-coach/guard/sessions/` and are removed after 7 days.

Gaps on these agents, compared with Claude Code:

- The guard turns on with the first script call (or a read of the skill file), not when the skill starts. Each skill therefore begins with a script call (the version check), but an agent that skips this step runs unguarded until its next script call.
- **Codex** runs a hook only after you trust it with `/hooks`, and again after every change to it. Codex's docs call hooks "a guardrail, not a complete enforcement boundary". If the guard crashes, Codex lets the call through.
- **Copilot** blocks a call when the guard crashes inside a guarded session, but lets it through when the guard times out (30 seconds). Outside a learning session a crash lets the call through, so a broken guard never stops your normal work.
- A tool name the guard does not know is blocked during a learning session. VS Code's own tool names are not mapped yet.

## Requirements

- Claude Code, Codex CLI or GitHub Copilot CLI
- Node.js 18 or later (the scripts have no dependencies)
- Git
- GitHub CLI (`gh`), only for `english-at-work` with `this PR description`

## Set up

### 1. Create a notebook

Clone this repo. Then run from its root, in a shell (PowerShell or bash), with the folder you want for your notebook:

```bash
node learning-coach/scripts/setup.mjs --notebook ~/code/self-learn-english
```

Setup checks Node.js and Git (including your Git name and email), then:

- creates the notebook if the folder is missing or empty: `profile.md` with questions to answer, `vocab/cards.json`, a Git repo on `main` and a first commit. An existing notebook is left as it was; a folder with other files is refused;
- saves the notebook path in `~/.learning-coach/config.json`, so you never need an environment variable (`LEARNING_NOTEBOOK` still wins when set);
- copies the scripts to `~/.learning-coach/app/` for agents other than Claude Code, and makes the input folder `~/.learning-coach/input/`.

Run it again after each update; it is safe to repeat.

Then answer the `TODO` lines in `profile.md`: your goals, English level, tech stack and weak spots. The more it says about your work, the closer the scenarios and drills are to your real day. Edit it in your own editor: during a skill session the agent cannot change notebook files.

The skills never push. If you want a copy elsewhere, add a remote and push it yourself; keep it **private**, because it holds text from your work.

### 2. Install the plugin

From the root of the clone, in a shell (PowerShell or bash):

```bash
claude plugin marketplace add ./
claude plugin install learning-coach@self-learn
```

Start a new Claude Code session, then try `/learning-coach:daily` in the prompt box.

- The install is a copy in `~/.claude/plugins/cache/self-learn/learning-coach/<version>/`. Editing the clone does not change it.
- Keep the clone where it is: moving or renaming it breaks the marketplace.

#### Codex CLI and GitHub Copilot

Run setup with your agent's name first: the skills there use the script copy in `~/.learning-coach/app/`, and setup installs the guard. Then install the plugin from the root of the clone:

```bash
node learning-coach/scripts/setup.mjs --agent codex
codex plugin marketplace add ./
codex plugin add learning-coach@self-learn
```

```bash
node learning-coach/scripts/setup.mjs --agent copilot
copilot plugin marketplace add ./
copilot plugin install learning-coach@self-learn
```

- In Codex, run `/hooks` once and trust "Learning session guard". Until then it does not run.
- VS Code's docs say it finds plugins installed with the Copilot CLI. Not tried yet.
- All agents share the one local notebook repo that setup made. So that Codex can save from any folder, as Claude Code does, `setup.mjs --agent codex` adds the notebook, its `.git` folder and the input folder to `writable_roots` in `~/.codex/config.toml`, between two `learning-coach` marker lines. If you already have a `sandbox_workspace_write` section, setup leaves it alone and prints the lines to add.
- That setting applies to every Codex session, not only learning ones: any of them can then change the notebook, including its Git settings and hooks. The scripts ignore notebook hooks, but your own Git commands there do not. To undo it, delete the marked block.
- These agents may ask before they run a script or write the input file. Nothing is approved for you in advance.

### Update

Pull the new version of this repo, then run in a shell:

```bash
claude plugin update learning-coach@self-learn
node learning-coach/scripts/setup.mjs
```

Start a new session to load it. On Codex and Copilot, run setup again too, and update the plugin in that agent. Each skill there begins by comparing its version with the script copy and tells you when one of them is old.

### Uninstall

Run in a shell:

```bash
claude plugin uninstall learning-coach@self-learn
claude plugin marketplace remove self-learn
```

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

Check the generated skills, run the tests and check the plugin, in a shell:

```bash
node tools/build.mjs --check
node --test learning-coach/scripts/test/*.test.mjs tools/test/*.test.mjs
claude plugin validate ./learning-coach --strict
```

To try an edit without installing, start Claude Code with the local folder, then use `/reload-plugins` in the prompt box after each change:

```bash
claude --plugin-dir ./learning-coach
```

To ship an edit to the installed plugin: bump `version` in `learning-coach/.claude-plugin/plugin.json`, run `node tools/build.mjs`, run `claude plugin update learning-coach@self-learn`, and start a new session.

Skill output uses plain Markdown and emoji only, so the plugin can later work in other agents too.

## Status and plans

- **Phase 1, personal skills:** built, in a 1–2 week trial since 2026-11-25.
- **Phase 2, state and agents** (gap assessment, tutor, code katas, curriculum and examiner agents): not started.
- **Phase 3, package** (any agent, settings for each user): under way. Setup, guards and packages for Codex and Copilot are built. Codex CLI works on Windows; Copilot is only partly tested.
- **Phase 4, share with a team:** not started.

Open question: how each user sets the notebook path.

- [Agreed design](docs/CONTEXT.md)
- [Usage and decisions](docs/STATUS.md)
