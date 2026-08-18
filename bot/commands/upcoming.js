import { SlashCommandBuilder } from 'discord.js';

export const data = new SlashCommandBuilder()
    .setName('upcoming')
    .setDescription('View upcoming matches for a game (on-demand lookup)')
    .addStringOption(option => 
        option.setName('game')
            .setDescription('The game to lookup')
            .setRequired(true));

export async function execute(interaction) {
    const game = interaction.options.getString('game').toLowerCase();
    // Stub implementation until Pandascore is wired up
    await interaction.reply(`Fetching upcoming matches for **${game}** is not yet implemented. Stay tuned!`);
}
