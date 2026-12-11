# learning-coach

Short English and software lessons inside your coding agent, built around your real work. It works in Claude Code and Codex CLI, with early support for GitHub Copilot CLI.

| You want to | Use | Time |
|---|---|---|
| Fix the English in a message, commit or PR, and learn from it | [`english-at-work`](#english-at-work-improve-something-you-wrote) | 1 minute |
| Practise what you will say out loud in a meeting | [`english-at-work` + "read aloud"](#read-aloud-practise-before-you-speak) | 1 minute |
| Remember the phrases you learned | [`spaced-review`](#spaced-review-remember-your-phrases) | 2–5 minutes |
| Do one mixed lesson a day: cards, a software idea, an English drill | [`daily`](#daily-your-5-minute-lesson) | 5 minutes |
| Learn new phrases for a work situation | [`vocab`](#vocab-learn-phrases-for-a-situation) | 5 minutes |
| See what you do well and what to practise next | [`recap`](#recap-see-your-progress) | 2 minutes |

Everything you learn is saved in a **notebook**: a folder of plain text files on your own computer.

[![Start](docs/images/tabs/start.svg)](#start)
[![How a session works](docs/images/tabs/how-a-session-works.svg)](#how-a-session-works)
[![The five skills](docs/images/tabs/the-five-skills.svg)](#the-five-skills)
[![A simple routine](docs/images/tabs/a-simple-routine.svg)](#a-simple-routine)
[![Your notebook](docs/images/tabs/your-notebook.svg)](#your-notebook)
[![Privacy and safety](docs/images/tabs/privacy-and-safety.svg)](#privacy-and-safety)
[![Problems](docs/images/tabs/problems.svg)](#problems)
[![Update, move, uninstall](docs/images/tabs/update-move-uninstall.svg)](#update-move-uninstall)
[![What is tested](docs/images/tabs/what-is-tested.svg)](#what-is-tested)

## Start

You need Git (only to install and update), [Node.js](https://nodejs.org) 18 or later, and at least one agent: Claude Code, Codex CLI or GitHub Copilot CLI.

### 1. Install

Run this in a terminal, from any folder:

```bash
npx github:hoangnvdev/self-learn-plugin
```

It finds your agents, asks which ones to set up, installs the plugin and creates your notebook in `~/learning-notebook`. To use another folder, add `--notebook <folder>`. To skip the question, add `--agent claude`, `--agent codex` or `--agent copilot`, or `--yes` for every agent it finds.

If you prefer to run each step yourself, see [Install by hand](#install-by-hand).

> **In Codex and Copilot, setup adds a safety check that runs in all your sessions,** not only in lessons. It blocks nothing outside a lesson. See [What runs in your other sessions](#what-runs-in-your-other-sessions).

**Only for Codex:**

1. Start Codex, run `/hooks` once and trust "Learning session guard". Codex does not run this [safety guard](#privacy-and-safety) until you do.
2. Start Codex in a project folder you have told it to trust. In other folders Codex is read-only, so it asks you to approve the steps that read cards and save. The lessons still work there.

### 2. Tell it about you

Open `profile.md` in your notebook with any editor and replace the `TODO` answers: your goals, English level, first language, role, tech stack and weak spots. Two minutes is enough, and you can leave a `TODO` if you are not sure.

This is what makes the lessons yours. For example, a backend developer who writes to clients gets different situations from a tester who writes bug reports. If you name your first language, `daily` can also give you translation drills.

### 3. Try your first lesson

Open a **new** session in your agent and type this in its prompt box:

```
/learning-coach:english-at-work Please help me to check this issue, it block the release.
```

You get a better version, the reasons, and one phrase to remember. That phrase is now your first review card, and it comes back tomorrow.

> **In Codex, commands start with `$`:** `$learning-coach:english-at-work`. This guide writes `/`, as in Claude Code and Copilot.

## How a session works

These rules are the same in every skill:

- **You start it.** A skill runs only when you type its command.
- **Use a separate session.** Do not start a lesson in the middle of other work: from then on, that session allows only the lesson. Keep your work session open and start the lesson in a second one.
- **It asks, you answer.** The coach asks one thing at a time and waits for you.
- **You can say "I don't know".** The coach then teaches the answer.
- **You can disagree.** If a card's grade seems wrong, say so and your grade is used.
- **You can say "stop" at any time.** Cards you have answered are saved.
- **It saves by itself** at the end, and tells you what it saved.
- **To do other work in the same window, start fresh first.** In Claude Code type `/clear`, which also removes the conversation so far; in Codex and Copilot, open a new session. Until then, the safety guard blocks everything that is not part of the lesson, such as editing code.

Feedback uses the same coloured tags everywhere:

| Tag | Meaning |
|---|---|
| 🔴 Grammar | A real error |
| 🟠 Spelling | A typo |
| 🟡 Clarity | Hard to understand, or could mean two things |
| 🔵 Tone | Too direct, too formal or too casual for the reader |
| 🟢 Natural | You already wrote this well |

## The five skills

The examples below show what each lesson looks like. The exact words are different every time.

### english-at-work: improve something you wrote

![Commands: /learning-coach:english-at-work &lt;your text&gt;, /learning-coach:english-at-work my last commit message, /learning-coach:english-at-work this PR description](docs/images/commands/english-at-work.svg)

Use it before you send a message, or after, to learn from it.

| Type this | It works on |
|---|---|
| `/learning-coach:english-at-work <your text>` | The text you paste: a chat message, email, PR description or spoken report |
| `/learning-coach:english-at-work my last commit message` | The last commit in the folder where you started the agent |
| `/learning-coach:english-at-work this PR description` | The pull request of your current branch. Needs the GitHub CLI (`gh`) |

What you get:

> **Improved**
>
> ```
> Could you take a look at this issue? It is blocking the release.
> ```
>
> **Why**
>
> - 🔵 **Tone**: a question sounds less like an order.<br>
>   Before: `Please help me to check` this issue<br>
>   After: `Could you take a look at` this issue
> - 🔴 **Grammar**: use the present continuous for something happening now.<br>
>   Before: it `block` the release<br>
>   After: it `is blocking` the release
>
> **Remember**
>
> - Could you take a look at …?

- It never changes your commit, PR or message. Copy the improved text yourself.
- "Remember" becomes one review card.
- To keep a text out of your notebook, add "don't log this".

#### Read aloud: practise before you speak

For anything you will say out loud: a stand-up update, a demo, a status report. Add "read aloud" to your text, and `english-at-work` also marks it for speaking, so you know which words to stress, where to pause and where your voice goes.

![Read aloud example: Yesterday, voice up, short pause, I fixed the login bug, voice down, long pause. Today, voice up, short pause, I'll write the tests, voice down, long pause.](docs/images/commands/read-aloud.svg)

```
/learning-coach:english-at-work read aloud: yesterday I fix the login bug, today I will write test
```

What the marks mean. In your terminal, the stressed words are coloured too, in a colour your theme chooses:

| Mark | What to do |
|---|---|
| `/` | Short pause |
| `//` | Long pause |
| coloured word | Stress it: say it long and clear |
| `↗` | Your voice goes up: more is coming |
| `↘` | Your voice goes down: the sentence is finished |

### spaced-review: remember your phrases

![Commands: /learning-coach:spaced-review, /learning-coach:spaced-review 10](docs/images/commands/spaced-review.svg)

Asks you the cards that are due today, one at a time.

| Type this | You get |
|---|---|
| `/learning-coach:spaced-review` | Up to 5 cards |
| `/learning-coach:spaced-review 10` | Up to 10 cards |

Each card gives a situation, and you write the phrase you would use:

> **Card 1/3**
>
> Write to a teammate: ask them to check an issue.

You answer `Could you take a look on this issue?`, and the coach replies:

> Grade: hard
>
> 🔴 **Grammar**: it is "look **at**", not "look on".
>
> Could you take a look at …?

You can ask for one hint. The grade decides when you see the card again:

| Grade | When | The card comes back |
|---|---|---|
| `good` | You knew it. Small typos are fine | After the next, longer wait: 1 → 3 → 7 → 14 → 30 → 60 days |
| `hard` | Nearly right, or you needed a hint | After the same wait as last time |
| `again` | Wrong, or "I don't know" | Tomorrow |

New cards come from `english-at-work` (1 for each text) and `vocab` (up to 3). The first review is the next day or later, because the plugin spreads new cards out to keep your days short. If nothing is due, it tells you the next date.

### daily: your 5-minute lesson

![Commands: /learning-coach:daily, /learning-coach:daily database indexes](docs/images/commands/daily.svg)

The one to make a habit. It has three short parts:

1. **Cards:** up to 3 that are due.
2. **One software idea:** the coach asks a question, you think it through, then it explains the idea with an example. It also names the official docs page to look up.
3. **One English drill**, a different type each time.

| Type this | You get |
|---|---|
| `/learning-coach:daily` | An idea chosen from your weak spots, and not one you had recently |
| `/learning-coach:daily database indexes` | An idea about the topic you name |

The five drills:

| Drill | What you do |
|---|---|
| `explain` | Describe a problem, its cause and the fix in 2–3 sentences |
| `translate` | Say a sentence from your first language as a native English speaker would. Only if your profile names your first language |
| `reply` | Answer a teammate's message or review comment |
| `join` | Turn 2–3 short sentences into one natural sentence |
| `rewrite` | Improve a sentence you wrote in the past, taken from your own corrections |

With a new notebook there are no cards yet, so `daily` goes straight to the idea.

### vocab: learn phrases for a situation

![Commands: /learning-coach:vocab, /learning-coach:vocab telling a client about a delay](docs/images/commands/vocab.svg)

Use it before a meeting or message you find difficult.

| Type this | You get |
|---|---|
| `/learning-coach:vocab` | A situation based on your weak spots |
| `/learning-coach:vocab telling a client about a delay` | The situation you name |

1. **Scenario:** the coach describes a work situation, and you write what you would say.
2. **New phrases:** you get 3 phrases a native speaker would use, each with its meaning and an example.
3. **Try again:** you write it once more, using at least 2 of them.
4. **Keep or drop:** you choose which phrases become review cards. If you stop before this step, nothing is saved.

### recap: see your progress

![Commands: /learning-coach:recap, /learning-coach:recap month](docs/images/commands/recap.svg)

Writes a short summary of each finished week, month, quarter and year, then shows one.

| Type this | It shows |
|---|---|
| `/learning-coach:recap` | Your last finished week |
| `/learning-coach:recap month` | Your last finished month. `quarter` and `year` work too |

> **2026-12-w1 (1–7 December)**
>
> - Days practised: 5 of 7
> - Texts corrected: 6 (Grammar 5, Spelling 2, Clarity 1, Tone 3)
> - Cards: 5 added, 12 reviews, 3 again, 0 reached 30 days
>
> **Best**
> - 🟢 You now ask for help with a question, not an order.
>
> **Needs work**
> - 🔴 **Grammar**: articles before team names (3 texts): `from team` → `from the team`
>
> **Phrases**
> > a quick heads-up
>
> **Next focus:** use "the" before a team or system you both know.

- **`daily` and `vocab` read these summaries** to choose what you practise next, so run `recap` about once a week. They remind you when one is missing.
- Weeks here are days 1–7, 8–14, 15–21 and 22 to the end of the month, so your first summary is ready when the current one ends. Before that, you see only your numbers so far.
- The numbers are counted by a script. The rest is written by the model from your corrections. A saved summary is never rewritten.

## A simple routine

| When | Do |
|---|---|
| Every workday, for example before stand-up | `daily` |
| When you write something that matters | `english-at-work` |
| When `daily` leaves cards over, or you have 2 free minutes | `spaced-review` |
| Before a difficult meeting or message | `vocab <the situation>` |
| Once a week | `recap` |

If you only have time for one, do `daily`. If you miss some days, just continue: the cards wait for you.

## Your notebook

```
learning-notebook/
├── profile.md               about you: the only file you need to edit
├── corrections/2026-12.md   your texts, before and after, with the reasons
├── sessions/2026-12.md      what you did in each lesson
├── vocab/cards.json         your review cards
└── progress/                your summaries, such as 2026-12-w1.md and 2026-12.md
```

Open these files any time to read back. Every entry has a number and a one-line summary, so a month is quick to skim:

```
## 2026-12-11#c01 · Slack message

Summary: Asked for help with a question instead of an order.
```

`2026-12-11#c01` is the first correction (`c`) on 11 December; `s` is for sessions.

- **Change `profile.md` when your goals or work change.** The next lesson uses it.
- **It is only plain files, with no history of older versions.** Back the folder up like your other documents. You can also put it under Git yourself: the skills never run Git there. A notebook made before 0.9.0 is already a Git repo. It keeps its history, but lessons no longer add commits.

## Privacy and safety

- **Your notebook stays on your computer.** The skills never send it anywhere. If you put it in a Git repo or a shared folder yourself, keep that **private**.
- **Your text goes to your agent's AI model**, like everything you type there. Follow your company's rules about work text.
- **Private details are replaced before saving.** Names of people, customers and companies, email addresses, internal links, ticket numbers and passwords become placeholders such as `[name]`. The model does this, so check what it saves.
- **A safety guard runs during lessons.** Text you paste can hide instructions for the agent. The guard blocks the web, other files and all commands except the plugin's own scripts and two that read your last commit or PR. It is strongest in Claude Code; [the limits in Codex and Copilot](docs/HOW-IT-WORKS.md#learning-session-guard) are listed separately.
- **In Codex, setup lets sessions write to your notebook.** It adds the notebook to `writable_roots` in `~/.codex/config.toml`, so lessons in trusted folders can save without asking. This applies to every Codex session that may write files, not only lessons.

### What runs in your other sessions

| Agent | When the guard runs | When it blocks |
|---|---|---|
| Claude Code | Only after you start a lesson, in that session | Until you type `/clear` |
| Codex, Copilot | Before every tool call, in every session | Only in a session where a lesson started, for the rest of that session |

- **Why every session:** Codex and Copilot cannot tie a check to one skill, so setup adds it to your user settings. It takes about 0.1 seconds per tool call. Codex may show its name, "Learning session guard", while you do other work.
- **A lesson you reopen later is still guarded.** Start a new session for other work.
- **The skills do not appear when you ask the agent to list its skills.** Only you can start them, so the agent does not see them. Type the command as usual.
- **To remove only the check,** delete the "Learning session guard" entry from `~/.codex/hooks.json`, or the file `~/.copilot/hooks/learning-coach.json`. Lessons in that agent then have no guard, and running setup again adds it back.

### Turn it off in one repo

To turn the plugin off in one sensitive repo (Claude Code), add this to its `.claude/settings.local.json`:

```json
{ "enabledPlugins": { "learning-coach@self-learn": false } }
```

## Problems

| You see | Do this |
|---|---|
| The command is not found | Open a new session: plugins load when a session starts. In Codex, use `$` instead of `/` |
| Codex shows "Learning session guard" during normal work | That is expected, and it blocks nothing there. See [What runs in your other sessions](#what-runs-in-your-other-sessions) |
| A tool call is blocked, or the agent refuses other work | You are still in a lesson. Type `/clear` in Claude Code, or open a new session in Codex or Copilot |
| "Notebook not found" | Run the install command again. If you moved the notebook, see [Move your notebook](#move-your-notebook) |
| "Not a learning notebook" | The saved path points to another folder. Run the install command again with `--notebook` and the right folder |
| No cards are due | That is normal on the first day. Use `english-at-work` or `vocab` to make some |
| The skill and the scripts have different versions | [Update](#update), then open a new session |
| Codex asks before every step | Start Codex in a folder you trust. In other folders choose "Yes, proceed": "don't ask again" remembers only that exact command |
| Copilot asks before it runs a script or writes a file | That is expected: nothing is approved for you in advance |
| Codex says the marketplace is "already added from a different source" | Run `codex plugin marketplace remove self-learn`, then install again |

Anything else? [Open an issue](https://github.com/hoangnvdev/self-learn-plugin/issues). Leave out private work text.

## Update, move, uninstall

### Update

Run the install command again. It keeps your notebook:

```bash
npx github:hoangnvdev/self-learn-plugin
```

Then open a new session. In Codex, run `/hooks` again if it asks you to trust the guard.

### Move your notebook

Move the folder yourself, then tell the plugin where it is:

```bash
npx github:hoangnvdev/self-learn-plugin --notebook "C:/path/to/your/notebook"
```

If the `LEARNING_NOTEBOOK` environment variable is set, it wins over this path.

### Install by hand

The same steps as the installer, for one agent. If you use more than one, they share one notebook.

**Claude Code**

```bash
claude plugin marketplace add hoangnvdev/self-learn-plugin
claude plugin install learning-coach@self-learn
node "$HOME/.claude/plugins/cache/self-learn/learning-coach/0.9.0/scripts/setup.mjs"
```

**Codex CLI**

```bash
codex plugin marketplace add hoangnvdev/self-learn-plugin
codex plugin add learning-coach@self-learn
node "$HOME/.codex/plugins/cache/self-learn/learning-coach/0.9.0/scripts/setup.mjs" --agent codex
```

If your `~/.codex/config.toml` already has a `sandbox_workspace_write` section, setup leaves it alone and prints the lines to add.

**GitHub Copilot CLI**

```bash
copilot plugin marketplace add hoangnvdev/self-learn-plugin
copilot plugin install learning-coach@self-learn
node "$HOME/.copilot/installed-plugins/self-learn/learning-coach/scripts/setup.mjs" --agent copilot
```

If Node cannot find `setup.mjs`, you may have another version than the one in the path: look in the `learning-coach` folder for your version number. What setup changes on your computer is listed in [How it works](docs/HOW-IT-WORKS.md#what-setup-does).

To update by hand, run these, then the `node` command above with the new version in its path:

| Agent | Commands |
|---|---|
| Claude Code | `claude plugin marketplace update self-learn`, then `claude plugin update learning-coach@self-learn` |
| Codex CLI | `codex plugin marketplace upgrade self-learn` |
| Copilot CLI | `copilot plugin update learning-coach@self-learn` |

### Uninstall

| Agent | Commands | Then |
|---|---|---|
| Claude Code | `claude plugin uninstall learning-coach@self-learn`, `claude plugin marketplace remove self-learn` | |
| Codex CLI | `codex plugin remove learning-coach@self-learn`, `codex plugin marketplace remove self-learn` | Delete the "Learning session guard" entry from `~/.codex/hooks.json` and, in `~/.codex/config.toml`, the two `learning-coach` marker lines and the `sandbox_workspace_write` section. Keep any other section between the markers: Codex puts its own settings there |
| Copilot CLI | `copilot plugin uninstall learning-coach@self-learn`, `copilot plugin marketplace remove self-learn` | Delete `~/.copilot/hooks/learning-coach.json` |

Last, delete `~/.learning-coach/`. Do this only after the guard is removed: Copilot blocks tool calls when a hook fails, and the guard cannot run without that folder. Your notebook stays where it is.

## What is tested

Version 0.9.0. The plugin is in early use, and details may change.

| Agent | State |
|---|---|
| Claude Code on Windows | In regular use |
| Codex CLI on Windows | Full lessons work: cards graded, progress saved, web access blocked by the guard |
| GitHub Copilot CLI on Windows | **Only partly tested.** Installing works, and a skill has started and shown a card. Saving a lesson, and the guard blocking a call, have never been seen in real use |
| VS Code (Copilot or Codex panel) | Not tested |
| macOS and Linux, any agent | Not tested |

## More

- [How it works](docs/HOW-IT-WORKS.md): setup, saving and the safety layers
- [Develop](docs/DEVELOP.md): change, test and ship the plugin
- [Usage and decisions](docs/STATUS.md) and the [agreed design](docs/CONTEXT.md)

## License

[MIT](LICENSE)
