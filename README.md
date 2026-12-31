# Astra Signal Bot

A Discord bot for sharing music between people on different players and services.

`/song` posts a card for what you're playing, with links to other services and a scannable Astra Signal. It reads your Discord status, so nobody has to link an account. It supports Astra, Spotify, and any player shown through [Music Presence](https://musicpresence.app). To share anything else, type a name into the command's `search` box and pick a suggestion.

To share what someone else is playing, use the command's `user` box, or right-click them and choose **Apps > Share their song**. The card says who shared it and how to turn this off, which anyone can do for themselves with `/sharing`. That applies in every server. The bot keeps the user IDs of people who did in `data/opted-out.json`, so back that file up if you move the bot.

`/capture` is for adding more players. It privately shows what Discord tells the bot about your music, or someone else's with its `user` box, and saves the raw data to `data/captures/`. It only exists in the server set as `DISCORD_GUILD_ID`, for people with Manage Server.

## Where it works

The bot can be added to servers, to someone's own account, or both. Adding it to an account makes the commands available in every server and DM that person is in.

| | Server with the bot | Anywhere else |
| --- | --- | --- |
| `/song` with a search | Yes | Yes |
| `/song` for your own music | Yes | Only if you share at least one server with the bot |
| Someone else's music | Yes | Only in servers they're in, and only if they share a server with the bot |

Discord only tells the bot what people are playing in servers it has been added to. Someone else's music is only ever shared in a server they're in, never in DMs. Where the bot isn't in that server, it can't tell if they hide their activity there, so `/sharing` is how they turn it off.

## Setup

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. On its **Bot** page, turn on **Presence Intent** and copy the bot token. On its **Installation** page, turn on both **User Install** and **Guild Install**.
3. Run `npm install`, then `cp .env.example .env`, and fill in the token. Your server's ID is optional and only adds `/capture` there.
4. Run `npm start`. It prints links for adding the bot to a server or to your account.

The player needs to be sending to Discord. In Astra, turn on Discord Rich Presence, which is off by default. For Spotify, connect it under **Connections** in Discord and turn on **Display Spotify as your status**.

## Settings

`STRIP_COLOR` in `.env` sets the color behind the Signal, for example `STRIP_COLOR="#ff5a5f"`. Keep the quotes, because `#` starts a comment in that file. The bot refuses colors too dark to scan.

## Lookups

The `search` box uses Deezer's public API, and sends it what the person types. The bot also uses it when a player leaves out the length, album or cover, and then only accepts an exact title and artist match.

## Music Presence

Music Presence uses a separate Discord application for every player, so the bot gets their names from a list in `assets/music-presence-players.json`. Run `npm run update-players` to pick up players added since. The list comes from [music-presence/media-players](https://github.com/music-presence/media-players) (MIT).

The bot expects the default layout: title, then artist, then album. If someone swaps or combines those lines, the card shows them that way too. Paused songs are only recognized by Music Presence's paused icon, so they look like they're playing for anyone who turned that off.

## Captures

A capture holds everything on the person's Discord activity at that moment, including games, except their custom status. Their user ID and Discord session are left out too, and Git ignores the folder. Someone else is only captured as your server sees them, and not at all if they used `/sharing` to block others.

## Deploy with Docker

The server needs Docker Engine with the Compose plugin. The bot only makes outgoing connections, so there are no ports to open.

1. Put this repository on the server, then run `cp .env.example .env` in it and fill in the token and server ID.
2. Stop any other copy of the bot. Two copies would both try to answer every command.
3. Start it:

```sh
docker compose up -d --build
docker compose logs -f
```

It's running once the log says `Ready`. It starts again by itself after a crash or reboot, unless you stopped it.

To update:

```sh
git pull --ff-only
docker compose up -d --build
```

Opt-outs and captures live in the `signal-data` volume, which survives updates. `docker compose down -v` deletes it, and everyone's opt-out with it.

To bring opt-outs over from another copy, put its `opted-out.json` on the server and run:

```sh
docker compose cp opted-out.json signal:/app/data/opted-out.json
docker compose restart
```

To copy captures off the server:

```sh
docker compose cp signal:/app/data/captures ./captures
```
