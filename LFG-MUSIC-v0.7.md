# NovaCore v0.7 — LFG Voice + Music Auto-Join

## LFG Party Voice

### Interactive LFG Hub
Run:
`/setup lfg`

When a member chooses a game:
1. HUB creates a private voice room in `LFG PARTIES`.
2. The host gets access.
3. If the host is already in voice, HUB moves them into the party room.
4. The LFG post gets:
   - Join Party
   - Leave
   - Close Party
5. Join Party grants access to the private voice room.
6. If the joining member is already in voice, HUB moves them automatically.
7. Closing the party deletes the private voice channel.

### Slash command
Example:
`/lfg game:Valorant details:Need 2 players slots:5 voice:true`

### Party management
- `/party invite user:@User`
- `/party kick user:@User`
- `/party close`

## Music

The music flow is:
1. Member joins any voice channel.
2. Member runs `/play`.
3. HUB automatically joins that member's current voice channel.
4. Playback controls work from the text channel.

Existing:
- `/join`
- `/play`
- `/playing`
- `/queue`
- `/skip`
- `/pause`
- `/resume`
- `/shuffle`
- `/stop`
- `/leave`
- `/playlists ...`

The current v0.7 player still uses direct playable audio URLs as its playback source.
The next audio-engine upgrade can add a compliant search backend so `/play The Weeknd Blinding Lights` resolves a playable source by name.
