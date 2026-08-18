import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { db } from '../../db/index.js';
import { fetchUpcomingMatches } from '../../sources/pandascore.js';

export const data = new SlashCommandBuilder()
    .setName('skedara')
    .setDescription('Interact with Skedara bot features')
    .addStringOption(option => 
        option.setName('action')
            .setDescription('The action you want to perform')
            .setRequired(true)
            .addChoices(
                { name: 'View Subscriptions', value: 'subscriptions' },
                { name: 'Today\'s Matches', value: 'today' },
                { name: 'This Week\'s Matches', value: 'week' }
            )
    );

export async function execute(interaction) {
    const action = interaction.options.getString('action');
    const guildId = interaction.guildId;
    const channelId = interaction.channelId;

    if (action === 'subscriptions') {
        const result = await db.execute({
            sql: `SELECT game, tournament_filter, mode FROM subscriptions WHERE guild_id = ? AND channel_id = ?`,
            args: [guildId, channelId]
        });

        if (result.rows.length === 0) {
            return interaction.reply({ content: 'No active subscriptions in this channel.', ephemeral: true });
        }

        const embed = new EmbedBuilder()
            .setTitle('📅 Active Subscriptions in this Channel')
            .setColor('#0099ff');

        for (const row of result.rows) {
            const filter = row.tournament_filter ? ` (Filter: ${row.tournament_filter})` : '';
            embed.addFields({ name: row.game.toUpperCase(), value: `Mode: \`${row.mode}\`${filter}`, inline: false });
        }

        return interaction.reply({ embeds: [embed] });
    } else if (action === 'today' || action === 'week') {
        await interaction.deferReply();

        const result = await db.execute({
            sql: `SELECT game, tournament_filter FROM subscriptions WHERE guild_id = ? AND channel_id = ?`,
            args: [guildId, channelId]
        });

        if (result.rows.length === 0) {
            return interaction.editReply('This channel is not tracking any games.');
        }

        const now = new Date();
        const durationHours = action === 'today' ? 24 : 7 * 24;
        const threshold = new Date(now.getTime() + durationHours * 60 * 60000);

        const allMatches = [];
        
        for (const sub of result.rows) {
            const matches = await fetchUpcomingMatches(sub.game);
            let filtered = matches.filter(m => new Date(m.begin_at) <= threshold && new Date(m.begin_at) >= now);

            if (sub.tournament_filter) {
                filtered = filtered.filter(m => 
                    m.tournament_name.toLowerCase().includes(sub.tournament_filter.toLowerCase()) || 
                    m.league_name.toLowerCase().includes(sub.tournament_filter.toLowerCase())
                );
            }
            
            for (const m of filtered) {
                allMatches.push({ ...m, filterGame: sub.game, region: m.region || 'Global' });
            }
        }

        if (allMatches.length === 0) {
            return interaction.editReply(`No upcoming matches scheduled for the tracked games ${action === 'today' ? 'today' : 'this week'}.`);
        }

        const title = action === 'today' ? '📅 Today\'s Matches' : '📅 This Week\'s Matches';

        // Extract options for filters
        const availableGames = [...new Set(allMatches.map(m => m.filterGame))];
        const availableRegions = [...new Set(allMatches.map(m => m.region))].slice(0, 24); // Limit options to 25
        const availableDays = [...new Set(allMatches.map(m => new Date(m.begin_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })))].slice(0, 24);

        let currentFilters = {
            game: availableGames.length > 0 ? availableGames[0] : 'all',
            tier: 'all',
            region: 'all',
            day: 'all',
            teamSearch: ''
        };

        const buildPages = (filters) => {
            let filteredMatches = allMatches;

            if (filters.game !== 'all') {
                filteredMatches = filteredMatches.filter(m => m.filterGame === filters.game);
            }
            
            if (filters.tier !== 'all') {
                filteredMatches = filteredMatches.filter(m => {
                    const tier = m.tier ? m.tier.toLowerCase() : 'unranked';
                    return filters.tier === 'unranked' ? tier === 'unranked' : tier === filters.tier;
                });
            }

            if (filters.region !== 'all') {
                filteredMatches = filteredMatches.filter(m => m.region === filters.region);
            }

            if (filters.teamSearch) {
                const query = filters.teamSearch.toLowerCase();
                filteredMatches = filteredMatches.filter(m => {
                    const opps = m.opponents || [];
                    return opps.some(op => op.name.toLowerCase().includes(query) || (op.acronym && op.acronym.toLowerCase().includes(query)));
                });
            }

            const groupedMatches = {};
            let matchCount = 0;

            for (const m of filteredMatches) {
                const dateObj = new Date(m.begin_at);
                const dateKey = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
                
                if (filters.day !== 'all' && dateKey !== filters.day) continue;

                if (!groupedMatches[dateKey]) groupedMatches[dateKey] = {};
                if (!groupedMatches[dateKey][m.filterGame]) groupedMatches[dateKey][m.filterGame] = [];
                
                groupedMatches[dateKey][m.filterGame].push(m);
                matchCount++;
            }

            let searchDesc = '';
            if (filters.teamSearch) searchDesc = `\n🔍 **Searching for:** \`${filters.teamSearch}\``;

            if (matchCount === 0) {
                return [new EmbedBuilder()
                    .setTitle(title)
                    .setDescription(`No upcoming matches found with the current filters.${searchDesc}`)
                    .setColor('#ff9900')];
            }

            const pages = [];
            for (const [dateKey, games] of Object.entries(groupedMatches)) {
                let currentEmbed = new EmbedBuilder()
                    .setTitle(title)
                    .setDescription(`**${dateKey}**${searchDesc}`)
                    .setColor('#ff9900');
                
                let fieldsAdded = 0;

                for (const [game, gameMatches] of Object.entries(games)) {
                    let currentText = '';
                    let isFirstChunk = true;
                    
                    for (const m of gameMatches) {
                        const time = `<t:${Math.floor(new Date(m.begin_at).getTime() / 1000)}:t>`;
                        const mTier = m.tier && m.tier !== 'Unranked' ? ` [${m.tier.toUpperCase()}]` : '';
                        const format = m.match_format ? ` (${m.match_format})` : '';
                        const series = m.serie_name ? ` ${m.serie_name}` : '';
                        const stream = m.stream_url ? ` | [🔴 Watch Live](${m.stream_url})` : '';
                        
                        const matchLine = `🎮 **${m.name}**${format}\n🏆 ${m.league_name}${series} - ${m.tournament_name}${mTier}\n⏰ ${time}${stream}\n\n`;
                        
                        if (currentText.length + matchLine.length > 950) {
                            currentEmbed.addFields({ name: isFirstChunk ? game.toUpperCase() : '\u200B', value: currentText });
                            isFirstChunk = false;
                            fieldsAdded++;
                            currentText = matchLine;

                            if (fieldsAdded >= 25) {
                                pages.push(currentEmbed);
                                currentEmbed = new EmbedBuilder()
                                    .setTitle(title)
                                    .setDescription(`**${dateKey} (Continued)**${searchDesc}`)
                                    .setColor('#ff9900');
                                fieldsAdded = 0;
                            }
                        } else {
                            currentText += matchLine;
                        }
                    }

                    if (currentText.length > 0) {
                        currentEmbed.addFields({ name: isFirstChunk ? game.toUpperCase() : '\u200B', value: currentText });
                        fieldsAdded++;
                        if (fieldsAdded >= 25) {
                            pages.push(currentEmbed);
                            currentEmbed = new EmbedBuilder()
                                .setTitle(title)
                                .setDescription(`**${dateKey} (Continued)**${searchDesc}`)
                                .setColor('#ff9900');
                            fieldsAdded = 0;
                        }
                    }
                }
                if (fieldsAdded > 0) {
                    pages.push(currentEmbed);
                }
            }

            pages.forEach((page, idx) => {
                page.setFooter({ text: `Page ${idx + 1} of ${pages.length} • Skedara Esports` });
            });

            return pages;
        };

        let pages = buildPages(currentFilters);
        let currentPage = 0;
        
        const getComponents = (pageIdx, filters) => {
            const rows = [];

            if (availableGames.length > 1) {
                const gameOptions = availableGames.map(g => new StringSelectMenuOptionBuilder().setLabel(g.toUpperCase()).setValue(g).setDefault(filters.game === g));
                gameOptions.unshift(new StringSelectMenuOptionBuilder().setLabel('All Games').setValue('all').setDefault(filters.game === 'all'));
                rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('filter_game').setPlaceholder('Filter by Game').addOptions(gameOptions)));
            }

            const tierOptions = [
                new StringSelectMenuOptionBuilder().setLabel('All Tiers').setValue('all').setEmoji('🌍').setDefault(filters.tier === 'all'),
                new StringSelectMenuOptionBuilder().setLabel('S-Tier').setDescription('Major international events').setValue('s').setEmoji('🏆').setDefault(filters.tier === 's'),
                new StringSelectMenuOptionBuilder().setLabel('A-Tier').setDescription('Top regional leagues').setValue('a').setEmoji('🥇').setDefault(filters.tier === 'a'),
                new StringSelectMenuOptionBuilder().setLabel('B-Tier').setDescription('Lower-stakes matches').setValue('b').setEmoji('🥈').setDefault(filters.tier === 'b'),
                new StringSelectMenuOptionBuilder().setLabel('C-Tier').setDescription('Minor tournaments').setValue('c').setEmoji('🥉').setDefault(filters.tier === 'c'),
                new StringSelectMenuOptionBuilder().setLabel('D-Tier').setDescription('Grassroots events').setValue('d').setEmoji('🏅').setDefault(filters.tier === 'd'),
                new StringSelectMenuOptionBuilder().setLabel('Unranked').setDescription('No official tier').setValue('unranked').setEmoji('❓').setDefault(filters.tier === 'unranked')
            ];
            rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('filter_tier').setPlaceholder('Filter by Tier').addOptions(tierOptions)));

            const regionOptions = availableRegions.map(r => new StringSelectMenuOptionBuilder().setLabel(r).setValue(r).setDefault(filters.region === r));
            regionOptions.unshift(new StringSelectMenuOptionBuilder().setLabel('All Regions').setValue('all').setDefault(filters.region === 'all'));
            rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('filter_region').setPlaceholder('Filter by Region').addOptions(regionOptions)));

            const dayOptions = availableDays.map(d => new StringSelectMenuOptionBuilder().setLabel(d).setValue(d).setDefault(filters.day === d));
            dayOptions.unshift(new StringSelectMenuOptionBuilder().setLabel('All Days').setValue('all').setDefault(filters.day === 'all'));
            rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('filter_day').setPlaceholder('Filter by Day').addOptions(dayOptions)));

            const buttons = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('prev').setLabel('◀').setStyle(ButtonStyle.Primary).setDisabled(pageIdx === 0),
                new ButtonBuilder().setCustomId('next').setLabel('▶').setStyle(ButtonStyle.Primary).setDisabled(pageIdx >= pages.length - 1 || pages.length === 0),
                new ButtonBuilder().setCustomId('search_team').setLabel('🔍 Search Team').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId('clear_filters').setLabel('✖ Clear Filters').setStyle(ButtonStyle.Danger).setDisabled(
                    filters.tier === 'all' && filters.region === 'all' && filters.day === 'all' && !filters.teamSearch
                )
            );
            rows.push(buttons);

            return rows;
        };

        const responseMessage = await interaction.editReply({ 
            embeds: [pages[0]], 
            components: getComponents(0, currentFilters)
        });

        const collector = responseMessage.createMessageComponentCollector({ 
            time: 300000 
        });

        collector.on('collect', async i => {
            if (i.user.id !== interaction.user.id) {
                return i.reply({ content: 'These controls are not for you!', ephemeral: true });
            }

            if (i.isStringSelectMenu()) {
                if (i.customId === 'filter_game') currentFilters.game = i.values[0];
                if (i.customId === 'filter_tier') currentFilters.tier = i.values[0];
                if (i.customId === 'filter_region') currentFilters.region = i.values[0];
                if (i.customId === 'filter_day') currentFilters.day = i.values[0];
                
                pages = buildPages(currentFilters);
                currentPage = 0;
                await i.update({ embeds: [pages[currentPage]], components: getComponents(currentPage, currentFilters) });
            } else if (i.isButton()) {
                if (i.customId === 'prev') {
                    currentPage = Math.max(0, currentPage - 1);
                    await i.update({ embeds: [pages[currentPage]], components: getComponents(currentPage, currentFilters) });
                } else if (i.customId === 'next') {
                    currentPage = Math.min(pages.length - 1, currentPage + 1);
                    await i.update({ embeds: [pages[currentPage]], components: getComponents(currentPage, currentFilters) });
                } else if (i.customId === 'clear_filters') {
                    currentFilters.tier = 'all';
                    currentFilters.region = 'all';
                    currentFilters.day = 'all';
                    currentFilters.teamSearch = '';
                    pages = buildPages(currentFilters);
                    currentPage = 0;
                    await i.update({ embeds: [pages[currentPage]], components: getComponents(currentPage, currentFilters) });
                } else if (i.customId === 'search_team') {
                    const modal = new ModalBuilder()
                        .setCustomId('search_team_modal')
                        .setTitle('Search Team');
                    const searchInput = new TextInputBuilder()
                        .setCustomId('team_query')
                        .setLabel('Team Name or Acronym (e.g. SEN)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);
                    modal.addComponents(new ActionRowBuilder().addComponents(searchInput));
                    
                    await i.showModal(modal);
                    
                    try {
                        const modalSubmit = await i.awaitModalSubmit({ time: 60000 });
                        const query = modalSubmit.fields.getTextInputValue('team_query');
                        currentFilters.teamSearch = query;
                        pages = buildPages(currentFilters);
                        currentPage = 0;
                        await modalSubmit.update({ embeds: [pages[currentPage]], components: getComponents(currentPage, currentFilters) });
                    } catch (err) {
                        // Modal timed out or user dismissed it
                    }
                }
            }
        });

        collector.on('end', async () => {
            const disabledComponents = getComponents(currentPage, currentFilters);
            disabledComponents.forEach(row => {
                row.components.forEach(comp => comp.setDisabled(true));
            });
            await interaction.editReply({ components: disabledComponents }).catch(() => {});
        });
    }
}
