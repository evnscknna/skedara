import { createClient } from '@libsql/client';
import fs from 'fs';

// Ensure the data directory exists
if (!fs.existsSync('./data')) {
    fs.mkdirSync('./data');
}

export const db = createClient({
    url: 'file:./data/bot.db',
});

export async function initDb() {
    // Subscriptions table
    await db.execute(`
        CREATE TABLE IF NOT EXISTS subscriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guild_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            game TEXT NOT NULL,
            tournament_filter TEXT,
            mode TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Announced matches table
    await db.execute(`
        CREATE TABLE IF NOT EXISTS announced (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id TEXT NOT NULL,
            guild_id TEXT NOT NULL,
            start_time_at_announce DATETIME NOT NULL,
            announced_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Run migrations
    try { await db.execute(`ALTER TABLE subscriptions ADD COLUMN team_filter TEXT`); } catch (e) {}
    try { await db.execute(`ALTER TABLE announced ADD COLUMN channel_id TEXT`); } catch (e) {}
    try { await db.execute(`ALTER TABLE announced ADD COLUMN message_id TEXT`); } catch (e) {}
    try { await db.execute(`ALTER TABLE announced ADD COLUMN score_announced INTEGER DEFAULT 0`); } catch (e) {}

    console.log('Database tables initialized.');
}

// --- Subscription Helpers ---

export async function addSubscription(guildId, channelId, game, tournamentFilter, teamFilter, mode) {
    await db.execute({
        sql: `INSERT INTO subscriptions (guild_id, channel_id, game, tournament_filter, team_filter, mode) 
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [guildId, channelId, game, tournamentFilter || null, teamFilter || null, mode]
    });
}

export async function removeSubscription(guildId, channelId, game) {
    await db.execute({
        sql: `DELETE FROM subscriptions WHERE guild_id = ? AND channel_id = ? AND game = ?`,
        args: [guildId, channelId, game]
    });
}

export async function updateSubscriptionMode(guildId, channelId, game, mode) {
    await db.execute({
        sql: `UPDATE subscriptions SET mode = ? WHERE guild_id = ? AND channel_id = ? AND game = ?`,
        args: [mode, guildId, channelId, game]
    });
}

export async function getSubscriptionsForChannel(guildId, channelId) {
    const result = await db.execute({
        sql: `SELECT * FROM subscriptions WHERE guild_id = ? AND channel_id = ?`,
        args: [guildId, channelId]
    });
    return result.rows;
}

// --- Deduplication Helpers ---

export async function hasBeenAnnounced(guildId, matchId) {
    const result = await db.execute({
        sql: `SELECT 1 FROM announced WHERE guild_id = ? AND match_id = ?`,
        args: [guildId, matchId]
    });
    return result.rows.length > 0;
}

export async function markAsAnnounced(guildId, channelId, messageId, matchId, startTime) {
    await db.execute({
        sql: `INSERT INTO announced (guild_id, channel_id, message_id, match_id, start_time_at_announce) 
              VALUES (?, ?, ?, ?, ?)`,
        args: [guildId, channelId || null, messageId || null, matchId, startTime]
    });
}

export async function getPendingScoreMatches() {
    // Only get matches where score hasn't been announced and we have a message ID to reply to
    const result = await db.execute({
        sql: `SELECT * FROM announced WHERE score_announced = 0 AND message_id IS NOT NULL`
    });
    return result.rows;
}

export async function markScoreAnnounced(matchId, guildId) {
    await db.execute({
        sql: `UPDATE announced SET score_announced = 1 WHERE match_id = ? AND guild_id = ?`,
        args: [matchId, guildId]
    });
}
