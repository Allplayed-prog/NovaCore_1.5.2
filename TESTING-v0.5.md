# NovaCore v0.5 – Ultimate Test Build

This build is designed to be tested inside NovaHub before moving to 24/7 hosting.

## New systems

### Verification
`/setup verification` or `/verify-panel`

Posts a green Verify button. Clicking it gives the `Verified` role.

### Autoroles
- `/autorole add role:@Member`
- `/autorole remove role:@Member`
- `/autorole list`

New members automatically receive configured roles.

### Temporary Voice
`/tempvoice setup`

Creates:
- TEMP VOICE category
- `➕ Join to Create`

Joining the lobby creates a personal voice room and moves the user into it.
The room deletes itself when empty.

### Real Starboard
1. Run `/setup starboard` in the target channel.
2. Optional: `/starboard threshold stars:3`
3. Messages receiving enough ⭐ reactions are reposted to the starboard.
4. Star count updates on the starboard post.

### Server Counters
`/server-counters`

Creates read-only voice channels such as:
- Members: 123
- Online: 42
- In Voice: 7

They refresh automatically.

### Birthday announcements
1. In the birthday channel: `/setup birthday`
2. Member: `/birthday date:10-04`
3. HUB checks birthdays and posts birthday messages.

`/birthday-check` can test the check immediately.

### Interactive tickets
`/ticket-panel`

Panel button:
- Open Ticket

Inside tickets:
- Claim
- Transcript
- Close

Transcript exports up to the latest 100 messages as a TXT file.

### Better Suggestions
Suggestions now have:
- 👍 / 👎 community voting
- Accept button
- Planned button
- Deny button

Staff buttons require Manage Messages.

### Advanced giveaways
- `/giveaway2 start`
- `/giveaway2 reroll`

Giveaways automatically select a random 🎉 entrant when the timer ends.

## Existing systems kept
- interactive shop
- game/self roles
- XP and live leaderboard
- level reward roles
- economy
- welcome/goodbye
- LFG Hub
- counting
- rules
- command/music guides
- moderation
- fun commands
- playlists
- audio URL playback
- reminders
- server stats

## Music
The existing audio player is retained for the test build. Search-by-song-name requires a separate compliant audio source/search backend. We should test all community systems first and replace the music engine after the bot itself is stable.

## Test order
1. `/help`
2. `/setup roles`
3. `/setup shop`
4. `/setup verification`
5. `/ticket-panel`
6. `/tempvoice setup`
7. `/setup starboard`
8. `/starboard threshold stars:2`
9. `/server-counters`
10. `/setup suggestions`
11. `/setup birthday`
12. `/setup leaderboard`
13. `/setup lfg`
14. `/giveaway2 start`
