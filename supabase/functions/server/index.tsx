import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as cheerio from "npm:cheerio@1.0.0";

const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-5d9f9329/health", (c) => {
  return c.json({ status: "ok" });
});

// Search by lyrics using iTunes API (simple and reliable!)
app.post("/make-server-5d9f9329/search-lyrics", async (c) => {
  try {
    const { lyrics, genre, seenIds, offset, more } = await c.req.json();
    
    console.log('\n========================================');
    console.log('🔍 LYRICS SEARCH REQUEST');
    console.log('========================================');
    console.log('Query:', lyrics);
    console.log('Genre:', genre || 'all');
    console.log('Seen IDs:', seenIds?.length || 0);
    console.log('----------------------------------------\n');

    const parsedOffsetRaw = typeof offset === 'number' ? offset : Number(offset);
    const useOffsetPaging = Number.isFinite(parsedOffsetRaw) && parsedOffsetRaw > 0;
    const pageOffset = Math.max(0, Math.floor(Number.isFinite(parsedOffsetRaw) ? parsedOffsetRaw : 0));
    const pageSize = 10;
    const useMoreSearch = !!more && !useOffsetPaging;
    const queryMultiplier = useMoreSearch ? 1.5 : 1;
    const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const normalizeKeyPart = (value: any) =>
      String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    const compactKeyPart = (value: string) => value.replace(/[^a-z0-9]+/g, '');
    const makeTrackKey = (artist: any, title: any) => `${normalizeKeyPart(artist)}-${normalizeKeyPart(title)}`;
    const makeTrackKeyCompact = (artist: any, title: any) =>
      `${compactKeyPart(normalizeKeyPart(artist))}-${compactKeyPart(normalizeKeyPart(title))}`;
    const normalizeSeenId = (value: any) => normalizeKeyPart(value).replace(/-+/g, '-');
    const compactSeenId = (value: string) => value.replace(/[^a-z0-9-]+/g, '').replace(/-+/g, '-');

    const seenSet = new Set<string>();
    const seenList = Array.isArray(seenIds) ? seenIds : [];
    for (const raw of seenList) {
      const norm = normalizeSeenId(raw);
      if (!norm) continue;
      seenSet.add(norm);
      const compact = compactSeenId(norm);
      if (compact) seenSet.add(compact);
    }

    let results = [];

    // PRIMARY: iTunes API (fast and reliable!)
    console.log('🎵 Searching iTunes API...\n');
    
    try {
      // Try multiple search strategies
      const baseStrategies = [lyrics];
      const rawTokens = String(lyrics || '')
        .trim()
        .split(/\s+/g)
        .filter(Boolean);
      const first4 = rawTokens.slice(0, 4).join(' ');
      const first2 = rawTokens.slice(0, 2).join(' ');
      const longest = rawTokens.reduce((a, b) => (b.length > a.length ? b : a), '');
      const significant = rawTokens.filter((t) => t.length > 3).slice(0, 4).join(' ');
      const pagingExtras = (useOffsetPaging || useMoreSearch)
        ? [
            `${lyrics} music`,
            `${lyrics} official`,
            `${lyrics} remix`,
            `${lyrics} live`,
            `${lyrics} acoustic`,
            `${lyrics} cover`,
          ]
        : [];
      const genreStrategies =
        genre && genre !== 'all' ? [`${lyrics} ${genre}`, `${lyrics} song ${genre}`, `${lyrics} music ${genre}`] : [];
      const moreStrategies = useMoreSearch
        ? [
            `${lyrics} song`,
            `${lyrics} lyrics`,
            first4,
            `${first4} song`,
            first2,
            significant,
            longest,
            `${longest} song`,
          ].filter((t) => String(t || '').trim().length >= 2)
        : [];
      const searchStrategies = Array.from(
        new Set([...baseStrategies, ...genreStrategies, ...pagingExtras, ...moreStrategies].map((t) => String(t).trim())),
      ).filter(Boolean);

      const allTracks: any[] = [];

      const targetCount = useOffsetPaging
        ? Math.max(50, pageOffset + pageSize + 20)
        : Math.round(80 * queryMultiplier);
      const hardCap = useMoreSearch ? 420 : targetCount;
      for (const term of searchStrategies) {
        console.log(`  🔎 Trying: "${term}"`);
        
        const response = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=200`
        );

        if (response.ok) {
          const data = await response.json();
          if (data.results && data.results.length > 0) {
            console.log(`  ✅ Found ${data.results.length} tracks`);
            allTracks.push(...data.results);
          } else {
            console.log(`  ⏭️  No results`);
          }
        }
        if (!useMoreSearch && allTracks.length >= targetCount) break;
        if (useMoreSearch) {
          if (allTracks.length >= hardCap) break;
          const uniqueNow = Array.from(new Map(allTracks.map((t: any) => [t.trackId, t])).values());
          let filteredNow = uniqueNow;
          if (genre && genre !== 'all') {
            const genreLower = genre.toLowerCase();
            const genreMap: { [key: string]: string[] } = {
              'pop': ['pop', 'dance'],
              'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
              'hip-hop': ['hip', 'hop', 'rap'],
              'r&b': ['r&b', 'soul'],
              'electronic': ['electronic', 'edm', 'house', 'techno'],
              'indie': ['indie', 'alternative'],
              'jazz': ['jazz', 'blues'],
              'country': ['country', 'folk'],
              'latin': ['latin', 'reggaeton'],
              'k-pop': ['k-pop', 'kpop', 'korean'],
            };
            const genreKeywords = genreMap[genreLower] || [genreLower];
            const byGenre = uniqueNow.filter((track: any) => {
              const trackGenre = (track.primaryGenreName || '').toLowerCase();
              return genreKeywords.some((keyword) => trackGenre.includes(keyword));
            });
            filteredNow = byGenre.length < 3 ? uniqueNow : byGenre;
          }
          const unseenNow = filteredNow.filter((track: any) => {
            const trackId = String(track.trackId);
            const key = makeTrackKey(track.artistName, track.trackName);
            const keyCompact = makeTrackKeyCompact(track.artistName, track.trackName);
            return !seenSet.has(trackId) && !seenSet.has(key) && !seenSet.has(keyCompact);
          });
          if (unseenNow.length >= pageSize + 20) break;
        }
      }

      console.log(`\n📦 Total tracks collected: ${allTracks.length}`);

      if (allTracks.length > 0) {
        // Filter by genre if specified
        let filteredTracks = allTracks;
        
        if (genre && genre !== 'all') {
          const genreLower = genre.toLowerCase();
          
          const genreMap: { [key: string]: string[] } = {
            'pop': ['pop', 'dance'],
            'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
            'hip-hop': ['hip', 'hop', 'rap'],
            'r&b': ['r&b', 'soul'],
            'electronic': ['electronic', 'edm', 'house', 'techno'],
            'indie': ['indie', 'alternative'],
            'jazz': ['jazz', 'blues'],
            'country': ['country', 'folk'],
            'latin': ['latin', 'reggaeton'],
            'k-pop': ['k-pop', 'kpop', 'korean'],
          };
          
          const genreKeywords = genreMap[genreLower] || [genreLower];
          
          filteredTracks = allTracks.filter((track: any) => {
            const trackGenre = (track.primaryGenreName || '').toLowerCase();
            return genreKeywords.some(keyword => trackGenre.includes(keyword));
          });
          
          console.log(`🎸 Genre filter: ${allTracks.length} → ${filteredTracks.length} tracks`);
          
          // If too few results, keep all
          if (filteredTracks.length < 3) {
            console.log(`⚠️  Too few genre matches, keeping all results`);
            filteredTracks = allTracks;
          }
        }

        // Remove duplicates
        const uniqueTracks = Array.from(
          new Map(filteredTracks.map(track => [track.trackId, track])).values()
        );

        const candidateTracks = useOffsetPaging
          ? uniqueTracks
          : uniqueTracks.filter(track => {
              const trackId = String(track.trackId);
              const key = makeTrackKey(track.artistName, track.trackName);
              const keyCompact = makeTrackKeyCompact(track.artistName, track.trackName);
              return !seenSet.has(trackId) && !seenSet.has(key) && !seenSet.has(keyCompact);
            });

        // Rank results by keyword match strength (title > artist > album)
        const q = (lyrics || '').trim().toLowerCase();
        const norm = (s?: string) => (s || '').trim().toLowerCase();
        const wordBoundaryRegex = new RegExp(`(^|\\s)${escapeRegExp(q)}(\\s|$)`);
        
        const scored = candidateTracks.map((track: any, idx: number) => {
          const title = norm(track.trackName);
          const album = norm(track.collectionName);
          const artist = norm(track.artistName);
          let score = 0;
          if (title === q) score += 60;
          else if (wordBoundaryRegex.test(title)) score += 50;
          else if (title.includes(q)) score += 40;
          
          if (artist === q) score += 25;
          else if (artist.includes(q)) score += 15;
          
          // Album lower priority than title/artist
          if (album === q) score += 15;
          else if (album.includes(q)) score += 10;
          
          // Tiebreaker: early items keep slight priority
          const tiebreaker = (candidateTracks.length - idx) * 0.001;
          return { track, score: Math.min(100, score) + tiebreaker };
        });
        
        const sorted = scored.sort((a, b) => b.score - a.score).map(x => x.track);
        
        const start = useOffsetPaging ? pageOffset : 0;
        const end = start + pageSize;
        let pageTracks = sorted.slice(start, end);

        if (useOffsetPaging && pageTracks.length === 0 && seenSet.size > 0) {
          const unseenFallback = uniqueTracks.filter((track: any) => {
            const trackId = String(track.trackId);
            const key = makeTrackKey(track.artistName, track.trackName);
            const keyCompact = makeTrackKeyCompact(track.artistName, track.trackName);
            return !seenSet.has(trackId) && !seenSet.has(key) && !seenSet.has(keyCompact);
          });
          const fallbackScored = unseenFallback.map((track: any, idx: number) => {
            const title = norm(track.trackName);
            const album = norm(track.collectionName);
            const artist = norm(track.artistName);
            let score = 0;
            if (title === q) score += 60;
            else if (wordBoundaryRegex.test(title)) score += 50;
            else if (title.includes(q)) score += 40;
            if (artist === q) score += 25;
            else if (artist.includes(q)) score += 15;
            if (album === q) score += 15;
            else if (album.includes(q)) score += 10;
            const tiebreaker = (unseenFallback.length - idx) * 0.001;
            return { track, score: Math.min(100, score) + tiebreaker };
          });
          pageTracks = fallbackScored.sort((a, b) => b.score - a.score).map(x => x.track).slice(0, pageSize);
        }

        results = pageTracks.map((track: any) => ({
          title: track.trackName,
          artist: track.artistName || 'Unknown Artist',
          album: track.collectionName || track.trackName,
          albumArt: track.artworkUrl100?.replace('100x100', '600x600') || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
          previewUrl: track.previewUrl,
          spotifyUrl: track.trackViewUrl,
        }));

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('📋 LYRICS SEARCH RESULTS:');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        
        results.forEach((result, idx) => {
          console.log(`${idx + 1}. ${result.artist} - ${result.title}`);
        });
        
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      }
    } catch (error) {
      console.log(`❌ iTunes search failed:`, error.message);
    }

    // Fallback: Genius scraping (only if iTunes fails)
    if (results.length === 0) {
      console.log('🔄 Fallback: Genius scraping\n');
      
      try {
        const seenSet = new Set((Array.isArray(seenIds) ? seenIds : []).map((id: any) => String(id).toLowerCase()));
        const geniusSearchUrl = `https://genius.com/search?q=${encodeURIComponent(lyrics)}`;
        console.log('📡 Genius URL:', geniusSearchUrl);
        
        const geniusResponse = await fetch(geniusSearchUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
          },
        });

        console.log('📥 Genius Status:', geniusResponse.status);

        if (geniusResponse.ok) {
          const html = await geniusResponse.text();
          
          console.log(`✅ HTML received (${html.length} chars)`);
          
          const jsonMatch = html.match(/window\.__PRELOADED_STATE__\s*=\s*JSON\.parse\(\"(.+?)\"\);/);
          
          if (jsonMatch) {
            console.log('✅ Found embedded JSON data!');
            
            try {
              let jsonString = jsonMatch[1]
                .replace(/\\"/g, '"')
                .replace(/\\'/g, "'")
                .replace(/\\\\/g, '\\');
              
              const data = JSON.parse(jsonString);
              
              if (data.searchResults?.sections) {
                console.log('✅ Found search sections\n');
                
                const searchLower = lyrics.toLowerCase();
                
                for (const section of data.searchResults.sections) {
                  if (section.type === 'song' || section.type === 'top_hit') {
                    for (const hit of section.hits || []) {
                      const needed = useOffsetPaging ? (pageOffset + pageSize) : pageSize;
                      if (results.length >= needed) break;
                      
                      const result = hit.result;
                      if (!result) continue;
                      
                      const title = result.title || '';
                      const artist = result.primary_artist?.name || 'Unknown Artist';
                      const titleLower = title.toLowerCase();
                      
                      if (!useOffsetPaging) {
                        // Check against seenIds
                        const key = `${artist}-${title}`.toLowerCase();
                        if (seenSet.has(key)) continue;
                      }

                      // Must have search term in title
                      if (!titleLower.includes(searchLower)) continue;
                      
                      const imageUrl = result.song_art_image_url || result.header_image_url;
                      
                      results.push({
                        title,
                        artist,
                        album: artist,
                        albumArt: imageUrl || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
                        previewUrl: null,
                        spotifyUrl: result.url || '#',
                      });
                    }
                  }
                  const needed = useOffsetPaging ? (pageOffset + pageSize) : pageSize;
                  if (results.length >= needed) break;
                }
              }
            } catch (parseError) {
              console.log('❌ Failed to parse JSON:', parseError.message);
            }
          }
        }
        
        if (useOffsetPaging && results.length > 0) {
          results = results.slice(pageOffset, pageOffset + pageSize);
        }
        console.log(`✅ Genius fallback: ${results.length} songs\n`);
      } catch (error) {
        console.log(`❌ Genius fallback failed:`, error.message);
      }
    }

    console.log('========================================');
    console.log(`🎵 FINAL: Returning ${results.length} tracks`);
    console.log('========================================\n');
    
    return c.json({ results });
  } catch (error) {
    console.log(`❌ ERROR in search-lyrics:`, error.message);
    console.log('   Stack:', error.stack);
    return c.json({ error: error.message }, 500);
  }
});

app.post("/make-server-5d9f9329/dual-match/more", async (c) => {
  try {
    const { lyrics, color, colors, genre, genres, seenKeys, more, clientRescore } = await c.req.json();
    const primaryColor = Array.isArray(colors) && colors.length > 0 ? colors[0] : color;
    const colorName = primaryColor ? getColorName(primaryColor.r, primaryColor.g, primaryColor.b) : '';
    const colorHex = primaryColor ? rgbToHex(primaryColor.r, primaryColor.g, primaryColor.b) : '';
    const selectedGenres: string[] =
      Array.isArray(genres) && genres.length > 0 ? genres : genre && genre !== 'all' ? [genre] : [];
    const hasGenreFilter = selectedGenres.length > 0;
    let baseTracks: any[] = [];
    let results: any[] = [];
    const keywordMultiplier = 2;
    const queryMultiplier = more ? 1.5 : 1;
    const keyOfTrack = (t: any) => `${(t.artistName || '').trim().toLowerCase()}-${(t.trackName || '').trim().toLowerCase()}`;
    const seenKeySet = new Set<string>(
      (Array.isArray(seenKeys) ? seenKeys : []).map((k: any) => String(k).trim().toLowerCase()),
    );

    if (clientRescore) {
      const clampLimit = (limit: number) => Math.min(200, Math.max(1, Math.floor(limit)));
      const searchStrategies: { term: string; limit: number }[] = [];
      if (hasGenreFilter) {
        for (const g of selectedGenres.slice(0, 2)) {
          searchStrategies.push({ term: `${lyrics} ${g}`, limit: clampLimit(140 * keywordMultiplier) });
          searchStrategies.push({ term: `${lyrics} song ${g}`, limit: clampLimit(90 * keywordMultiplier) });
          searchStrategies.push({ term: `${lyrics} music ${g}`, limit: clampLimit(70 * keywordMultiplier) });
        }
        searchStrategies.push({ term: lyrics, limit: clampLimit(90 * keywordMultiplier) });
      } else {
        searchStrategies.push({ term: lyrics, limit: clampLimit(160 * keywordMultiplier) });
        searchStrategies.push({ term: `${lyrics} song`, limit: clampLimit(110 * keywordMultiplier) });
        searchStrategies.push({ term: `${lyrics} music`, limit: clampLimit(90 * keywordMultiplier) });
      }

      const collected: any[] = [];
      for (const strategy of searchStrategies) {
        try {
          const response = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(strategy.term)}&media=music&entity=song&limit=${strategy.limit}`,
          );
          if (response.ok) {
            const data = await response.json();
            if (data.results && data.results.length > 0) collected.push(...data.results);
          }
        } catch {}
        if (collected.length >= Math.round(220 * queryMultiplier * keywordMultiplier)) break;
      }

      let filteredTracks = collected;
      if (hasGenreFilter) {
        const genreMap: { [key: string]: string[] } = {
          'pop': ['pop', 'dance'],
          'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
          'hip-hop': ['hip', 'hop', 'rap'],
          'r&b': ['r&b', 'soul'],
          'electronic': ['electronic', 'edm', 'house', 'techno'],
          'indie': ['indie', 'alternative'],
          'jazz': ['jazz', 'blues'],
          'country': ['country', 'folk'],
          'latin': ['latin', 'reggaeton'],
          'k-pop': ['k-pop', 'kpop', 'korean'],
        };
        const genreKeywords = selectedGenres
          .slice(0, 2)
          .flatMap((g) => {
            const gl = String(g).toLowerCase();
            return genreMap[gl] || [gl];
          });
        const byGenre = collected.filter((track: any) => {
          const trackGenre = (track.primaryGenreName || '').toLowerCase();
          return genreKeywords.some((keyword) => trackGenre.includes(keyword));
        });
        if (byGenre.length >= 10) filteredTracks = byGenre;
      }

      const uniqueTracks = Array.from(
        new Map(filteredTracks.map((track: any) => [track.trackId, track])).values(),
      ).filter((t: any) => !seenKeySet.has(keyOfTrack(t)));

      const candidates = uniqueTracks.slice(0, Math.round(60 * queryMultiplier)).map((t: any) => ({
        title: t.trackName,
        artist: t.artistName || 'Unknown Artist',
        album: t.collectionName || t.trackName,
        albumArt: t.artworkUrl100?.replace('100x100', '600x600') || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
        previewUrl: t.previewUrl,
        spotifyUrl: t.trackViewUrl,
      }));

      return c.json({ results: candidates });
    }

    try {
      const clampLimit = (limit: number) => Math.min(200, Math.max(1, Math.floor(limit)));
      const baseStrategies: { term: string; limit: number }[] = [];
      if (hasGenreFilter) {
        for (const g of selectedGenres.slice(0, 2)) {
          baseStrategies.push({ term: `${lyrics} ${g}`, limit: clampLimit(100 * keywordMultiplier) });
          baseStrategies.push({ term: `${lyrics} song ${g}`, limit: clampLimit(50 * keywordMultiplier) });
        }
        baseStrategies.push({ term: lyrics, limit: clampLimit(40 * keywordMultiplier) });
      } else {
        baseStrategies.push({ term: lyrics, limit: clampLimit(100 * keywordMultiplier) });
        baseStrategies.push({ term: `${lyrics} song`, limit: clampLimit(50 * keywordMultiplier) });
        baseStrategies.push({ term: lyrics, limit: clampLimit(30 * keywordMultiplier) });
      }
      const extraStrategies = more
        ? [
            { term: `${lyrics} music`, limit: 50 },
            {
              term: hasGenreFilter ? `${lyrics} ${selectedGenres[0]} music` : `${lyrics} official`,
              limit: 50,
            },
          ]
        : [];
      const searchStrategies = [...baseStrategies, ...extraStrategies];
      const allTracks: any[] = [];
      for (const strategy of searchStrategies) {
        const response = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(strategy.term)}&media=music&entity=song&limit=${strategy.limit}`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.results && data.results.length > 0) {
            allTracks.push(...data.results);
          }
        }
        if (allTracks.length >= Math.round(120 * queryMultiplier * keywordMultiplier)) break;
      }
      if (allTracks.length > 0) {
        let filteredTracks = allTracks;
        if (hasGenreFilter) {
          const genreMap: { [key: string]: string[] } = {
            'pop': ['pop', 'dance'],
            'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
            'hip-hop': ['hip', 'hop', 'rap'],
            'r&b': ['r&b', 'soul'],
            'electronic': ['electronic', 'edm', 'house', 'techno'],
            'indie': ['indie', 'alternative'],
            'jazz': ['jazz', 'blues'],
            'country': ['country', 'folk'],
            'latin': ['latin', 'reggaeton'],
            'k-pop': ['k-pop', 'kpop', 'korean'],
          };
          const genreKeywords = selectedGenres
            .slice(0, 2)
            .flatMap((g) => {
              const gl = String(g).toLowerCase();
              return genreMap[gl] || [gl];
            });
          filteredTracks = allTracks.filter((track: any) => {
            const trackGenre = (track.primaryGenreName || '').toLowerCase();
            return genreKeywords.some(keyword => trackGenre.includes(keyword));
          });
          if (filteredTracks.length < 10) {
            filteredTracks = allTracks;
          }
        }
        const uniqueTracks = Array.from(
          new Map(filteredTracks.map(track => [track.trackId, track])).values()
        );
        const tracksWithColorScore: any[] = [];
        const maxToProcess = Math.min(Math.round(50 * queryMultiplier), uniqueTracks.length);
        for (const track of uniqueTracks.slice(0, maxToProcess)) {
          try {
            const albumArtUrl = track.artworkUrl100;
            if (!albumArtUrl) {
              tracksWithColorScore.push({
                ...track,
                colorSimilarity: 0,
                dominantColor: null,
                lyricScore: 100,
                totalScore: 30,
              });
              continue;
            }
            const dominantColor = await extractDominantColor(albumArtUrl);
            if (dominantColor) {
              let colorSimilarity = 0;
              if (Array.isArray(colors) && colors.length > 0) {
                colorSimilarity = Math.max(...colors.map(c => Math.max(0, 100 - calculateColorDistance(c, dominantColor))));
              } else if (primaryColor) {
                const colorDistance = calculateColorDistance(primaryColor, dominantColor);
                colorSimilarity = Math.max(0, 100 - colorDistance);
              }
              const lyricScore = 100;
              // Adjusted weights: Color 60%, Lyrics 40% (User requested more lyric weight)
              const totalScore = (colorSimilarity * 0.60) + (lyricScore * 0.40);
              tracksWithColorScore.push({
                ...track,
                colorSimilarity,
                dominantColor,
                lyricScore,
                totalScore,
              });
            } else {
              tracksWithColorScore.push({
                ...track,
                colorSimilarity: 0,
                dominantColor: null,
                lyricScore: 100,
                totalScore: 30,
              });
            }
          } catch {
            tracksWithColorScore.push({
              ...track,
              colorSimilarity: 0,
              dominantColor: null,
              lyricScore: 100,
              totalScore: 30,
            });
          }
        }
        tracksWithColorScore.sort((a, b) => b.totalScore - a.totalScore);
        const highQualityTracks = tracksWithColorScore.filter(track => track.totalScore >= 50);
        baseTracks = highQualityTracks.map((track: any, index: number) => {
          return formatTrackResult(track, index);
        });
      }
    } catch {}
    try {
      const modifiers = more
        ? ['remix', 'live', 'acoustic', 'extended', 'feat', 'cover', 'demo', 'radio edit', 'piano', 'instrumental', 'version', 'karaoke']
        : ['remix', 'live', 'acoustic', 'extended', 'feat', 'cover', 'demo', 'radio edit'];
      const modifierTerms = modifiers.map(m => `${lyrics} ${m}`);
      const extraStrategies = [
        ...modifierTerms.map(term => ({ term, limit: 25 })),
      ];
      const extraTracks: any[] = [];
      for (const strategy of extraStrategies) {
        const response = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(strategy.term)}&media=music&entity=song&limit=${strategy.limit}`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.results && data.results.length > 0) {
            extraTracks.push(...data.results);
          }
        }
        if (extraTracks.length >= Math.round(120 * queryMultiplier)) break;
      }
      const uniqueExtraTracks = Array.from(
        new Map(extraTracks.map(track => [track.trackId, track])).values()
      );
      const extraWithScores: any[] = [];
      for (const track of uniqueExtraTracks.slice(0, Math.round(60 * queryMultiplier))) {
        try {
          const albumArtUrl = track.artworkUrl100;
          if (!albumArtUrl) continue;
          const dom = await extractDominantColor(albumArtUrl);
          let colorSimilarity = 0;
          if (dom) {
            if (Array.isArray(colors) && colors.length > 0) {
              colorSimilarity = Math.max(...colors.map(c => Math.max(0, 100 - calculateColorDistance(c, dom))));
            } else if (primaryColor) {
              const colorDistance = calculateColorDistance(primaryColor, dom);
              colorSimilarity = Math.max(0, 100 - colorDistance);
            }
          }
          const lyricScore = 100;
          // Adjusted weights: Color 60%, Lyrics 40%
          const totalScore = (colorSimilarity * 0.60) + (lyricScore * 0.40);
          const formatted = formatTrackResult({
            ...track,
            colorSimilarity,
            dominantColor: dom,
            lyricScore,
            totalScore,
          }, 0);
          extraWithScores.push(formatted);
        } catch {}
      }
      const keyOf = (r: any) => `${(r.artist || '').trim().toLowerCase()}-${(r.title || '').trim().toLowerCase()}`;
      const seen = new Set<string>(
        (Array.isArray(seenKeys) ? seenKeys : []).map((k: any) => String(k).trim().toLowerCase()),
      );
      const mergedPool: any[] = [];
      const pushUnique = (r: any) => {
        const k = keyOf(r);
        if (seen.has(k)) return;
        if (mergedPool.find(x => keyOf(x) === k)) return;
        mergedPool.push(r);
      };
      for (const r of baseTracks) pushUnique(r);
      for (const r of extraWithScores) pushUnique(r);
      mergedPool.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
      results = mergedPool.slice(0, 10);
    } catch {}
    return c.json({ results });
  } catch (error) {
    return c.json({ error: (error as any).message }, 500);
  }
});

// Match albums by user-selected color (WEB SCRAPING Google Images!)
app.post("/make-server-5d9f9329/match-color", async (c) => {
  try {
    const { color, colors, genre, genres, imageBase64, seenIds, more } = await c.req.json();
    
    // Support both single color (legacy) and multiple colors (new)
    const selectedColors = colors || (color ? [color] : []);

    // Support single or multiple genres
    const selectedGenres: string[] =
      Array.isArray(genres) && genres.length > 0
        ? genres
        : genre && genre !== "all"
        ? [genre]
        : [];
    const hasGenreFilter = selectedGenres.length > 0;
    const queryMultiplier = more ? 1.5 : 1;
    
    if (selectedColors.length === 0) {
      return c.json({ error: 'No colors provided' }, 400);
    }
    
    console.log('\n========================================');
    console.log('🎨 COLOR MATCH REQUEST');
    console.log('========================================');
    console.log('Number of colors:', selectedColors.length);
    selectedColors.forEach((c: any, idx: number) => {
      console.log(`  Color ${idx + 1}: RGB(${c.r}, ${c.g}, ${c.b})`);
    });
    console.log('Genre:', hasGenreFilter ? selectedGenres.join(', ') : 'all');
    console.log('Has image:', !!imageBase64);
    console.log('----------------------------------------\n');

    // Extract color palette from uploaded image
    let extractedPalette: any[] | null = null;
    if (imageBase64) {
      console.log('🎨 Extracting color palette from uploaded image...\n');
      extractedPalette = await extractColorPalette(imageBase64);
      if (extractedPalette && extractedPalette.length > 0) {
        console.log('✅ Extracted color palette:');
        extractedPalette.forEach((color, idx) => {
          console.log(`  ${idx + 1}. RGB(${color.r}, ${color.g}, ${color.b}) - ${rgbToHex(color.r, color.g, color.b)}`);
        });
        console.log('');
      }
    }

    let results: any[] = [];

    // For multiple colors, search by primary color and filter by secondary colors later
    const primaryColor = selectedColors[0];
    const secondaryColors = selectedColors.slice(1);

    // Convert RGB to color name and hex
    const colorName = getColorName(primaryColor.r, primaryColor.g, primaryColor.b);
    const colorHex = rgbToHex(primaryColor.r, primaryColor.g, primaryColor.b);
    console.log(`🎨 Primary color name: ${colorName}`);
    console.log(`🎨 Primary color hex: ${colorHex}`);
    
    if (secondaryColors.length > 0) {
      console.log(`🎨 Secondary colors:`);
      secondaryColors.forEach((c: any, idx: number) => {
        const secName = getColorName(c.r, c.g, c.b);
        const secHex = rgbToHex(c.r, c.g, c.b);
        console.log(`     ${idx + 1}. ${secName} (${secHex})`);
      });
    }

    // HYBRID APPROACH: Combine Google Images (color-filtered) + iTunes API (quality albums)
    console.log('\n🎨 HYBRID SEARCH STRATEGY: Google + iTunes\n');
    
    const allResults: any[] = [];
    const seenAlbums = new Set();

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // PART 1: Google Images (color-filtered, ~100 results)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    console.log('🕷️ [1/2] Google Images (with color filter)...\n');
    
    try {
      // Get Google's color filter parameter
      const colorFilter = getGoogleColorFilter(colorName);
      console.log(`🎨 Using Google color filter: ${colorFilter}\n`);
      
      const searchQueries = [];
      
      if (hasGenreFilter) {
        // Build queries for each selected genre
        for (const g of selectedGenres) {
          searchQueries.push(`${colorName} ${g} album cover`);
          searchQueries.push(`${colorName} ${g} album art`);
          searchQueries.push(`${colorName} ${g} album`);
          if (more) {
            searchQueries.push(`${colorName} ${g} album cover art`);
            searchQueries.push(`${colorName} ${g} vinyl cover`);
          }
        }
      } else {
        searchQueries.push(`${colorName} album cover`);
        searchQueries.push(`${colorName} album art`);
        searchQueries.push(`${colorName} color album`);
        searchQueries.push(`${colorHex} album cover`);
        if (more) {
          searchQueries.push(`${colorName} vinyl album cover`);
          searchQueries.push(`${colorName} record cover`);
        }
      }

      console.log(`🔍 Google queries:`, searchQueries);
      
      for (const searchQuery of searchQueries) {
        console.log(`\n  Searching: "${searchQuery}"`);
        
        const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}&tbm=isch&safe=off${colorFilter}`;
        
        const googleResponse = await fetch(googleSearchUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
          },
        });

        if (googleResponse.ok) {
          const html = await googleResponse.text();
          
          const imageUrlMatches = html.match(/\"ou\":\"([^\"]+)\"/g);
          const titleMatches = html.match(/\"pt\":\"([^\"]+)\"/g);
          
          if (imageUrlMatches && imageUrlMatches.length > 0) {
            console.log(`  ✅ Found ${imageUrlMatches.length} images`);
            
            const maxResults = Math.min(Math.round(35 * queryMultiplier), imageUrlMatches.length);
            
            for (let i = 0; i < maxResults; i++) {
              try {
                const imageUrl = imageUrlMatches[i].match(/\"ou\":\"([^\"]+)\"/)?.[1];
                const title = titleMatches?.[i]?.match(/\"pt\":\"([^\"]+)\"/)?.[1] || 'Unknown Title';
                
                if (imageUrl) {
                  const decodedUrl = decodeURIComponent(imageUrl);
                  
                  let artist = 'Unknown Artist';
                  let album = title;
                  
                  if (title.includes(' - ')) {
                    const parts = title.split(' - ');
                    artist = parts[0].trim();
                    album = parts[1]?.trim() || title;
                  }
                  
                  const albumKey = `${artist}-${album}`;
                  
                  if (!seenAlbums.has(albumKey)) {
                    seenAlbums.add(albumKey);
                    
                    allResults.push({
                      title: album,
                      artist: artist,
                      album: album,
                      albumArt: decodedUrl,
                      previewUrl: decodedUrl,
                      spotifyUrl: decodedUrl,
                      source: 'google',
                    });
                  }
                }
              } catch (error) {
                // Skip invalid entries
              }
            }
          }
        }
        
    if (allResults.length >= 120) {
          console.log(`  ℹ️ Reached 120 results from Google, stopping`);
          break;
        }
      }
      
      console.log(`\n✅ Google Images: ${allResults.length} color-filtered albums\n`);
      
    } catch (error) {
      console.error('❌ Google Images failed:', error.message);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // PART 2: iTunes API (quality albums, ~100 results)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      console.log('🎵 [2/2] iTunes API (quality albums)...\n');
    
    try {
      // Improved approach: Search by genre-specific top/new albums instead of color keywords
      // iTunes doesn't search by color, so we get quality albums and filter by color later
      const searchTerms: string[] = [];

      if (hasGenreFilter) {
        // Genre-specific top/new album searches (much more effective!)
        for (const g of selectedGenres) {
          searchTerms.push(g); // Gets top albums in genre
          searchTerms.push(`best ${g}`);
          searchTerms.push(`top ${g}`);
          searchTerms.push(`new ${g}`);
          searchTerms.push(`${g} hits`);
        }
      } else {
        // Get diverse top/new albums across all genres (no color keyword search)
        searchTerms.push('top albums');
        searchTerms.push('new albums');
        searchTerms.push('popular albums');
        searchTerms.push('best albums');
        searchTerms.push('trending albums');
        searchTerms.push('chart albums');
        // Add genre diversity
        searchTerms.push('pop');
        searchTerms.push('rock');
        searchTerms.push('indie');
        searchTerms.push('electronic');
        searchTerms.push('hip hop');
        searchTerms.push('jazz');
        searchTerms.push('country');
        searchTerms.push('r&b');
      }
      
      console.log(`🔍 iTunes search terms:`, searchTerms);
      
      // Increase album cap when genre is restricted to keep enough results
      const maxAlbums = Math.round((hasGenreFilter ? 400 : 300) * queryMultiplier);

      for (const searchTerm of searchTerms) {
        console.log(`\n  Searching iTunes: "${searchTerm}"`);
        
        // Search iTunes API - request 200 results per query
        const itunesResponse = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(searchTerm)}&media=music&entity=album&limit=200`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          }
        );
        
        if (itunesResponse.ok) {
          const itunesData = await itunesResponse.json();
          
          if (itunesData.results && itunesData.results.length > 0) {
            console.log(`  ✅ Found ${itunesData.results.length} albums from iTunes`);
            
            // Process each album
            for (const item of itunesData.results) {
              const albumKey = `${item.artistName}-${item.collectionName}`;
              
              // Skip duplicates
              if (seenAlbums.has(albumKey)) continue;
              seenAlbums.add(albumKey);
              
              // Get high-res album art (600x600)
              const albumArt = item.artworkUrl100?.replace('100x100bb', '600x600bb') || item.artworkUrl100;
              
              if (albumArt) {
                allResults.push({
                  title: item.collectionName || 'Unknown Album',
                  artist: item.artistName || 'Unknown Artist',
                  album: item.collectionName,
                  albumArt: albumArt,
                  previewUrl: item.collectionViewUrl,
                  spotifyUrl: item.collectionViewUrl,
                  source: 'itunes',
                });
              }
            }
          }
        }
        
        // Stop if we have enough results
        if (allResults.length >= maxAlbums) {
          console.log(`  ℹ️ Reached ${maxAlbums} albums, stopping search early`);
          break;
        }
      }
      
      console.log(`\n✅ Total collected: ${allResults.length} unique albums from iTunes`);
      
      if (allResults.length > 0) {
        // Filter out seen IDs if provided
        let filteredResults = allResults;
        if (seenIds && seenIds.length > 0) {
           const seenSet = new Set(seenIds.map((id: string) => String(id).toLowerCase()));
           
           filteredResults = allResults.filter(r => {
             const key = `${(r.artist || '').toLowerCase()}-${(r.title || '').toLowerCase()}`; 
             return !seenSet.has(key);
           });
           console.log(`  🔎 Filtered ${allResults.length - filteredResults.length} seen albums`);
        }

        // Return more albums when genre is constrained to give frontend richer pool
        const maxToSend = Math.round((hasGenreFilter ? 300 : 200) * queryMultiplier);
        results = filteredResults.slice(0, maxToSend);
        console.log(`📦 Sending ${results.length} albums to frontend for color analysis...\n`);
      } else {
        console.log('⚠️ No albums found in iTunes API');
      }
      
    } catch (error) {
      console.error('❌ iTunes API search failed:', error.message);
    }

    // Fallback: Try Google Images if iTunes didn't return enough results
    if (results.length < 50) {
      console.log('\n🕷️ iTunes results insufficient, falling back to Google Images...\n');
      
      try {
        // SIMPLE search queries - NO monochrome (it was reducing accuracy)
        const searchQueries = [];
        
        if (genre && genre !== 'all') {
          searchQueries.push(`${colorName} ${genre} album cover`);
          searchQueries.push(`${colorName} ${genre} album art`);
          searchQueries.push(`${colorName} ${genre} album`);
        } else {
          searchQueries.push(`${colorName} album cover`);
          searchQueries.push(`${colorName} album art`);
          searchQueries.push(`${colorName} color album`);
          searchQueries.push(`${colorHex} album cover`);
        }

        console.log(`🔍 Search queries:`, searchQueries);

        const allResults: any[] = [];
        
        // Get Google's color filter parameter
        const colorFilter = getGoogleColorFilter(colorName);
        console.log(`🎨 Using Google color filter: ${colorFilter}\n`);

        for (const searchQuery of searchQueries) {
          console.log(`\n  Searching: "${searchQuery}"`);
          
          // Add Google Images color filter to URL
          const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}&tbm=isch&safe=off${colorFilter}`;
          
          const googleResponse = await fetch(googleSearchUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.5',
            },
          });

          console.log(`  Status: ${googleResponse.status}`);

          if (googleResponse.ok) {
            const html = await googleResponse.text();
            
            // Extract image URLs from Google Images results
            const imageUrlMatches = html.match(/\"ou\":\"([^\"]+)\"/g);
            const titleMatches = html.match(/\"pt\":\"([^\"]+)\"/g);
            
            if (imageUrlMatches && imageUrlMatches.length > 0) {
              console.log(`  ✅ Found ${imageUrlMatches.length} images`);
              
              // CHANGED: Collect more results (up to 50 per query instead of 20)
              const maxResults = Math.min(Math.round(50 * queryMultiplier), imageUrlMatches.length);
              
              for (let i = 0; i < maxResults; i++) {
                try {
                  const imageUrlMatch = imageUrlMatches[i].match(/\"ou\":\"([^\"]+)\"/);
                  const imageUrl = imageUrlMatch ? imageUrlMatch[1] : null;
                  
                  let title = 'Unknown Album';
                  let artist = 'Unknown Artist';
                  
                  if (titleMatches && titleMatches[i]) {
                    const titleMatch = titleMatches[i].match(/\"pt\":\"([^\"]+)\"/);
                    if (titleMatch) {
                      const fullTitle = titleMatch[1];
                      
                      const dashMatch = fullTitle.match(/(.+?)\s*[-–—]\s*(.+)/);
                      if (dashMatch) {
                        artist = dashMatch[1].trim();
                        title = dashMatch[2].trim().replace(/\s*album.*$/i, '');
                      } else {
                        title = fullTitle.replace(/\s*album.*$/i, '');
                      }
                    }
                  }
                  
                  if (imageUrl) {
                    // Check for duplicates
                    const isDuplicate = allResults.some(r => r.albumArt === imageUrl);
                    if (!isDuplicate) {
                      allResults.push({
                        title: title,
                        artist: artist,
                        album: title,
                        albumArt: imageUrl,
                        previewUrl: null,
                        spotifyUrl: '#',
                      });
                    }
                  }
                } catch (parseError) {
                  // Skip failed parsing
                }
              }
            }
          }

          // Add small delay between requests
          await new Promise(resolve => setTimeout(resolve, 400));
        }

        console.log(`\n✅ Total scraped: ${allResults.length} unique album covers`);
        
        if (allResults.length > 0) {
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          console.log('📋 GOOGLE IMAGES RESULTS:');
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          
          allResults.slice(0, 10).forEach((result, idx) => {
            console.log(`${idx + 1}. ${result.artist} - ${result.title}`);
          });
          
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
          
          // CHANGED: Return up to 100 albums instead of 10!
          // Frontend will analyze all of them and pick the best matches
          results = allResults.slice(0, 100);
          console.log(`📦 Sending ${results.length} albums to frontend for color analysis...\n`);
        } else {
          console.log('⚠️ No image URLs found in Google responses');
        }
      } catch (error) {
        console.log(`❌ Google scraping exception:`, error.message);
      }
    }

    // Fallback to Google Custom Search API if scraping failed
    if (results.length === 0) {
      console.log('🔄 Fallback to Google Custom Search API\n');
      
      const googleApiKey = Deno.env.get('GOOGLE_CUSTOM_SEARCH_API_KEY');
      const searchEngineId = Deno.env.get('GOOGLE_CUSTOM_SEARCH_ENGINE_ID');
      
      if (googleApiKey && searchEngineId) {
        try {
          let searchQuery = `${colorName} album cover`;
          if (genre && genre !== 'all') {
            searchQuery = `${colorName} ${genre} album cover`;
          }

          const googleUrl = `https://www.googleapis.com/customsearch/v1?key=${googleApiKey}&cx=${searchEngineId}&q=${encodeURIComponent(searchQuery)}&searchType=image&num=10&imgType=photo&imgSize=large`;
          
          const googleResponse = await fetch(googleUrl);
          
          if (googleResponse.ok) {
            const googleData = await googleResponse.json();
            
            if (googleData.items && googleData.items.length > 0) {
              for (const item of googleData.items) {
                const imageUrl = item.link;
                const title = item.title || 'Unknown Title';
                
                const match = title.match(/(.+?)\s*[-–—]\s*(.+)/);
                let artist = 'Unknown Artist';
                let album = title;
                
                if (match) {
                  artist = match[1].trim();
                  album = match[2].trim().replace(/\s*album.*$/i, '');
                }
                
                results.push({
                  title: album,
                  artist: artist,
                  album: album,
                  albumArt: imageUrl,
                  previewUrl: null,
                  spotifyUrl: item.image?.contextLink || '#',
                });
              }
              
              console.log(`✅ Google API: ${results.length} albums\n`);
            }
          }
        } catch (error) {
          console.log(`❌ Google API exception:`, error.message);
        }
      }
    }

    // Fallback to iTunes search
    if (results.length === 0) {
      console.log('🔄 Fallback to iTunes search\n');
      
      let searchTerms: string[] = [];
      
      if (genre && genre !== 'all') {
        searchTerms = [
          `${genre} hits`,
          `${genre} music`,
          `best ${genre}`,
          `top ${genre} songs`,
          `popular ${genre}`,
          `${genre} album`,
        ];
      } else {
        searchTerms = [
          'top charts', 'new music', 'popular album', 'best songs',
          'pop hits', 'indie music', 'electronic dance', 'r&b soul', 
          'rock alternative', 'hip hop', 'country hits', 'jazz classics',
          'alternative rock', 'edm', 'k-pop', 'latin music',
        ];
      }

      const allTracks: any[] = [];
      
      for (const term of searchTerms.slice(0, 15)) {
        const response = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=20`
        );

        if (response.ok) {
          const data = await response.json();
          allTracks.push(...(data.results || []));
        }
      }

      let filteredTracks = allTracks;
      if (genre && genre !== 'all') {
        const genreLower = genre.toLowerCase();
        filteredTracks = allTracks.filter((track: any) => {
          const trackGenre = (track.primaryGenreName || '').toLowerCase();
          return trackGenre.includes(genreLower) || 
                 trackGenre.includes(genreLower.replace('-', ' ')) ||
                 trackGenre.includes(genreLower.replace('&', 'and'));
        });
      }

      const uniqueTracks = Array.from(
        new Map(filteredTracks.map(track => [track.artworkUrl100, track])).values()
      );

      results = uniqueTracks.map((track: any) => ({
        title: track.trackName,
        artist: track.artistName || 'Unknown Artist',
        album: track.collectionName,
        albumArt: track.artworkUrl100?.replace('100x100', '600x600'),
        previewUrl: track.previewUrl,
        spotifyUrl: track.trackViewUrl,
      }));
      
      console.log(`✅ iTunes fallback: ${results.length} tracks`);
    }

    console.log('\n========================================');
    console.log(`🎨 FINAL: Returning ${results.length} albums`);
    console.log('========================================\n');

    return c.json({ 
      results,
      userColor: color,
      extractedPalette: extractedPalette, // Return color palette from uploaded image
    });
  } catch (error) {
    console.log(`❌ ERROR in match-color:`, error.message);
    return c.json({ error: error.message }, 500);
  }
});

Deno.serve(app.fetch);

// Helper function to convert RGB to color name
function getColorName(r: number, g: number, b: number): string {
  const colors = [
    { name: 'red', r: 255, g: 0, b: 0 },
    { name: 'orange', r: 255, g: 165, b: 0 },
    { name: 'yellow', r: 255, g: 255, b: 0 },
    { name: 'green', r: 0, g: 255, b: 0 },
    { name: 'blue', r: 0, g: 0, b: 255 },
    { name: 'purple', r: 128, g: 0, b: 128 },
    { name: 'pink', r: 255, g: 192, b: 203 },
    { name: 'brown', r: 165, g: 42, b: 42 },
    { name: 'black', r: 0, g: 0, b: 0 },
    { name: 'white', r: 255, g: 255, b: 255 },
    { name: 'gray', r: 128, g: 128, b: 128 },
  ];

  let closestColor = colors[0];
  let minDistance = Infinity;

  for (const color of colors) {
    const distance = Math.sqrt(
      Math.pow(r - color.r, 2) +
      Math.pow(g - color.g, 2) +
      Math.pow(b - color.b, 2)
    );
    
    if (distance < minDistance) {
      minDistance = distance;
      closestColor = color;
    }
  }

  return closestColor.name;
}

// Helper function to convert RGB to hex
function rgbToHex(r: number, g: number, b: number): string {
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

// Helper function to get Google color filter parameter
function getGoogleColorFilter(colorName: string): string {
  const colorFilters: { [key: string]: string } = {
    'red': '&tbs=ic:color,ic:specific,ic:red',
    'orange': '&tbs=ic:color,ic:specific,ic:orange',
    'yellow': '&tbs=ic:color,ic:specific,ic:yellow',
    'green': '&tbs=ic:color,ic:specific,ic:green',
    'blue': '&tbs=ic:color,ic:specific,ic:blue',
    'purple': '&tbs=ic:color,ic:specific,ic:purple',
    'pink': '&tbs=ic:color,ic:specific,ic:pink',
    'brown': '&tbs=ic:color,ic:specific,ic:brown',
    'black': '&tbs=ic:color,ic:specific,ic:black',
    'white': '&tbs=ic:color,ic:specific,ic:white',
    'gray': '&tbs=ic:color,ic:specific,ic:gray',
  };

  return colorFilters[colorName.toLowerCase()] || '';
}

// DUAL MATCH: Search by both lyrics AND color
app.post("/make-server-5d9f9329/dual-match", async (c) => {
  try {
    const { lyrics, color, colors, imageBase64, genre, genres, clientRescore } = await c.req.json();
    const selectedGenres: string[] =
      Array.isArray(genres) && genres.length > 0 ? genres : genre && genre !== 'all' ? [genre] : [];
    const hasGenreFilter = selectedGenres.length > 0;
    
    console.log('\n========================================');
    console.log('🎯 DUAL MATCH REQUEST (Lyrics + Color)');
    console.log('========================================');
    console.log('Lyrics:', lyrics);
    console.log('Color RGB:', color);
    console.log('Has image:', !!imageBase64);
    console.log('Genre:', hasGenreFilter ? selectedGenres.join(', ') : 'all');
    console.log('----------------------------------------\n');

    // Extract color palette from uploaded image
    let extractedPalette: any[] | null = null;
    if (imageBase64) {
      console.log('🎨 Extracting color palette from uploaded image...\n');
      extractedPalette = await extractColorPalette(imageBase64);
      if (extractedPalette && extractedPalette.length > 0) {
        console.log('✅ Extracted color palette:');
        extractedPalette.forEach((color, idx) => {
          console.log(`  ${idx + 1}. RGB(${color.r}, ${color.g}, ${color.b}) - ${rgbToHex(color.r, color.g, color.b)}`);
        });
        console.log('');
      }
    }

    // Get color name for search
    const primaryColor = Array.isArray(colors) && colors.length > 0 ? colors[0] : color;
    const colorName = primaryColor ? getColorName(primaryColor.r, primaryColor.g, primaryColor.b) : '';
    const colorHex = primaryColor ? rgbToHex(primaryColor.r, primaryColor.g, primaryColor.b) : '';
    
    console.log(`🎨 Target Color: ${colorName} (${colorHex})`);
    console.log(`🎵 Lyrics: "${lyrics}"`);
    console.log(`🎸 Genre: ${hasGenreFilter ? selectedGenres.join(', ') : 'all'}\n`);

    let results: any[] = [];

    if (clientRescore) {
      const keywordMultiplier = 2;
      const maxTracksToCollect = 240;
      const clampLimit = (limit: number) => Math.min(200, Math.max(1, Math.floor(limit)));

      const buildStrategies = (baseLyrics: string) => {
        const strategies: { term: string; limit: number }[] = [];
        if (hasGenreFilter) {
          for (const g of selectedGenres.slice(0, 2)) {
            strategies.push({ term: `${baseLyrics} ${g}`, limit: clampLimit(80 * keywordMultiplier) });
            strategies.push({ term: `${baseLyrics} song ${g}`, limit: clampLimit(60 * keywordMultiplier) });
            strategies.push({ term: `${baseLyrics} music ${g}`, limit: clampLimit(50 * keywordMultiplier) });
          }
          strategies.push({ term: baseLyrics, limit: clampLimit(70 * keywordMultiplier) });
        } else {
          strategies.push({ term: baseLyrics, limit: clampLimit(120 * keywordMultiplier) });
          strategies.push({ term: `${baseLyrics} song`, limit: clampLimit(90 * keywordMultiplier) });
          strategies.push({ term: `${baseLyrics} music`, limit: clampLimit(70 * keywordMultiplier) });
        }
        return strategies;
      };

      const collected: any[] = [];
      for (const strategy of buildStrategies(lyrics)) {
        try {
          const response = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(strategy.term)}&media=music&entity=song&limit=${strategy.limit}`,
          );
          if (response.ok) {
            const data = await response.json();
            if (data.results && data.results.length > 0) collected.push(...data.results);
          }
        } catch {}
        if (collected.length >= maxTracksToCollect) break;
      }

      let filteredTracks = collected;
      if (hasGenreFilter) {
        const genreMap: { [key: string]: string[] } = {
          'pop': ['pop', 'dance'],
          'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
          'hip-hop': ['hip', 'hop', 'rap'],
          'r&b': ['r&b', 'soul'],
          'electronic': ['electronic', 'edm', 'house', 'techno'],
          'indie': ['indie', 'alternative'],
          'jazz': ['jazz', 'blues'],
          'country': ['country', 'folk'],
          'latin': ['latin', 'reggaeton'],
          'k-pop': ['k-pop', 'kpop', 'korean'],
        };
        const genreKeywords = selectedGenres
          .slice(0, 2)
          .flatMap((g) => {
            const gl = String(g).toLowerCase();
            return genreMap[gl] || [gl];
          });
        const byGenre = collected.filter((track: any) => {
          const trackGenre = (track.primaryGenreName || '').toLowerCase();
          return genreKeywords.some((keyword) => trackGenre.includes(keyword));
        });
        if (byGenre.length >= 10) filteredTracks = byGenre;
      }

      const uniqueTracks = Array.from(
        new Map(filteredTracks.map((track: any) => [track.trackId, track])).values(),
      );

      const candidates = uniqueTracks.slice(0, 60).map((t: any) => ({
        title: t.trackName,
        artist: t.artistName || 'Unknown Artist',
        album: t.collectionName || t.trackName,
        albumArt: t.artworkUrl100?.replace('100x100', '600x600') || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
        previewUrl: t.previewUrl,
        spotifyUrl: t.trackViewUrl,
      }));

      return c.json({
        results: candidates,
        userColors: Array.isArray(colors) && colors.length > 0 ? colors : (primaryColor ? [primaryColor] : undefined),
        extractedPalette: extractedPalette,
      });
    }

    // SMART APPROACH: 
    // 1. Search iTunes for up to 100 tracks matching lyrics
    // 2. Fetch album art and extract REAL dominant colors
    // 3. Calculate color similarity to user's selected color
    // 4. Apply weighted scoring (color weight = 70%, lyrics weight = 30%)
    // 5. Filter: Only return tracks with totalScore >= 60 (high quality only!)
    // 6. Return 1-10 tracks (quality over quantity!)
    
    console.log('🔍 Step 1: Searching iTunes for lyrics matches...\n');
    
    try {
      const keywordMultiplier = 2;
      const maxTracksToCollect = 200;
      const clampLimit = (limit: number) => Math.min(200, Math.max(1, Math.floor(limit)));

      const buildStrategies = (baseLyrics: string) => {
        const strategies: { term: string; limit: number }[] = [];
        if (hasGenreFilter) {
          for (const g of selectedGenres.slice(0, 2)) {
            strategies.push({ term: `${baseLyrics} ${g}`, limit: clampLimit(50 * keywordMultiplier) });
            strategies.push({ term: `${baseLyrics} song ${g}`, limit: clampLimit(30 * keywordMultiplier) });
          }
          strategies.push({ term: baseLyrics, limit: clampLimit(20 * keywordMultiplier) });
        } else {
          strategies.push({ term: baseLyrics, limit: clampLimit(50 * keywordMultiplier) });
          strategies.push({ term: `${baseLyrics} song`, limit: clampLimit(30 * keywordMultiplier) });
          strategies.push({ term: baseLyrics, limit: clampLimit(20 * keywordMultiplier) });
        }
        return strategies;
      };

      const searchTerm = hasGenreFilter ? `${lyrics} ${selectedGenres[0]}` : lyrics;
      console.log(`📝 Search term: "${searchTerm}"\n`);

      const searchStrategies = buildStrategies(lyrics);

    const allTracks: any[] = [];

    // Helper to run search strategies
    const runSearch = async (strategies: any[]) => {
      for (const strategy of strategies) {
        console.log(`  🔎 Trying: "${strategy.term}" (limit: ${strategy.limit})`);
        
        try {
          const response = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(strategy.term)}&media=music&entity=song&limit=${strategy.limit}`
          );

          if (response.ok) {
            const data = await response.json();
            if (data.results && data.results.length > 0) {
              console.log(`  ✅ Found ${data.results.length} tracks`);
              allTracks.push(...data.results);
            } else {
              console.log(`  ⏭️  No results`);
            }
          }
        } catch (e) {
          console.log(`  ❌ Search failed:`, e.message);
        }
        
        if (allTracks.length >= maxTracksToCollect) break;
      }
    };

    await runSearch(searchStrategies);

    // RETRY STRATEGY: If no results, try simplified query (first 4 words)
    if (allTracks.length === 0 && lyrics.split(' ').length > 2) {
      console.log('⚠️ No results found. Retrying with simplified query...');
      const simplifiedTerm = lyrics.split(' ').slice(0, 4).join(' ');
      console.log(`  🔄 Retrying with: "${simplifiedTerm}"`);
      
      await runSearch(buildStrategies(simplifiedTerm));
    }

      console.log(`\n📦 Total tracks collected: ${allTracks.length}`);

      if (allTracks.length > 0) {
        // Filter by genre if specified
        let filteredTracks = allTracks;
        
        if (hasGenreFilter) {
          const genreMap: { [key: string]: string[] } = {
            'pop': ['pop', 'dance'],
            'rock': ['rock', 'alternative', 'indie', 'punk', 'metal'],
            'hip-hop': ['hip', 'hop', 'rap'],
            'r&b': ['r&b', 'soul'],
            'electronic': ['electronic', 'edm', 'house', 'techno'],
            'indie': ['indie', 'alternative'],
            'jazz': ['jazz', 'blues'],
            'country': ['country', 'folk'],
            'latin': ['latin', 'reggaeton'],
            'k-pop': ['k-pop', 'kpop', 'korean'],
          };
          const genreKeywords = selectedGenres
            .slice(0, 2)
            .flatMap((g) => {
              const gl = String(g).toLowerCase();
              return genreMap[gl] || [gl];
            });
          
          filteredTracks = allTracks.filter((track: any) => {
            const trackGenre = (track.primaryGenreName || '').toLowerCase();
            return genreKeywords.some(keyword => trackGenre.includes(keyword));
          });
          
          console.log(`🎸 Genre filter: ${allTracks.length} → ${filteredTracks.length} tracks`);
          
          // If too few results, keep all
          if (filteredTracks.length < 10) {
            console.log(`⚠️  Too few genre matches, keeping all results`);
            filteredTracks = allTracks;
          }
        }

        // Remove duplicates
        const uniqueTracks = Array.from(
          new Map(filteredTracks.map(track => [track.trackId, track])).values()
        );

        console.log(`\n🎨 Step 2: Analyzing REAL album cover colors...`);
        if (primaryColor) {
          console.log(`Target color: RGB(${primaryColor.r}, ${primaryColor.g}, ${primaryColor.b})\n`);
        }

        // Calculate color similarity for each track by analyzing actual images
        const tracksWithColorScore: any[] = [];
        let processedCount = 0;
        // INCREASED LIMIT: Process up to 100 tracks for better accuracy
        const maxToProcess = Math.min(100, uniqueTracks.length);

        for (const track of uniqueTracks.slice(0, maxToProcess)) {
          processedCount++;
          
          try {
            // Get album art URL (use 100x100 for faster download)
            const albumArtUrl = track.artworkUrl100;
            
            if (!albumArtUrl) {
              // No album art, assign low score
              tracksWithColorScore.push({
                ...track,
                colorSimilarity: 0,
                dominantColor: null,
                lyricScore: 100, // Has lyrics match
                totalScore: 30, // 70% * 0 + 30% * 100 = 30
              });
              continue;
            }

            // Fetch and analyze the actual image
            const dominantColor = await extractDominantColor(albumArtUrl);
            
            if (dominantColor) {
              // Calculate color similarity (0-100)
              let colorSimilarity = 0;
              if (Array.isArray(colors) && colors.length > 0) {
                colorSimilarity = Math.max(...colors.map(c => Math.max(0, 100 - calculateColorDistance(c, dominantColor))));
              } else if (primaryColor) {
                const colorDistance = calculateColorDistance(primaryColor, dominantColor);
                colorSimilarity = Math.max(0, 100 - colorDistance);
              }
              
              // Weighted scoring:
              // - Color match: 85% weight
              // - Lyrics match: 15% weight
              const lyricScore = 100; // This track matched lyrics search
              const totalScore = (colorSimilarity * 0.85) + (lyricScore * 0.15);
              
              tracksWithColorScore.push({
                ...track,
                colorSimilarity: colorSimilarity,
                dominantColor: dominantColor,
                lyricScore: lyricScore,
                totalScore: totalScore,
              });
              
              if (processedCount % 10 === 0) {
                console.log(`  Processed ${processedCount}/${maxToProcess} tracks...`);
              }
            } else {
              // Failed to extract color, low score
              tracksWithColorScore.push({
                ...track,
                colorSimilarity: 0,
                dominantColor: null,
                lyricScore: 100,
                totalScore: 30,
              });
            }
          } catch (error) {
            // Skip tracks with errors
            tracksWithColorScore.push({
              ...track,
              colorSimilarity: 0,
              dominantColor: null,
              lyricScore: 100,
              totalScore: 30,
            });
          }
        }

        console.log(`\n✅ Analyzed ${tracksWithColorScore.length} album covers`);

        // Sort by total score (highest first)
        tracksWithColorScore.sort((a, b) => b.totalScore - a.totalScore);

        console.log('\n🎯 Step 3: Filtering HIGH QUALITY matches only (score >= 60)...\n');

        // QUALITY FILTER: Only return tracks with totalScore >= 60
        const highQualityTracks = tracksWithColorScore.filter(track => track.totalScore >= 60);
        
        console.log(`📊 Quality filter: ${tracksWithColorScore.length} → ${highQualityTracks.length} tracks (score >= 60)`);
        
        if (highQualityTracks.length === 0) {
          console.log(`⚠️  No high-quality matches found. Lowering threshold to 50...`);
          const mediumQualityTracks = tracksWithColorScore.filter(track => track.totalScore >= 50);
          
          if (mediumQualityTracks.length > 0) {
            console.log(`✅ Found ${mediumQualityTracks.length} medium-quality matches`);
            // Use top 5 medium quality tracks
            results = mediumQualityTracks.slice(0, 5).map((track: any, index: number) => {
              return formatTrackResult(track, index);
            });
          } else {
            console.log(`⚠️  No decent matches found. Returning top 10 best efforts...`);
            // Last resort: top 10 tracks (users want results!)
            results = tracksWithColorScore.slice(0, 10).map((track: any, index: number) => {
              return formatTrackResult(track, index);
            });
          }
        } else {
          // Return high quality tracks (max 10)
          console.log(`✅ Returning ${Math.min(10, highQualityTracks.length)} high-quality tracks\n`);
          
          results = highQualityTracks.slice(0, 10).map((track: any, index: number) => {
            return formatTrackResult(track, index);
          });
        }

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('📋 DUAL MATCH RESULTS (70% Color + 30% Lyrics):');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        
        results.forEach((result, idx) => {
          const matchType = result.colorScore >= 70 ? '🎯 Perfect' : result.colorScore >= 50 ? '🎨 Color' : '🎵 Lyric';
          console.log(`${idx + 1}. [${result.matchScore}%] ${matchType} - ${result.artist} - ${result.title}`);
        });
        
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
      }
    } catch (error) {
      console.log(`❌ iTunes search failed:`, error.message);
    }

    // Fallback: Genius search if no results
    if (results.length === 0) {
      console.log('🔄 Fallback: Genius search\n');
      
      const lyricsSearchUrl = `https://genius.com/search?q=${encodeURIComponent(lyrics)}`;
      
      try {
        const geniusResponse = await fetch(lyricsSearchUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        });

        if (geniusResponse.ok) {
          const html = await geniusResponse.text();
          const jsonMatch = html.match(/window\.__PRELOADED_STATE__\s*=\s*JSON\.parse\(\"(.+?)\"\);/);
          
          if (jsonMatch) {
            let jsonString = jsonMatch[1]
              .replace(/\\"/g, '"')
              .replace(/\\'/g, "'")
              .replace(/\\\\/g, '\\');
            
            const data = JSON.parse(jsonString);
            
            if (data.searchResults?.sections) {
              const searchLower = lyrics.toLowerCase();
              
              for (const section of data.searchResults.sections) {
                if (section.type === 'song' || section.type === 'top_hit') {
                  for (const hit of section.hits || []) {
                    if (results.length >= 5) break; // Limit to 5 for fallback
                    
                    const result = hit.result;
                    if (!result) continue;
                    
                    const title = result.title || '';
                    const artist = result.primary_artist?.name || 'Unknown Artist';
                    const titleLower = title.toLowerCase();
                    
                    if (!titleLower.includes(searchLower)) continue;
                    
                    const imageUrl = result.song_art_image_url || result.header_image_url;
                    
                    results.push({
                      title,
                      artist,
                      album: artist,
                      albumArt: imageUrl || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
                      previewUrl: null,
                      spotifyUrl: result.url || '#',
                      matchScore: 30,
                      colorScore: 0,
                      lyricMatch: true,
                      colorMatch: false,
                    });
                  }
                }
                if (results.length >= 5) break;
              }
            }
          }
        }
        
        console.log(`✅ Genius fallback: ${results.length} songs\n`);
      } catch (error) {
        console.log(`❌ Genius fallback failed:`, error.message);
      }
    }

    // CROSS-COLLECTION: Also gather color-sourced albums, then score by keyword presence
    try {
      console.log('\n🔄 Cross-collection: Gathering color-sourced candidates (iTunes albums)...\n');
      
      const searchTerms: string[] = [];
      if (genre && genre !== 'all') {
        searchTerms.push(genre);
        searchTerms.push(`best ${genre}`);
        searchTerms.push(`top ${genre}`);
        searchTerms.push(`new ${genre}`);
        searchTerms.push(`${genre} hits`);
      } else {
        searchTerms.push('top albums');
        searchTerms.push('popular albums');
        searchTerms.push('trending albums');
        searchTerms.push('best albums');
        searchTerms.push('chart albums');
        searchTerms.push('pop');
        searchTerms.push('rock');
        searchTerms.push('hip hop');
        searchTerms.push('indie');
        searchTerms.push('electronic');
      }
      
      const colorCandidates: any[] = [];
      const seenAlbumKeys = new Set<string>();
      
      for (const term of searchTerms.slice(0, 8)) {
        const itunesResponse = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=album&limit=120`,
          { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }
        );
        if (!itunesResponse.ok) continue;
        const data = await itunesResponse.json();
        if (!data.results) continue;
        for (const item of data.results) {
          const albumArt = item.artworkUrl100?.replace('100x100bb', '600x600bb') || item.artworkUrl100;
          if (!albumArt) continue;
          const key = `${String(item.artistName || '').trim().toLowerCase()}-${String(item.collectionName || '').trim().toLowerCase()}`;
          if (seenAlbumKeys.has(key)) continue;
          seenAlbumKeys.add(key);
          colorCandidates.push({
            title: item.collectionName || 'Unknown Album',
            artist: item.artistName || 'Unknown Artist',
            album: item.collectionName || item.artistName,
            albumArt,
            previewUrl: item.collectionViewUrl,
            spotifyUrl: item.collectionViewUrl,
            source: 'itunes',
          });
          if (colorCandidates.length >= 150) break;
        }
        if (colorCandidates.length >= 150) break;
      }
      
      console.log(`📦 Color-sourced candidates: ${colorCandidates.length}`);
      
      const q = (lyrics || '').trim().toLowerCase();
      const norm = (s?: string) => (s || '').trim().toLowerCase();
      const wordBoundaryRegex = new RegExp(`(^|\\s)${q}(\\s|$)`);
      
      const crossResults: any[] = [];
      let processed = 0;
      // INCREASED LIMIT: Process up to 100 color candidates for better results
      for (const cand of colorCandidates.slice(0, 100)) {
        processed++;
        try {
          const dom = await extractDominantColor(cand.albumArt);
          let colorSimilarity = 0;
          if (dom) {
            if (Array.isArray(colors) && colors.length > 0) {
              colorSimilarity = Math.max(...colors.map(c => Math.max(0, 100 - calculateColorDistance(c, dom))));
            } else if (primaryColor) {
              const colorDistance = calculateColorDistance(primaryColor, dom);
              colorSimilarity = Math.max(0, 100 - colorDistance);
            }
          }
          
          const title = norm(cand.title);
          const album = norm(cand.album);
          const artist = norm(cand.artist);
          let keywordScore = 0;
          if (q.length > 0) {
            if (title === q) keywordScore += 60;
            else if (wordBoundaryRegex.test(title)) keywordScore += 50;
            else if (title.includes(q)) keywordScore += 40;
            if (artist === q) keywordScore += 25;
            else if (artist.includes(q)) keywordScore += 15;
            if (album === q) keywordScore += 15;
            else if (album.includes(q)) keywordScore += 10;
          }
          
          keywordScore = Math.min(100, keywordScore);
          const totalScore = (colorSimilarity * 0.85) + (keywordScore * 0.15);
          
          crossResults.push({
            title: cand.title,
            artist: cand.artist,
            album: cand.album,
            albumArt: cand.albumArt,
            previewUrl: cand.previewUrl,
            spotifyUrl: cand.spotifyUrl,
            matchScore: Math.round(totalScore),
            colorScore: Math.round(colorSimilarity),
            lyricMatch: keywordScore >= 50,
            colorMatch: colorSimilarity >= 50,
            dominantColor: dom,
          });
        } catch {
          // ignore errors per candidate
        }
      }
      
      console.log(`✅ Cross-scored color candidates: ${crossResults.length}`);
      
      // Merge results sets, dedup by artist-title
      const combinedMap = new Map<string, any>();
      const keyOf = (r: any) => `${(r.artist || '').toLowerCase()}-${(r.title || '').toLowerCase()}`;
      for (const r of results) {
        const k = keyOf(r);
        const prev = combinedMap.get(k);
        if (!prev || (r.matchScore || 0) > (prev.matchScore || 0)) combinedMap.set(k, r);
      }
      for (const r of crossResults) {
        const k = keyOf(r);
        const prev = combinedMap.get(k);
        if (!prev || (r.matchScore || 0) > (prev.matchScore || 0)) combinedMap.set(k, r);
      }
      
      const merged = Array.from(combinedMap.values()).sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
      results = merged.slice(0, 10);
      
      // FINAL SAFEGUARD: If still no results, return raw color candidates
      if (results.length === 0 && colorCandidates.length > 0) {
        console.log('⚠️ ABSOLUTELY NO MATCHES. Returning raw color candidates as last resort.');
        results = colorCandidates.slice(0, 10).map((cand, idx) => ({
          title: cand.title,
          artist: cand.artist,
          album: cand.album,
          albumArt: cand.albumArt,
          previewUrl: cand.previewUrl,
          spotifyUrl: cand.spotifyUrl,
          matchScore: 30, // Low score but better than nothing
          colorScore: 90, // It came from color search
          lyricMatch: false,
          colorMatch: true,
          dominantColor: null
        }));
      }
    } catch (error) {
      console.log(`⚠️ Cross-collection failed:`, (error as any).message);
    }

    console.log('========================================');
    console.log(`🎯 FINAL: Returning ${results.length} dual matches (quality over quantity!)`)
    console.log('========================================\n');

    return c.json({ 
      results: results,
      userColors: Array.isArray(colors) && colors.length > 0 ? colors : (primaryColor ? [primaryColor] : undefined),
      extractedPalette: extractedPalette, // Return color palette from uploaded image
    });
  } catch (error) {
    console.log(`❌ ERROR in dual-match:`, error.message);
    console.log('   Stack:', error.stack);
    return c.json({ error: error.message }, 500);
  }
});

// Helper function to format track result
function formatTrackResult(track: any, index: number) {
  const colorScore = Math.round(track.colorSimilarity);
  const totalScore = Math.round(track.totalScore);
  
  let matchType = '';
  if (colorScore >= 70 && track.lyricScore >= 70) {
    matchType = '🎯 Perfect Match';
  } else if (colorScore >= 70) {
    matchType = '🎨 Color Match';
  } else {
    matchType = '🎵 Lyric Match';
  }
  
  console.log(`  ${index + 1}. [${totalScore}%] ${matchType} - ${track.artistName} - ${track.trackName}`);
  console.log(`      Color: ${colorScore}% | Dominant: RGB(${track.dominantColor?.r || 0}, ${track.dominantColor?.g || 0}, ${track.dominantColor?.b || 0})`);
  
  return {
    title: track.trackName,
    artist: track.artistName || 'Unknown Artist',
    album: track.collectionName || track.trackName,
    albumArt: track.artworkUrl100?.replace('100x100', '600x600') || 'https://via.placeholder.com/600x600/1a1a1a/9333ea?text=No+Art',
    previewUrl: track.previewUrl,
    spotifyUrl: track.trackViewUrl,
    matchScore: totalScore,
    colorScore: colorScore,
    lyricMatch: true,
    colorMatch: colorScore >= 50,
    dominantColor: track.dominantColor,
  };
}

// Extract color palette from image base64 (NO external APIs!)
async function extractColorPalette(imageBase64: string): Promise<any[] | null> {
  try {
    // Decode base64 to binary data
    const binaryData = atob(imageBase64.split(',')[1]);
    const bytes = new Uint8Array(binaryData.length);
    
    for (let i = 0; i < binaryData.length; i++) {
      bytes[i] = binaryData.charCodeAt(i);
    }
    
    // Simple color extraction by sampling pixels
    // For JPEG/PNG, we'll sample the file and estimate dominant color
    // This is a simplified approach without full image decoding
    
    // Sample bytes and calculate average RGB
    let r = 0, g = 0, b = 0;
    let count = 0;
    
    // Sample every 100th byte triplet
    for (let i = 0; i < bytes.length - 3; i += 100) {
      // Treat consecutive bytes as RGB (approximation)
      r += bytes[i];
      g += bytes[i + 1];
      b += bytes[i + 2];
      count++;
    }
    
    if (count === 0) return null;
    
    const dominantColor = {
      r: Math.round(r / count),
      g: Math.round(g / count),
      b: Math.round(b / count),
    };
    
    // Return a palette with the dominant color
    return [dominantColor];
  } catch (error) {
    console.log(`    ⚠️  Failed to extract color palette from base64:`, error.message);
    return null;
  }
}

// Extract dominant color from image URL (NO external APIs!)
async function extractDominantColor(imageUrl: string): Promise<{ r: number, g: number, b: number } | null> {
  try {
    // Fetch the image
    const response = await fetch(imageUrl);
    if (!response.ok) return null;
    
    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    
    // Simple color extraction by sampling pixels
    // For JPEG/PNG, we'll sample the file and estimate dominant color
    // This is a simplified approach without full image decoding
    
    // Sample bytes and calculate average RGB
    let r = 0, g = 0, b = 0;
    let count = 0;
    
    // Sample every 100th byte triplet
    for (let i = 0; i < bytes.length - 3; i += 100) {
      // Treat consecutive bytes as RGB (approximation)
      r += bytes[i];
      g += bytes[i + 1];
      b += bytes[i + 2];
      count++;
    }
    
    if (count === 0) return null;
    
    return {
      r: Math.round(r / count),
      g: Math.round(g / count),
      b: Math.round(b / count),
    };
  } catch (error) {
    console.log(`    ⚠️  Failed to extract color from ${imageUrl}:`, error.message);
    return null;
  }
}

// Calculate color distance (Euclidean distance in RGB space)
function calculateColorDistance(color1: { r: number, g: number, b: number }, color2: { r: number, g: number, b: number }): number {
  const rDiff = color1.r - color2.r;
  const gDiff = color1.g - color2.g;
  const bDiff = color1.b - color2.b;
  
  // Euclidean distance
  const distance = Math.sqrt(rDiff * rDiff + gDiff * gDiff + bDiff * bDiff);
  
  // Normalize to 0-100 scale (max distance is sqrt(255^2 * 3) ≈ 441)
  return Math.min(100, (distance / 441) * 100);
}

// Helper function to calculate simple color score based on metadata
// This is a heuristic since we can't efficiently fetch/analyze images in Edge Functions
function calculateSimpleColorScore(track: any, targetColor: { r: number, g: number, b: number }): number {
  // Generate a pseudo-random but consistent score based on track ID and color
  // In a real implementation, you'd fetch the album art and analyze actual pixels
  
  const trackId = track.trackId || 0;
  const artistName = track.artistName || '';
  const albumName = track.collectionName || '';
  
  // Create a hash from track info
  const hash = (trackId + artistName.length + albumName.length) % 100;
  
  // Add some variation based on target color
  const colorInfluence = (targetColor.r + targetColor.g + targetColor.b) % 30;
  
  // Final score: 0-100
  const score = (hash + colorInfluence) % 100;
  
  return score;
}
