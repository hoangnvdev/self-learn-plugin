# How it works

What happens behind the skills: setup, saving and the safety layers. To learn how to use the plugin, read the [README](../README.md).

## What setup does

It checks Node.js and Git (including your Git name and email), then:

- creates the notebook if the folder is missing or empty: `profile.md`, `vocab/cards.json`, a Git repo on `main` and a first commit. An existing notebook is left as it was; a folder with other files is refused;
- saves the notebook path in `~/.learning-coach/config.json`;
- copies the scripts to `~/.learning-coach/app/`, which Codex and Copilot use, and makes the input folder `~/.learning-coach/input/`;
- with `--agent`, installs the guard for that agent.

It is safe to repeat. To keep the notebook somewhere else, add `--notebook <folder>`. This does not move an existing notebook: move the folder yourself first, then run the [setup command](../README.md#install-by-hand) again with its new path. The `LEARNING_NOTEBOOK` environment variable, when set, wins over the saved path.

## Commits in the notebook

- After each session the script makes one local commit on `main`, with the key and summary as its message. It stages only the files the skills write, never `profile.md`.
- The scripts run Git in the notebook with its hooks and `core.fsmonitor` turned off, so a hook you add there does not run when a skill saves. Git starts from the scripts folder, so a `git.exe` inside your project is never used.

## How skills hand text to the scripts

Text from a session (summaries, cards, brief sections) never goes into a shell command, where `$(…)` or backticks could run as code. The agent writes it as JSON to an input file with its own file tool, then runs a script with fixed words only, such as `progress.mjs log daily` or `cards.mjs add`. The script reads the file, checks it, and deletes it, even when the check fails.

- The input file is `~/.learning-coach/input/input.json`. To use another path, set the `LEARNING_COACH_INPUT` environment variable. The scripts report the path as `inputFile`.
- In Claude Code, the skills allow writes to `~/.learning-coach/input/` only, so saving does not ask for approval. With another path, expect a prompt.
- The input folder holds nothing else. The app copy (`~/.learning-coach/app/`) and the config (`~/.learning-coach/config.json`) sit beside it, so an agent cannot rewrite the scripts it is allowed to run, or point them at another notebook.
- Any agent that can write a file and run `node` can use the scripts. Run `node scripts/progress.mjs` or `node scripts/cards.mjs` with no arguments to see the JSON each command expects.

## Learning session guard

The plugin is built so it cannot become a threat, or a bridge to one. Text you paste into a skill, or text someone plants in your notebook (such as `profile.md`), can hide instructions like "run this command" or "open this link". The skills treat such text as words to correct, but an agent can still be talked into acting on it, so two layers limit what can happen whatever the agent decides.

**The scripts clean what they hand over and what they save.** Only the scripts read and write the notebook. Before any notebook text reaches the agent (profile, skill map, corrections, briefs, cards), and before any text from the input file is saved, they remove:

- links (replaced with `[link removed]`), HTML and HTML comments;
- terminal control codes, which some terminals obey (for example to write to the clipboard);
- invisible characters, which can hide instructions from you, split a link, or make text read differently from what it is. Emoji made of several joined parts may come out as separate ones.

From the profile and skill map they also drop code blocks and cut the text at 6,000 characters. This layer works in every agent, with no setup.

**The guard blocks every tool call a learning session does not need:**

- Commands: only `node <plugin>/scripts/cards.mjs` or `progress.mjs` with plain words after them on one line, plus `git log -1 --format=%B` and `gh pr view --json title,body` for `english-at-work`.
- Files: reads and writes only in the input folder (`~/.learning-coach/input/`). File search (glob and grep) is blocked. On Windows a path on another drive or network share is refused without being looked up, so a blocked call contacts no other computer. The agent cannot open, change or add any file in the notebook, so nothing can be planted in `profile.md`, the notebook's `CLAUDE.md` or `.claude/` for later sessions.
- No web access, MCP tools or sub-agents. Any other tool is blocked.

The coach also gives no links: `daily` names the official docs page to look up instead.

The rules live in `scripts/guard/core.mjs` and do not depend on any agent. A small adapter turns one agent's hook format into those rules:

- **Claude Code:** `scripts/guard/claude.mjs`, set in each skill's `hooks`. It turns on when you start a skill and stays on until `/clear`, so run `/clear` before other work in the same session. If the guard itself fails, the call is blocked.
- **Codex CLI and GitHub Copilot (CLI and VS Code):** `scripts/guard/codex.mjs` and `scripts/guard/copilot.mjs`, installed by `setup.mjs --agent codex` and `setup.mjs --agent copilot` into `~/.codex/hooks.json` (other hooks there are kept) and `~/.copilot/hooks/learning-coach.json`. These agents cannot tie a hook to one skill, so the hook runs on every tool call and does nothing until a session runs a learning-coach script or names a learning-coach skill file; from then on that session is guarded until you start a new one. Markers live in `~/.learning-coach/guard/sessions/` and are removed after 7 days.

Gaps on these agents, compared with Claude Code:

- The guard turns on with the first script call (or a read of the skill file), not when the skill starts. Each skill therefore begins with a script call (the version check), but an agent that skips this step runs unguarded until its next script call. The first script call is checked like any other; a first call that opens the skill file is not, because the agent needs that text.
- If the guard cannot mark the session as a lesson, it blocks the script call, so the lesson does not start unguarded.
- **Codex** commands run through `cmd` are blocked, because `cmd` starts a `node.cmd` from the project folder before the real Node.
- **Codex** runs a hook only after you trust it with `/hooks`, and again after every change to it. Codex's docs call hooks "a guardrail, not a complete enforcement boundary". If the guard crashes, Codex lets the call through.
- **Copilot** blocks a call when the guard crashes inside a guarded session, but lets it through when the guard times out (30 seconds). Outside a learning session a crash lets the call through, so a broken guard never stops your normal work.
- A tool name the guard does not know is blocked during a learning session. VS Code's own tool names are not mapped yet.
