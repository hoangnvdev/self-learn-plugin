# self-learn-plugin

At the start of every new conversation, before your first reply, invoke the `development-status` skill. Invoke it again before updating the logs when work changes the status.

Exception: when the conversation starts with a `learning-coach` command, do not invoke it and do not mention it. That is a learning session, not development work, and its guard blocks reading the logs.
