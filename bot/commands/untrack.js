import { SlashCommandBuilder } from 'discord.js';
import { removeSubscription, getSubscriptionsForChannel } from '../../db/index.js';

export const data = new SlashCommandBuilder()
    .setName('untrack')
    .setDescription('Remove a subscription from this channel')
    .addStringOption(option => 
        option.setName('game')
            .setDescription('The game to stop tracking')
            .setRequired(true));

export async function execute(interaction) {
    const game = interaction.options.getString('game').toLowerCase();
    
    const subs = await getSubscriptionsForChannel(interaction.guildId, interaction.channelId);
    if (!subs.some(sub => sub.game === game)) {
        return interaction.reply({ content: `This channel is not tracking **${game}**.`, ephemeral: true });
    }

    try {
        await removeSubscription(interaction.guildId, interaction.channelId, game);
        await interaction.reply(`Successfully stopped tracking **${game}** in this channel.`);
    } catch (error) {
        console.error(error);
        await interaction.reply({ content: 'There was an error while removing your subscription.', ephemeral: true });
    }
}
