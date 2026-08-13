# NovaCore v0.7.1 FIX

Two startup issues from v0.7 are fixed.

## 1. Discord slash-command limit
Discord slash commands can have at most 25 options/subcommands.
The old `/setup` exceeded that limit.

Now:
- `/setup` = core setup systems
- `/setup-extra` = additional channel guides

### `/setup`
server, commands, music, roles, shop, leaderboard, lfg, welcome, goodbye,
suggestions, starboard, counting, logs, tickets, rules, verification,
birthday, levelup, partnerships, watchparty, refresh

### `/setup-extra`
gaming, media, botcommands, levelguide, helpdesk, channel

## 2. macOS better-sqlite3
If `better_sqlite3.node` is missing, run inside the project folder:

npm install-scripts approve better-sqlite3
npm install-scripts approve ffmpeg-static
npm rebuild better-sqlite3
npm rebuild ffmpeg-static

Then:
mkdir -p data
npm run deploy
npm start
