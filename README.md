# NovaCore v0.2 Preview

All-in-one Discord bot starter for NovaHub.

## Included
- Moderation: ban, kick, timeout, warn, purge, report
- Utility: avatar, user, server, channel, announce, pin, poll, reminder
- Community: birthday, AFK, suggestions, LFG setup
- Economy & levels: balance, daily, rank, leaderboard
- Fun: coin, fish, blackjack, hug, highfive, poke, pat, cuddle, kiss, slap, meme
- Tickets: open/close ticket
- Giveaways
- Voice/music: join, leave, direct audio URL playback, stop; podcast RSS latest episode playback
- Help/commands listing

## Music note
The starter plays direct audio/radio/podcast URLs that permit playback. It intentionally does not contain code to rip Spotify/YouTube audio.

## Setup
1. Install Node.js 20+
2. `npm install`
3. Copy `.env.example` to `.env`
4. Fill token, client id, guild id and owner id.
5. `npm run deploy`
6. `npm start`

## 24/7
A small Linux VM is ideal. Oracle Cloud Always Free is a candidate. Keep the `data/novacore.db` file on persistent disk.

## Discord permissions
Recommended bot permissions:
- View Channels
- Send Messages
- Embed Links
- Attach Files
- Read Message History
- Manage Messages
- Manage Channels
- Manage Roles (only if you later add autoroles)
- Kick Members
- Ban Members
- Moderate Members
- Connect
- Speak

Do not give Administrator unless you genuinely need it.


## Preview additions
- Interactive `/help` dropdown inside Discord
- Commands seen in the supplied video: playing, playlists, radio, Reddit, reminder, rewind, role, seek, shuffle, YouTube, 8ball, GIF, ping
- Playlist persistence
- Some advanced commands are deliberately marked Preview until the user confirms they want that module.


## v0.3 Server Hub
New server systems:
- `/setup server` creates a HUB server area with:
  - `#hub-commands`
  - `#music-guide`
  - `#game-roles`
  - `#leaderboard`
  - `#lfg-hub`
  - `#welcome`
  - `#support`
- Click/select-to-get game roles:
  Minecraft, CS2, Valorant, Fortnite, Rocket League, GTA V, Roblox, Call of Duty, Overwatch 2, League of Legends
- Live leaderboard auto-updates once per minute
- Automatic welcome messages
- Interactive LFG Hub
- Economy role shop: `/shop-role add`, `/shop show`, `/shop buy-role`
- Channel guide panels so members understand how to use commands

### IMPORTANT
The v0.3 music guide shows the desired `/play song name` UX, but the current audio engine still accepts direct playable URLs.
The search-by-name music engine is the next module to replace.


See `FEATURES-v0.4.md` for the full setup and feature descriptions.
