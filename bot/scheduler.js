import { db, getPendingScoreMatches, markScoreAnnounced } from '../db/index.js';
import { fetchUpcomingMatches, fetchMatchesByIds } from '../sources/pandascore.js';
import { notifyInstantMatches, sendDigest } from './notifier.js';
import cron from 'node-cron';

let pollIntervalId = null;
let scorePollIntervalId = null;

export function startScheduler(client) {
    const intervalMinutes = parseInt(process.env.POLL_INTERVAL_MINUTES || '15', 10);
    let intervalMs = intervalMinutes * 60 * 1000;
    
    const apiKey = process.env.PANDASCORE_API_KEY;
    if (!apiKey || apiKey === 'your_pandascore_api_key_here' || apiKey === 'mock') {
        console.log(`[Mock Mode] Using dummy data.`);
    }

    console.log(`Starting polling scheduler. Interval: ${intervalMs} ms.`);

    // Run immediately, then set interval for instant matches
    poll(client);
    pollIntervalId = setInterval(() => poll(client), intervalMs);

    // Score checking loop (every 10 minutes)
    checkScores(client);
    scorePollIntervalId = setInterval(() => checkScores(client), 10 * 60 * 1000);

    // Setup Daily Digest
    cron.schedule('0 7 * * *', () => {
        console.log('[Scheduler] Running Daily Digest...');
        runDigest(client, 'daily');
    }, {
        timezone: 'Asia/Ho_Chi_Minh'
    });

    // Setup Weekly Digest
    cron.schedule('0 7 * * 1', () => {
        console.log('[Scheduler] Running Weekly Digest...');
        runDigest(client, 'weekly');
    }, {
        timezone: 'Asia/Ho_Chi_Minh'
    });
}

async function checkScores(client) {
    console.log('[Scheduler] Running score check cycle...');
    try {
        const pending = await getPendingScoreMatches();
        if (pending.length === 0) return;

        // Group by match ID to fetch only once per match (in case multiple channels announced it)
        const matchIds = [...new Set(pending.map(p => p.match_id))];
        
        // Fetch matches from API in chunks of 50 to avoid URL length limits
        const chunkSize = 50;
        const fetchedMatches = [];
        for (let i = 0; i < matchIds.length; i += chunkSize) {
            const chunk = matchIds.slice(i, i + chunkSize);
            const matches = await fetchMatchesByIds(chunk);
            fetchedMatches.push(...matches);
        }

        for (const row of pending) {
            const match = fetchedMatches.find(m => m.id.toString() === row.match_id);
            if (!match) continue;

            // Only announce if the match is completely finished
            if (match.status === 'finished' || match.status === 'canceled') {
                if (match.status === 'finished') {
                    // Try to send the reply
                    try {
                        const channel = await client.channels.fetch(row.channel_id);
                        if (channel) {
                            // Extract scores
                            let resultText = `Match Finished: **${match.name}**\n`;
                            
                            if (match.results && match.results.length === 2 && match.opponents && match.opponents.length === 2) {
                                // Match results to opponents
                                const op1 = match.opponents.find(o => o.id === match.results[0].team_id) || match.opponents[0];
                                const op2 = match.opponents.find(o => o.id === match.results[1].team_id) || match.opponents[1];
                                
                                resultText += `🏁 **${op1.name}** (${match.results[0].score}) - (${match.results[1].score}) **${op2.name}**`;
                            } else {
                                resultText += `🏁 The match has concluded.`;
                            }

                            // If we have a message ID to reply to, use it. Otherwise just send.
                            if (row.message_id) {
                                await channel.send({ content: resultText, reply: { messageReference: row.message_id, failIfNotExists: false } });
                            } else {
                                await channel.send({ content: resultText });
                            }
                        }
                    } catch (err) {
                        console.error(`[Scheduler] Failed to send score for match ${match.id} to channel ${row.channel_id}:`, err.message);
                    }
                }

                // Mark as announced regardless (even if canceled)
                await markScoreAnnounced(row.match_id, row.guild_id);
            }
        }
    } catch (error) {
        console.error('[Scheduler] Error during score check cycle:', error);
    }
}

