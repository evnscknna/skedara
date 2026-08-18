import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { REST, Routes, Collection } from 'discord.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize a collection to hold commands
export const commands = new Collection();
const commandsData = [];

// Dynamically load command files
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    // Dynamic import for ES modules
    const command = await import(`file://${filePath}`);
    
    if ('data' in command && 'execute' in command) {
        commands.set(command.data.name, command);
        commandsData.push(command.data.toJSON());
    } else {
        console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
    }
}

export async function registerCommands(client) {
    const rest = new REST().setToken(process.env.DISCORD_BOT_TOKEN);
    const testGuildId = process.env.TEST_GUILD_ID;

    try {
        console.log(`Started refreshing ${commandsData.length} application (/) commands.`);

        let data;
        if (testGuildId) {
            console.log(`Registering to test guild: ${testGuildId}`);
            data = await rest.put(
                Routes.applicationGuildCommands(client.user.id, testGuildId),
                { body: commandsData },
            );
        } else {
            console.log('Registering globally (may take up to an hour to cache across all servers).');
            data = await rest.put(
                Routes.applicationCommands(client.user.id),
                { body: commandsData },
            );
        }

        console.log(`Successfully reloaded ${data.length} application (/) commands.`);
    } catch (error) {
        console.error('Failed to register commands:', error);
    }
}

export async function handleInteraction(interaction) {
    if (!interaction.isChatInputCommand()) return;

    const command = commands.get(interaction.commandName);

    if (!command) {
        console.error(`No command matching ${interaction.commandName} was found.`);
        return;
    }

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(error);
        if (interaction.replied || interaction.deferred) {
            await interaction.followUp({ content: 'There was an error while executing this command!', ephemeral: true });
        } else {
            await interaction.reply({ content: 'There was an error while executing this command!', ephemeral: true });
        }
    }
}
