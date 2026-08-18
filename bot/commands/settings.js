import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getSubscriptionsForChannel } from '../../db/index.js';

export const data = new SlashCommandBuilder()
    .setName('settings')
    .setDescription('View current esports tracking settings for this channel');

export async function execute(interaction) {
    try {
        const subs = await getSubscriptionsForChannel(interaction.guildId, interaction.channelId);

        const embed = new EmbedBuilder()
            .setTitle('Channel Subscriptions')
            .setColor('#0099ff');

        if (subs.length === 0) {
            embed.setDescription('This channel is currently not tracking any esports titles.');
        } else {
            let description = '';
            for (const sub of subs) {
                description += `**Game:** ${sub.game.toUpperCase()}\n`;
                if (sub.tournament_filter) {
                    description += `**Tournament:** ${sub.tournament_filter}\n`;
                }
                description += `**Mode:** \`${sub.mode}\`\n\n`;
            }
            embed.setDescription(description);
        }

        await interaction.reply({ embeds: [embed] });
    } catch (error) {
        console.error(error);
        await interaction.reply({ content: 'There was an error retrieving settings.', ephemeral: true });
    }
}
