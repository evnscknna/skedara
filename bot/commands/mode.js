import { SlashCommandBuilder } from 'discord.js';
import { updateSubscriptionMode, getSubscriptionsForChannel } from '../../db/index.js';

export const data = new SlashCommandBuilder()
    .setName('mode')
    .setDescription('Change the notification mode for a tracked game')
    .addStringOption(option => 
        option.setName('game')
            .setDescription('The game subscription to update')
            .setRequired(true))
    .addStringOption(option => 
        option.setName('mode')
            .setDescription('The new notification mode')
            .setRequired(true)
            .addChoices(
                { name: 'Instant (As soon as match starts)', value: 'instant' },
                { name: 'Daily Digest', value: 'daily' },
                { name: 'Weekly Digest', value: 'weekly' }
            ));

export async function execute(interaction) {
    const game = interaction.options.getString('game').toLowerCase();
    const mode = interaction.options.getString('mode');
    
    const subs = await getSubscriptionsForChannel(interaction.guildId, interaction.channelId);
    if (!subs.some(sub => sub.game === game)) {
        return interaction.reply({ content: `This channel is not tracking **${game}**. Use \`/track\` first.`, ephemeral: true });
    }

    try {
        await updateSubscriptionMode(interaction.guildId, interaction.channelId, game, mode);
        await interaction.reply(`Updated **${game}** notification mode to \`${mode}\` for this channel.`);
    } catch (error) {
        console.error(error);
        await interaction.reply({ content: 'There was an error while updating the mode.', ephemeral: true });
    }
}
