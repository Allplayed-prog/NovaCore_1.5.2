# NovaCore v0.4 Community Edition

NovaCore is now designed as a configurable Discord server platform rather than a single command bot.

## The `/setup` center

Every system can be added separately in the channel where you run the command.

| Command | What it does |
|---|---|
| `/setup server` | Creates the recommended full HUB server area |
| `/setup commands` | Posts a command tutorial |
| `/setup music` | Posts music examples and controls |
| `/setup roles` | Interactive self-role/game-role selector |
| `/setup shop` | Interactive role shop with dropdown + balance button |
| `/setup leaderboard` | Permanent live XP leaderboard |
| `/setup lfg` | Interactive Looking For Group panel |
| `/setup welcome` | Makes current channel the automatic welcome channel |
| `/setup goodbye` | Makes current channel the leave-message channel |
| `/setup suggestions` | Configures suggestions and voting |
| `/setup starboard` | Configures the future starboard destination |
| `/setup counting` | Turns current channel into a counting game |
| `/setup logs` | Configures a server/moderation log destination |
| `/setup tickets` | Posts support/ticket instructions |
| `/setup rules` | Posts server rules |
| `/setup refresh` | Refreshes persistent/live panels |

## Interactive shop

The shop is not just slash commands anymore.

`/setup shop` posts a Discord panel with:
- a dropdown containing purchasable roles
- price descriptions
- Buy by selection
- My Balance button
- Refresh Shop button
- automatic balance check
- automatic role delivery

Preset examples:
- VIP — 2,500 coins
- Legend — 5,000 coins
- Rich — 7,500 coins
- OG — 10,000 coins

Admins can still add any Discord role:
`/shop-role add role:@Role price:5000`

## Roles

`/setup roles` creates interactive game roles:
Minecraft, CS2, Valorant, Fortnite, Rocket League, GTA V, Roblox, Call of Duty, Overwatch 2 and League of Legends.

Members choose several games from the same dropdown.

## Live systems

- Leaderboard refreshes automatically
- Welcome messages show avatar and member number
- Goodbye channel supported
- Counting game validates the next number and blocks consecutive turns by the same member
- Level rewards can automatically grant Discord roles
- LFG Hub pings matching game roles and gives Join Party / Close controls
- Suggestions get 👍 / 👎 votes

## More commands

- `/serverstats`
- `/server-panel`
- `/rules`
- `/suggestion`
- `/coins add`
- `/coins remove`
- `/level-role add`
- `/level-role remove`
- `/level-role list`

## Good next modules

These are planned ideas, not fully implemented in v0.4:
- starboard reaction listener and threshold settings
- autoroles for new members
- verification/captcha panel
- temporary voice rooms
- voice-channel counters
- Twitch/YouTube live notifications
- birthday announcements
- role menus for platforms, regions and notification interests
- custom embed builder
- reaction/event logging
- ticket transcripts and claim buttons
- full music search-by-name engine
- DJ permissions
- music history and favorites
- giveaway winner/reroll engine
- suggestion approve/deny staff buttons
- economy work/jobs/bank/trading
- collectible badges and profile customization