async function poll(client) {
    console.log('[Scheduler] Running polling cycle...');
    try {
        const result = await db.execute(`SELECT DISTINCT game FROM subscriptions`);
        const games = result.rows.map(row => row.game);

        if (games.length === 0) {
            console.log('[Scheduler] No active subscriptions. Skipping poll.');
            return;
        }

        for (const game of games) {
            const matches = await fetchUpcomingMatches(game);
            
            const now = new Date();
            const threshold = new Date(now.getTime() + 30 * 60000); // 30 mins from now
            
            const allowedTiers = ['s', 'a', 'b', 'unranked']; 

            const upcomingSoon = matches.filter(m => {
                const beginAt = new Date(m.begin_at);
                const isSoon = beginAt <= threshold && beginAt >= new Date(now.getTime() - 2 * 60 * 60000); 
                const isGoodTier = allowedTiers.includes(m.tier.toLowerCase());
                return isSoon && isGoodTier;
            });

            if (upcomingSoon.length === 0) continue;

            const subsResult = await db.execute({
                sql: `SELECT guild_id, channel_id, tournament_filter, team_filter, mode FROM subscriptions WHERE game = ?`,
                args: [game]
            });

            for (const sub of subsResult.rows) {
                let matchesForSub = upcomingSoon;
                if (sub.tournament_filter) {
                    matchesForSub = upcomingSoon.filter(m => 
                        m.tournament_name.toLowerCase().includes(sub.tournament_filter.toLowerCase()) || 
                        m.league_name.toLowerCase().includes(sub.tournament_filter.toLowerCase())
                    );
                }

                if (sub.team_filter) {
                    const query = sub.team_filter.toLowerCase();
                    matchesForSub = matchesForSub.filter(m => {
                        const opps = m.opponents || [];
                        return opps.some(op => op.name.toLowerCase().includes(query) || (op.acronym && op.acronym.toLowerCase().includes(query)));
                    });
                }

                if (matchesForSub.length > 0 && sub.mode === 'instant') {
                    await notifyInstantMatches(client, sub.guild_id, sub.channel_id, matchesForSub, game);
                }
            }
        }
        
    } catch (error) {
        console.error('[Scheduler] Error during polling cycle:', error);
    }
}

async function runDigest(client, mode) {
    try {
        const result = await db.execute({
            sql: `SELECT DISTINCT game FROM subscriptions WHERE mode = ?`,
            args: [mode]
        });
        const games = result.rows.map(row => row.game);

        if (games.length === 0) return;

        const now = new Date();
        const thresholdDays = mode === 'daily' ? 1 : 7;
        const threshold = new Date(now.getTime() + thresholdDays * 24 * 60 * 60 * 1000);
        const allowedTiers = ['s', 'a', 'b', 'unranked'];

        for (const game of games) {
            const matches = await fetchUpcomingMatches(game);
            
            const upcomingMatches = matches.filter(m => {
                const beginAt = new Date(m.begin_at);
                const isWithinWindow = beginAt <= threshold && beginAt >= now;
                const isGoodTier = allowedTiers.includes(m.tier.toLowerCase());
                return isWithinWindow && isGoodTier;
            });

            if (upcomingMatches.length === 0) continue;

            const subsResult = await db.execute({
                sql: `SELECT guild_id, channel_id, tournament_filter, team_filter FROM subscriptions WHERE game = ? AND mode = ?`,
                args: [game, mode]
            });

            for (const sub of subsResult.rows) {
                let matchesForSub = upcomingMatches;
                if (sub.tournament_filter) {
                    matchesForSub = upcomingMatches.filter(m => 
                        m.tournament_name.toLowerCase().includes(sub.tournament_filter.toLowerCase()) || 
                        m.league_name.toLowerCase().includes(sub.tournament_filter.toLowerCase())
                    );
                }

                if (sub.team_filter) {
                    const query = sub.team_filter.toLowerCase();
                    matchesForSub = matchesForSub.filter(m => {
                        const opps = m.opponents || [];
                        return opps.some(op => op.name.toLowerCase().includes(query) || (op.acronym && op.acronym.toLowerCase().includes(query)));
                    });
                }

                if (matchesForSub.length > 0) {
                    await sendDigest(client, sub.guild_id, sub.channel_id, matchesForSub, game, mode);
                }
            }
        }
    } catch (error) {
        console.error(`[Scheduler] Error during ${mode} digest:`, error);
    }
}
