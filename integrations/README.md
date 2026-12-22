# Optional HUD data sources

All adapters run separately from Minecraft. The installer never starts them. Use only a server or account you control or have permission to connect. Start with one widget. Enable its switch under Right Shift → More HUD widgets → Library. Do not send access tokens in chat or put them in layouts, source files, command arguments or the feed folder.

## Simple Voice Chat

Install a matching version of Simple Voice Chat with API 2.6.0 or later yourself. Open Library → Servers. The three voice widgets use the public client API for connection, mute and speaking state. Speaker names are limited to players loaded in the current world. Perch does not request microphone access or read voice packets. The dependency is compile-only.

## OBS Studio

Create the directory `config/perch-feeds` inside the active game instance. In OBS, open Tools → Scripts, add [obs.lua](obs.lua), and select that folder. Enable recording, streaming or OBS status under Integrations. The script writes three local status values every two seconds. It never starts or stops recording. Recording and streaming indicators hide when inactive.

## Music and channel counters

For Windows media sessions, enable album cover, progress or playback controls. The transport buttons appear at the bottom of Library → Integrations after enabling playback controls. They operate on the selected Windows media session. Players vary in available metadata, thumbnails and controls.

For web services, use Node 22 or later. Provide only the environment variables for the services you want. Use the provider's authorized credentials. Tokens stay in the local adapter process. The adapter does not implement login or refresh. Restart it with a refreshed token if authorization expires.

| Widgets | Variables | Access |
| --- | --- | --- |
| 202 | SPOTIFY_TOKEN | Spotify Web API currently playing, user-read-currently-playing |
| 206, 207 | TWITCH_CLIENT_ID, TWITCH_TOKEN, TWITCH_BROADCASTER_ID | Twitch Helix stream viewers and total followers |
| 208 | YOUTUBE_KEY, YOUTUBE_CHANNEL_ID | YouTube Data API v3 channel statistics |
| 209 | TIKTOK_TOKEN | TikTok user info with user.info.stats permission |

Run from the repository root in PowerShell, replacing the example directory with your game directory.

```powershell
node integrations/channels.mjs "C:\Games\Perch\Example"
```

## Discord

The optional [Discord worker](discord.mjs) uses a bot in one authorized server. It displays the selected member's presence and voice channel, and a short mention indicator for messages the bot sees. It does not retrieve private messages, display message contents or send messages. Enable the bot's server presence intent. Use a bot token, never a personal account token. Set DISCORD_BOT_TOKEN, DISCORD_GUILD_ID and DISCORD_MEMBER_ID to your bot, authorized server and own member ID. Install discord.js locally inside the integration directory, separately from launcher dependencies.

```powershell
Set-Location integrations
npm.cmd install --prefix . --no-save --package-lock=false discord.js@14
node discord.mjs "C:\Games\Perch\Example"
```

## Feed contract and testing

Adapters write a short UTF-8 line in `config/perch-feeds/<number>.txt`. Only IDs 202–212 use files. Empty, expired and oversized files hide the widget. The 512-byte cap is checked before reading. The next valid sample replaces the old value. Freshness limits are 8 seconds for OBS, 30 seconds for Discord and Spotify, and 120 seconds for audience counters. Stop the worker and remove any files you no longer want. These values include account information and are visible on stream when enabled.

Run `node tests/channels.mjs` to test the adapter against local fixtures. Test OBS and each account separately before streaming. A missing value does not mean zero viewers.
