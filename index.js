import 'dotenv/config';
import { Client, GatewayIntentBits } from 'discord.js';
import { initDb } from './db/index.js';
import { registerCommands, handleInteraction } from './bot/index.js';
import { startScheduler } from './bot/scheduler.js';

// Initialize the Discord client
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('ready', async () => {
    console.log(`Bot is ready! Logged in as ${client.user.tag}`);
    await initDb();
    await registerCommands(client);
    
    // Start polling PandaScore
    startScheduler(client);
});

client.on('interactionCreate', async interaction => {
    await handleInteraction(interaction);
});

client.login(process.env.DISCORD_BOT_TOKEN);

