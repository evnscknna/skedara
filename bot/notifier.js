import { EmbedBuilder } from 'discord.js';
import { hasBeenAnnounced, markAsAnnounced } from '../db/index.js';

export async function notifyInstantMatches(client, guildId, channelId, matches, game) {
    console.log(`[Notifier] Attempting to notify channel ${channelId} for ${matches.length} matches`);
    const channel = await client.channels.fetch(channelId).catch(err => {
        console.error(`[Notifier] Failed to fetch channel ${channelId}:`, err.message);
        return null;
    });
    if (!channel) return;

    for (const match of matches) {
        console.log(`[Notifier] Processing instant match ${match.id}`);
        // Skip if already announced
        if (await hasBeenAnnounced(guildId, match.id)) {
            continue;
        }

        const mTier = match.tier && match.tier !== 'Unranked' ? ` [${match.tier.toUpperCase()}]` : '';
        const format = match.match_format ? ` (${match.match_format})` : '';
        const series = match.serie_name ? ` ${match.serie_name}` : '';
        const stream = match.stream_url ? ` | [🔴 Watch Live](${match.stream_url})` : '';

        // Build the embed
        const embed = new EmbedBuilder()
            .setTitle(`🚨 Match Starting Soon: ${match.name}`)
            .setDescription(`🎮 **${match.name}**${format}\n🏆 ${match.league_name}${series} - ${match.tournament_name}${mTier}\n⏰ <t:${Math.floor(new Date(match.begin_at).getTime() / 1000)}:f>${stream}`)
            .setColor('#ff0000')
            .setTimestamp();

        if (match.opponents && match.opponents.length > 0) {
            // Find a valid logo
            const logo = match.opponents.find(o => o.image_url)?.image_url;
            if (logo) {
                embed.setThumbnail(logo);
            }
        }

        try {
            const msg = await channel.send({ embeds: [embed] });
            await markAsAnnounced(guildId, channelId, msg.id, match.id, match.begin_at);
        } catch (error) {
            console.error(`Failed to send notification to channel ${channelId}:`, error.message);
        }
    }
}

export async function sendDigest(client, guildId, channelId, matches, game, mode) {
    console.log(`[Notifier] Attempting to send ${mode} digest to channel ${channelId} for ${matches.length} matches`);
    const channel = await client.channels.fetch(channelId).catch(err => {
        console.error(`[Notifier] Failed to fetch channel ${channelId}:`, err.message);
        return null;
    });
    if (!channel) return;

    if (matches.length === 0) return;

    const embed = new EmbedBuilder()
        .setTitle(`🗓️ ${mode === 'daily' ? 'Daily' : 'Weekly'} Esports Digest: ${game.toUpperCase()}`)
        .setColor('#00ff99')
        .setTimestamp();
        
    let description = `Here are the upcoming **${game.toUpperCase()}** matches for the next ${mode === 'daily' ? '24 hours' : '7 days'}:\n\n`;

    for (const match of matches) {
        const time = `<t:${Math.floor(new Date(match.begin_at).getTime() / 1000)}:f>`;
        const mTier = match.tier && match.tier !== 'Unranked' ? ` [${match.tier.toUpperCase()}]` : '';
        const format = match.match_format ? ` (${match.match_format})` : '';
        const series = match.serie_name ? ` ${match.serie_name}` : '';
        const stream = match.stream_url ? ` | [🔴 Watch Live](${match.stream_url})` : '';
        
        const matchLine = `🎮 **${match.name}**${format}\n🏆 ${match.league_name}${series} - ${match.tournament_name}${mTier}\n⏰ ${time}${stream}\n\n`;
        
        // Prevent exceeding embed limits
        if (description.length + matchLine.length > 4000) {
            description += `*...and more matches! Use \`/skedara\` to view all of them.*`;
            break;
        }
        description += matchLine;
    }
    
    embed.setDescription(description);

    try {
        await channel.send({ embeds: [embed] });
        
        for (const match of matches) {
            await markAsAnnounced(guildId, channelId, null, match.id, match.begin_at);
        }
    } catch (error) {
        console.error(`Failed to send digest to channel ${channelId}:`, error.message);
    }
}
