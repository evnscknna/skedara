<div align="center">
  <img src="avatar.jpg" alt="Skedara Logo" width="150" height="150">
  <h1>Skedara</h1>
  <p><strong>A Discord Esports Companion</strong></p>
</div>

Skedara is a Discord bot that tracks upcoming esports matches, alerts your server when matches are about to begin, and provides a dashboard to browse schedules. It uses the PandaScore API.

## Features

- **Match Alerts:** Pings a channel when an esports match is starting soon, including a stream link and team logos if available.
- **Score Updates:** Replies to the original match announcement with the final score once a match finishes.
- **Dashboard (`/skedara`):** A UI to browse weekly and daily schedules.
- **Filtering:** Filter matches by Game, Tier (S/A/B/C/D), Region, Date, or search for a specific team.
- **Subscriptions:** Track an entire game, a specific tournament, or a specific team.
- **Caching:** In-memory caching to reduce PandaScore API requests.

## Setup & Installation

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v16.14.0 or newer)
- A Discord Bot Token from the [Discord Developer Portal](https://discord.com/developers/applications)
- An API key from [PandaScore](https://pandascore.co/)

### 2. Installation
Clone this repository and install dependencies:
```bash
git clone https://github.com/your-username/skedara.git
cd skedara
npm install
```

### 3. Configuration
Copy the `.env.example` file to `.env` and fill in your credentials:
```bash
cp .env.example .env
```
Inside `.env`:
```env
DISCORD_TOKEN=your_discord_bot_token_here
PANDASCORE_API_KEY=your_pandascore_api_key_here
CLIENT_ID=your_discord_client_id_here
GUILD_ID=your_test_guild_id_here
POLL_INTERVAL_MINUTES=15
```

### 4. Running the Bot
Start the bot normally:
```bash
npm start
```
Or run it in development mode (auto-reloads on file changes):
```bash
npm run dev
```

## Commands

- `/track <game> [tournament] [team]` - Subscribe the current channel to match alerts for a specific game, tournament, or team.
- `/untrack <game>` - Remove tracking for a specific game in the current channel.
- `/mode <game> <mode>` - Change the notification style (`instant`, `daily`, or `weekly`).
- `/skedara <action>` - Open the dashboard to view today's matches, this week's matches, or active subscriptions.

## Credits
Bot avatar drawn by [baobao](https://www.instagram.com/baobao.vfx/).

## License
MIT License.
