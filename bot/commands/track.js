import { SlashCommandBuilder } from 'discord.js';
import { addSubscription, getSubscriptionsForChannel } from '../../db/index.js';

export const data = new SlashCommandBuilder()
    .setName('track')
    .setDescription('Subscribe this channel to a game or tournament')
    .addStringOption(option => 
        option.setName('game')
            .setDescription('The game to track (e.g. valorant, lol, csgo)')
            .setRequired(true))
    .addStringOption(option => 
        option.setName('tournament')
            .setDescription('Optional: Specific tournament ID or name filter')
            .setRequired(false))
    .addStringOption(option => 
        option.setName('team')
            .setDescription('Optional: Track a specific team (acronym or name)')
            .setRequired(false));

export async function execute(interaction) {
    const game = interaction.options.getString('game').toLowerCase();
    const tournament = interaction.options.getString('tournament');
    const team = interaction.options.getString('team');
    
    // Check if already tracking
    const subs = await getSubscriptionsForChannel(interaction.guildId, interaction.channelId);
    if (subs.some(sub => sub.game === game && sub.tournament_filter === (tournament || null) && sub.team_filter === (team || null))) {
        return interaction.reply({ content: `Already tracking **${game}** ${tournament ? `(Tournament: ${tournament})` : ''} ${team ? `(Team: ${team})` : ''} in this channel.`, ephemeral: true });
    }

    try {
        await addSubscription(interaction.guildId, interaction.channelId, game, tournament, team, 'instant');
        await interaction.reply(`Successfully subscribed this channel to **${game}** ${tournament ? `(Tournament: ${tournament})` : ''} ${team ? `(Team: ${team})` : ''}! Notifications will be sent in \`instant\` mode by default.`);
    } catch (error) {
        console.error(error);
        await interaction.reply({ content: 'There was an error while saving your subscription.', ephemeral: true });
    }
}
