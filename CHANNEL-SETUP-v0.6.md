# NovaCore v0.6 — Channel Setup Build

This version is designed around an existing NovaHub channel structure.

## Core idea

Go into the channel you want to configure and run the matching setup command.
HUB posts the description, examples and buttons directly into that channel.

Examples:

### `#🤖・BOT-BEFEHLE`
Run:
`/setup botcommands`

Posts the HUB command center with buttons for:
- Music
- Gaming
- Levels & Coins
- Support

### `#🎵・MUSIK-STEUERUNG`
Run:
`/setup music`

Posts examples and player controls.
The music handler is designed to auto-join the voice channel of the member who uses `/play`.

### `#🎫・TICKET-ERSTELLEN`
Run:
`/setup helpdesk`

Posts a large Support Center panel with:
`🎫 Open Support Ticket`

### `#🤝・PARTNERSCHAFTEN`
Run:
`/setup partnerships`

Posts a partnership explanation with:
`🤝 Open Partnership Ticket`

Partnership tickets are private.

### `#📈・LEVEL-UP`
Run:
`/setup levelup`

All future level-up announcements are sent there.

### Watchparty
Run in your watchparty/media channel:
`/setup watchparty`

Then users can use:
`/watchparty start`

Options:
- title
- optional Discord attachment
- optional legal external link
- optional temporary voice room

### General channel guide
In ANY channel:
`/setup channel`

HUB tries to detect the channel purpose from the channel name and posts a useful guide.

## Existing setup commands still included

- `/setup server`
- `/setup commands`
- `/setup music`
- `/setup roles`
- `/setup shop`
- `/setup leaderboard`
- `/setup lfg`
- `/setup welcome`
- `/setup goodbye`
- `/setup suggestions`
- `/setup starboard`
- `/setup counting`
- `/setup logs`
- `/setup tickets`
- `/setup rules`
- `/setup verification`
- `/setup birthday`
- `/setup levelup`
- `/setup partnerships`
- `/setup watchparty`
- `/setup gaming`
- `/setup media`
- `/setup botcommands`
- `/setup levelguide`
- `/setup helpdesk`
- `/setup channel`
- `/setup refresh`

## Suggested NovaHub setup

ANKUNFT
- ANKÜNDIGUNGEN: announcements
- WILLKOMMEN: `/setup welcome` + `/setup channel`
- REGELN: `/setup rules`
- RANGLISTE: `/setup leaderboard`
- ROLLEN: `/setup roles`

NOVA LOUNGE
- LOUNGE: `/setup channel`
- MEDIEN: `/setup media`
- BOT-BEFEHLE: `/setup botcommands`
- LEVEL-UP: `/setup levelup`

ENTDECKEN
- FRAGE-DES-TAGES: `/setup channel`
- QUIZ: `/setup channel`
- VORSCHLÄGE: `/setup suggestions`

GAMING
- GAMING-CHAT: `/setup gaming`
- MITSPIELER-SUCHE: `/setup lfg`
- CLIPS: `/setup media`
- SETUPS: `/setup channel`

MUSIK & MEDIA
- MUSIK-STEUERUNG: `/setup music`
- FILME-UND-SERIEN: `/setup watchparty`
- YOUTUBE-UND-STREAMS: `/setup media`

SUPPORT
- TICKET-ERSTELLEN: `/setup helpdesk`
- HILFE: `/setup channel`
- PARTNERSCHAFTEN: `/setup partnerships`

TEAM
- TEAM-CHAT: `/setup channel`
- TEAM-AUFGABEN: `/setup channel`
- MODERATIONSLOGS: `/setup logs`
- TICKET-LOGS: `/setup logs`
- SICHERHEITSLOGS: `/setup logs`
- BOT-STATUS: `/setup channel`
