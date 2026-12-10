# self-learn-plugin

At the start of every new conversation, before your first reply, read `.claude/skills/development-status/SKILL.md` and follow it. Read it again before updating the logs when work changes the status. If your agent has already loaded the `development-status` skill, do not read it twice.

Exception: when the conversation starts with a `learning-coach` command, skip this and do not mention it. That is a learning session, not development work, and its guard blocks reading the logs.
