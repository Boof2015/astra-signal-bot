# Astra Signal Bot

A Discord bot for sharing music between people on different players and services.

`/song` posts a card for what you're playing, with links to other services and a scannable Astra Signal. It reads your Discord status, so nobody has to link an account. It supports Astra and Spotify so far.

`/capture` is for adding more players. It privately shows what Discord tells the bot about your music and saves the raw data to `captures/`. Only people with Manage Server can see it.

## Setup

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. On its **Bot** page, turn on **Presence Intent** and copy the bot token.
3. Run `npm install`, then `cp .env.example .env`, and fill in the token and your server's ID.
4. Run `npm start`. The first time, it prints a link for adding the bot to your server.

The player needs to be sending to Discord. In Astra, turn on Discord Rich Presence, which is off by default. For Spotify, connect it under **Connections** in Discord and turn on **Display Spotify as your status**.

## Settings

`STRIP_COLOR` in `.env` sets the color behind the Signal. The bot refuses colors too dark to scan.

## Lookups

When a player leaves out the length, album or cover, the bot searches Deezer's public API for the song and only uses an exact title and artist match.

## Captures

Only the person running `/capture` is captured. Their user ID, Discord session and custom status are left out, and Git ignores the folder.
