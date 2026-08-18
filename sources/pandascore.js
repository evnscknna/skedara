import axios from 'axios';

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const upcomingCache = new Map();

// Normalize PandaScore response into our internal Match format
function normalizeMatch(match, game) {
    return {
        id: match.id,
        game: game || (match.videogame && match.videogame.slug) || 'unknown', // e.g., 'valorant'
        name: match.name, // e.g., "Team A vs Team B"
        status: match.status, // "not_started", "running", "finished"
        begin_at: match.begin_at, // ISO string
        league_name: match.league?.name || 'Unknown League',
        serie_name: match.serie?.full_name || match.serie?.name || '',
        tournament_name: match.tournament?.name || 'Unknown Tournament',
        tier: match.tournament?.tier || match.league?.tier || 'Unranked', // S, A, B, C, D, Unranked
        region: match.tournament?.region || match.league?.region || 'Global',
        match_format: match.match_type === 'best_of' ? `BO${match.number_of_games}` : match.match_type,
        stream_url: match.streams_list?.find(s => s.main)?.raw_url || match.streams_list?.[0]?.raw_url || null,
        results: match.results || [],
        opponents: match.opponents?.map(op => ({
            id: op.opponent.id,
            name: op.opponent.name,
            acronym: op.opponent.acronym,
            image_url: op.opponent.image_url
        })) || []
    };
}

export async function fetchUpcomingMatches(game) {
    const apiKey = process.env.PANDASCORE_API_KEY;
    if (!apiKey || apiKey === 'your_pandascore_api_key_here' || apiKey === 'mock') {
        console.log(`[Mock Mode] Returning dummy match data for ${game}`);
        const now = new Date();
        return [
            {
                id: `mock-instant-${game}-1`,
                game: game,
                name: 'Team Alpha vs Team Beta',
                status: 'not_started',
                begin_at: new Date(now.getTime() + 15 * 60000).toISOString(), // Starts in 15 mins
                league_name: 'Mock Championship',
                tournament_name: 'Group Stage',
                tier: 'S',
                opponents: []
            }
        ];
    }

    const now = Date.now();
    const cached = upcomingCache.get(game);
    if (cached && now - cached.timestamp < CACHE_TTL) {
        return cached.data;
    }

    try {
        const response = await axios.get(`https://api.pandascore.co/${game}/matches/upcoming`, {
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            params: {
                sort: 'begin_at',
                per_page: 50 // limit to 50 upcoming per game per poll to stay safe
            }
        });

        const rateLimitRemaining = response.headers['x-rate-limit-remaining'];
        if (rateLimitRemaining && parseInt(rateLimitRemaining) < 50) {
            console.warn(`[PandaScore] Rate limit getting low: ${rateLimitRemaining} remaining this hour.`);
        }

        const matches = response.data.map(m => normalizeMatch(m, game));
        upcomingCache.set(game, { data: matches, timestamp: now });
        return matches;
    } catch (error) {
        if (error.response && error.response.status === 429) {
            console.error(`[PandaScore] Rate limit exceeded (429)! Backing off.`);
        } else {
            console.error(`[PandaScore] Error fetching upcoming matches for ${game}:`, error.message);
        }
        return [];
    }
}

export async function fetchMatchesByIds(matchIds) {
    if (!matchIds || matchIds.length === 0) return [];
    const apiKey = process.env.PANDASCORE_API_KEY;
    if (!apiKey || apiKey === 'your_pandascore_api_key_here' || apiKey === 'mock') return [];

    try {
        const response = await axios.get(`https://api.pandascore.co/matches`, {
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            params: {
                'filter[id]': matchIds.join(',')
            }
        });

        return response.data.map(m => normalizeMatch(m, m.videogame?.slug));
    } catch (error) {
        console.error(`[PandaScore] Error fetching matches by IDs:`, error.message);
        return [];
    }
}
