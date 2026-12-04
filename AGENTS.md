# DTU Academic Assistant

- Start code lookup with targeted `rg` searches. Use an existing Graphify graph with a small query budget when a graph is available.
- On a workstation with the official [RTK CLI](https://github.com/rtk-ai/rtk/releases), use `rtk git status`, `rtk git diff` and filtered test output for broad checks. Read raw output for relevant failures and exact data. On Windows, check `$env:USERPROFILE/.codex/bin/rtk.exe` when it is absent from PATH. If the application policy blocks it, use native Git and targeted reads.
- Run `npm run test:chat:verified` after changing academic shortcuts or contact handling. See `.agents/skills/dtu-sprint-qa/SKILL.md` for checks against deployed answers.
