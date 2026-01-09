import { useState } from 'react';
import { LyricSearchScreen } from './components/LyricSearchScreen';
import { ColorMatchScreen } from './components/ColorMatchScreen';
import { DualMatchScreen } from './components/DualMatchScreen';
import { SearchResultsScreen } from './components/SearchResultsScreen';
import { ResultScreen } from './components/ResultScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { projectId, publicAnonKey } from '/utils/supabase/info';
import { extractDominantColor } from './utils/colorExtractor';
import { extractColorFromUrl, extractPaletteFromUrl, calculateColorSimilarity, calculateMultipleColorSimilarity, calculateMultipleColorSimilarityWithPalette } from './utils/colorMatcher';

type Screen = 'home' | 'lyric-search' | 'color-match' | 'dual-match' | 'search-results' | 'result' | 'loading';
type Mode = 'lyric' | 'color' | 'both';

interface Song {
  title: string;
  artist: string;
  album?: string;
  albumArt: string;
  lyric?: string;
  matchedColor?: string;
  userColor?: string;
  previewUrl?: string;
  spotifyUrl?: string;
  colorSimilarity?: number;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('lyric-search');
  const [mode, setMode] = useState<Mode>('lyric');
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Song[]>([]);
  const [userQuery, setUserQuery] = useState<string>('');
  const [lastDualParams, setLastDualParams] = useState<{
    lyrics?: string;
    color?: { r: number; g: number; b: number } | null;
    colors?: { r: number; g: number; b: number }[];
    genre?: string;
    genres?: string[];
    offset?: number;
  }>({});
  const [seenKeys, setSeenKeys] = useState<string[]>([]);

  const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const normalize = (s?: string) => (s || '').trim().toLowerCase();
  const songKey = (song: { artist?: string; title?: string }) => `${normalize(song.artist)}-${normalize(song.title)}`;

  const fetchJsonWithTimeout = async (url: string, init: RequestInit, timeoutMs: number) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.max(1, Math.floor(timeoutMs)));
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (e: any) {
      return { ok: false, status: 0, data: { error: e?.message || 'Request failed' } };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> => {
    let timeoutId: any;
    const timeoutPromise = new Promise<T>((resolve) => {
      timeoutId = setTimeout(() => resolve(fallback), Math.max(1, Math.floor(timeoutMs)));
    });
    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const createKeywordScorer = (query: string) => {
    const q = normalize(query);
    const stop = new Set([
      'the',
      'a',
      'an',
      'and',
      'or',
      'of',
      'to',
      'in',
      'on',
      'for',
      'with',
      'from',
      'by',
      'at',
      'is',
      'are',
      'am',
      'be',
      'been',
      'being',
    ]);
    const tokenize = (s: string) =>
      normalize(s)
        .split(/[^a-z0-9]+/g)
        .filter((w) => w.length >= 2 && !stop.has(w));
    const qTokens = Array.from(new Set(tokenize(query)));
    const tokenMatch = (a: string, b: string) => a === b || a.startsWith(b) || b.startsWith(a);

    return (song: Song) => {
      if (!q) return 0;

      const title = normalize(song.title);
      const artist = normalize(song.artist);
      const album = normalize(song.album);

      let score = 0;
      if (title === q) score += 100;
      else if (q.length >= 3 && title.includes(q)) score += 82;

      if (score < 90 && qTokens.length > 0) {
        const titleTokens = tokenize(song.title);
        const tokenHits = qTokens.filter((t) => titleTokens.some((st) => tokenMatch(t, st))).length;

        if (tokenHits > 0) {
          const ratio = tokenHits / Math.max(1, qTokens.length);
          score = Math.max(score, Math.min(90, 40 + ratio * 55));
        }

        const titleHits = qTokens.filter((t) => title.includes(t)).length;
        const artistHits = qTokens.filter((t) => artist.includes(t)).length;
        const albumHits = qTokens.filter((t) => album.includes(t)).length;
        score = Math.max(score, Math.min(85, titleHits * 14 + artistHits * 7 + albumHits * 5));

        const bigrams =
          qTokens.length >= 2
            ? qTokens
                .slice(0, 6)
                .map((_, i, arr) => (i < arr.length - 1 ? `${arr[i]} ${arr[i + 1]}` : null))
                .filter(Boolean) as string[]
            : [];
        const bigramHits = bigrams.filter((bg) => title.includes(bg)).length;
        if (bigramHits > 0) score = Math.min(100, score + 10 + bigramHits * 6);
      }

      if (score < 100) {
        if (artist === q) score = Math.max(score, 70);
        if (album === q) score = Math.max(score, 60);
      }

      return Math.max(0, Math.min(100, Math.round(score)));
    };
  };

  const buildLyricVariants = (lyrics: string) => {
    const raw = String(lyrics || '').trim();
    const tokens = raw.split(/\s+/g).filter(Boolean);
    const first4 = tokens.slice(0, 4).join(' ');
    const first2 = tokens.slice(0, 2).join(' ');
    const significant = tokens.filter((t) => t.length > 3).slice(0, 4).join(' ');
    const longest = tokens.reduce((a, b) => (b.length > a.length ? b : a), '');
    const variants = [
      raw,
      `${raw} song`,
      `${raw} music`,
      `${raw} official`,
      `${raw} remix`,
      `${raw} live`,
      `${raw} acoustic`,
      `${raw} cover`,
      `${raw} lyrics`,
      first4,
      `${first4} song`,
      first2,
      significant,
      longest,
      `${longest} song`,
    ]
      .map((v) => String(v || '').trim())
      .filter((v) => v.length >= 2);
    return Array.from(new Set(variants));
  };

  const qualityMet = (songs: any[]) => {
    const list = Array.isArray(songs) ? songs : [];
    const countAbove75 = list.filter((s) => (s.matchScore || 0) >= 75).length;
    const countAbove60 = list.filter((s) => (s.matchScore || 0) >= 60).length;
    return countAbove75 >= 2 && countAbove60 >= 4;
  };

  const mergeTop10 = (a: Song[], b: Song[]) => {
    const merged = [...(a || []), ...(b || [])]
      .sort((x: any, y: any) => (y.matchScore || 0) - (x.matchScore || 0))
      .filter((s, idx, arr) => arr.findIndex((x) => songKey(x) === songKey(s)) === idx)
      .slice(0, 10);
    return merged;
  };

  const searchBothWithDeadline = async (lyrics: string, colors: { r: number; g: number; b: number }[], genre?: string | string[], alreadySeenKeys: string[] = []) => {
    const startTime = Date.now();
    const deadlineMs = 25000;
    const dualBase = `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329`;

    const seenSet = new Set(alreadySeenKeys);
    const addToMap = (map: Map<string, Song>, songs: any[]) => {
      (Array.isArray(songs) ? songs : []).forEach((s: Song) => {
        const k = songKey(s);
        if (!k) return;
        if (!map.has(k)) map.set(k, s);
      });
    };

    const selectedGenres = Array.isArray(genre) ? genre : genre ? [genre] : [];
    const genreVariants = selectedGenres.length > 0 ? [selectedGenres[0], 'all'] : ['all'];

    const payloadForColor = (g?: string) => {
      const payload: any = { colors, more: true, seenIds: alreadySeenKeys };
      if (g && g !== 'all') payload.genre = g;
      if (Array.isArray(genre) && genre.length > 0) payload.genres = genre;
      return payload;
    };

    const payloadForLyrics = (q: string, g?: string) => {
      const payload: any = { lyrics: q, more: true, seenIds: alreadySeenKeys };
      if (g && g !== 'all') payload.genre = g;
      return payload;
    };

    const candidatesMap = new Map<string, Song>();
    let best: Song[] = [];

    for (const g of genreVariants) {
      const remaining = deadlineMs - (Date.now() - startTime);
      if (remaining <= 2500) break;

      const colorResp = await fetchJsonWithTimeout(
        `${dualBase}/match-color`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify(payloadForColor(g)),
        },
        Math.min(10000, remaining),
      );
      if (colorResp.ok) addToMap(candidatesMap, colorResp.data?.results);
    }

    const lyricVariants = buildLyricVariants(lyrics);
    for (const g of genreVariants) {
      for (const q of lyricVariants) {
        const remaining = deadlineMs - (Date.now() - startTime);
        if (remaining <= 2500) break;

        const lyricResp = await fetchJsonWithTimeout(
          `${dualBase}/search-lyrics`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify(payloadForLyrics(q, g)),
          },
          Math.min(10000, remaining),
        );
        if (lyricResp.ok) addToMap(candidatesMap, lyricResp.data?.results);

        const candidates = Array.from(candidatesMap.values()).filter((s) => !seenSet.has(songKey(s)));
        const scored = await scoreBothCandidates(lyrics, colors, candidates, seenSet);
        best = mergeTop10(best, scored as any);
        if (qualityMet(best) || Date.now() - startTime >= deadlineMs) return best;
      }
    }

    return best;
  };

  const scoreBothCandidates = async (
    lyrics: string,
    colors: { r: number; g: number; b: number }[],
    candidates: Song[],
    alreadySeen: Set<string>
  ) => {
    const userColorRgbs: [number, number, number][] = (colors || []).map((c) => [c.r, c.g, c.b] as [number, number, number]);
    const scoreKeyword = createKeywordScorer(lyrics);

    const scored = await Promise.all(
      (candidates || [])
        .filter((s) => !alreadySeen.has(songKey(s)))
        .slice(0, 40)
        .map(async (song) => {
          let colorScore = 0;
          try {
            if (userColorRgbs.length === 1) {
              const albumColorRgb = await withTimeout<[number, number, number] | null>(
                extractColorFromUrl(song.albumArt),
                2500,
                null,
              );
              if (albumColorRgb) colorScore = calculateColorSimilarity(userColorRgbs[0], albumColorRgb);
            } else if (userColorRgbs.length >= 2) {
              const palette = await withTimeout<{ rgb: [number, number, number]; weight: number }[] | null>(
                extractPaletteFromUrl(song.albumArt),
                3200,
                null,
              );
              if (palette) colorScore = calculateMultipleColorSimilarityWithPalette(userColorRgbs.slice(0, 2), palette);
            }
          } catch {
            colorScore = 0;
          }

          const keywordScore = scoreKeyword(song);
          const rawTotal = colorScore * 0.75 + keywordScore * 0.25 + (keywordScore >= 60 ? 6 : 0);
          const finalScore = Math.min(100, Math.round(rawTotal));

          return {
            ...song,
            colorSimilarity: colorScore,
            matchScore: finalScore,
            lyricMatch: keywordScore >= 45,
            colorMatch: colorScore >= 55,
          };
        })
    );

    return scored
      .filter((s) => (s.matchScore || 0) > 0)
      .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0))
      .slice(0, 10);
  };
  const computeKeywordScore = (query: string, song: Song) => {
    const q = normalize(query);
    if (!q) return 0;

    const title = normalize(song.title);
    const album = normalize(song.album);
    const artist = normalize(song.artist);

    const wordBoundaryRegex = new RegExp(`(^|\\s)${escapeRegExp(q)}(\\s|$)`);

    let score = 0;

    if (title === q) score += 100;
    else if (wordBoundaryRegex.test(title)) score += 90;
    else if (title.includes(q)) score += 80;

    if (artist === q) score += 30;
    else if (artist.includes(q)) score += 15;

    if (album === q) score += 20;
    else if (album.includes(q)) score += 10;

    return Math.min(100, score);
  };

  
  const handleSwitchMode = (selectedMode: Mode) => {
    setMode(selectedMode);
    if (selectedMode === 'lyric') {
      setScreen('lyric-search');
    } else if (selectedMode === 'color') {
      setScreen('color-match');
    } else {
      setScreen('dual-match');
    }
  };

  const handleLyricSearch = async (lyrics: string, genre?: string) => {
    setScreen('loading');
    setUserQuery(lyrics);
    
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/search-lyrics`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ lyrics, genre }),
        }
      );

      const data = await response.json();
      
      if (!response.ok) {
        console.error('Search lyrics error response:', data);
        throw new Error(data.error || 'Failed to search lyrics');
      }
      
      if (data.results && data.results.length > 0) {
        // Add query to all results
        const resultsWithLyrics = data.results.map((song: Song) => ({
          ...song,
          lyric: lyrics,
        }));

        // Prioritize exact/strong matches in title over genre-only matches
        const q = lyrics.trim().toLowerCase();
        const normalize = (s?: string) => (s || '').trim().toLowerCase();
        const wordBoundaryRegex = new RegExp(`(^|\\s)${escapeRegExp(q)}(\\s|$)`);
        const scored = resultsWithLyrics.map((s, idx) => {
          const title = normalize(s.title);
          const album = normalize(s.album);
          const artist = normalize(s.artist);
          let score = 0;
          if (title === q) score += 100;
          else if (wordBoundaryRegex.test(title)) score += 90;
          else if (title.includes(q)) score += 80;
          if (album === q) score += 40;
          else if (album.includes(q)) score += 25;
          if (artist === q) score += 30;
          else if (artist.includes(q)) score += 15;
          
          score = Math.min(100, score);
          
          // slight bonus to earlier iTunes results to keep stable order among equals
          const tiebreaker = (resultsWithLyrics.length - idx) * 0.001;
          return { s, score: score + tiebreaker };
        });
        const sorted = scored.sort((a, b) => b.score - a.score).map(x => x.s);
        
        setSearchResults(sorted);
        setLastDualParams({ lyrics, genre, offset: 0 });
        const keys = sorted.map(songKey);
        setSeenKeys(keys);
        setScreen('search-results');
      } else {
        alert('No songs found. Try different lyrics or genre!');
        setScreen('lyric-search');
      }
    } catch (error) {
      console.error('Error searching lyrics:', error);
      alert(`Failed to search: ${error.message}`);
      setScreen('lyric-search');
    }
  };

  const handlePhotoUpload = async (file: File, genre?: string) => {
    setScreen('loading');
    
    // Create preview URL
    const reader = new FileReader();
    reader.onload = async (e) => {
      const imageUrl = e.target?.result as string;
      setUploadedImage(imageUrl);

      try {
        // Convert image to base64 (remove data:image/...;base64, prefix)
        const base64Image = imageUrl.split(',')[1];

        // Send to backend for Vision AI analysis
        const matchResponse = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/match-color`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify({ imageBase64: base64Image, genre }),
          }
        );

        const matchData = await matchResponse.json();
        
        if (!matchResponse.ok) {
          console.error('Match color error response:', matchData);
          throw new Error(matchData.error || 'Failed to match colors');
        }

        if (matchData.results && matchData.results.length > 0) {
          console.log(`Found ${matchData.results.length} tracks from backend`);
          
          // Get user's dominant color using ColorThief as fallback
          let userColorRgbs: [number, number, number][] = [];
          
          if (matchData.userColors && matchData.userColors.length > 0) {
            // Use Vision API colors if available
            userColorRgbs = matchData.userColors.map((c: any) => 
              [c.r, c.g, c.b] as [number, number, number]
            );
            console.log('Using Vision AI colors:', userColorRgbs);
          } else {
            // Fallback to ColorThief
            console.log('Vision AI colors not available, using ColorThief fallback');
            const colorRgb = await extractDominantColor(file);
            const r = parseInt(colorRgb.slice(1, 3), 16);
            const g = parseInt(colorRgb.slice(3, 5), 16);
            const b = parseInt(colorRgb.slice(5, 7), 16);
            userColorRgbs = [[r, g, b]];
            console.log('ColorThief color:', userColorRgbs[0]);
          }
          
          // Extract colors from all album covers and calculate similarity
          // Use the same hybrid approach as manual color selection
          const songsWithColors = await Promise.all(
            matchData.results.map(async (song: Song) => {
              try {
                let similarity: number;
                if (userColorRgbs.length === 1) {
                  const albumColorRgb = await extractColorFromUrl(song.albumArt);
                  similarity = calculateColorSimilarity(userColorRgbs[0], albumColorRgb);
                } else {
                  const palette = await extractPaletteFromUrl(song.albumArt);
                  similarity = calculateMultipleColorSimilarityWithPalette(userColorRgbs, palette);
                }
                
                console.log(`${song.title} - similarity: ${similarity.toFixed(1)}`);
                
                return {
                  ...song,
                  colorSimilarity: similarity,
                };
              } catch (error) {
                console.error(`Failed to extract color from ${song.title}:`, error);
                return {
                  ...song,
                  colorSimilarity: 0,
                };
              }
            })
          );
          
          // Sort by color similarity (highest first)
          const sortedSongs = songsWithColors.sort((a, b) => 
            (b.colorSimilarity || 0) - (a.colorSimilarity || 0)
          );
          
          // Take top 10 matches
          const topMatches = sortedSongs.slice(0, 10);
          
          console.log('Top 10 matches:', topMatches.map(s => 
            `${s.title} (${s.colorSimilarity?.toFixed(1)})`
          ));
          
          setSearchResults(topMatches);
          const keys = topMatches.map(songKey);
          setSeenKeys(keys);
          setLastDualParams({
            colors: userColorRgbs.map(([r, g, b]) => ({ r, g, b })),
            genre,
          });
          setScreen('search-results');
        } else {
          alert('No matching songs found. Try a different photo or genre!');
          setScreen('color-match');
        }
      } catch (error) {
        console.error('Error processing image:', error);
        alert(`Failed to process image: ${error.message}`);
        setScreen('color-match');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleColorSelect = async (
    colors: { r: number; g: number; b: number }[],
    genre?: string | string[]
  ) => {
    setScreen('loading');
    
    // Display query based on number of colors
    if (colors.length === 1) {
      setUserQuery(`RGB(${colors[0].r}, ${colors[0].g}, ${colors[0].b})`);
    } else {
      setUserQuery(`${colors.length} Colors: ${colors.map(c => `RGB(${c.r}, ${c.g}, ${c.b})`).join(' + ')}`);
    }

    try {
      // Build payload with support for single or multiple genres
      const payload: any = { colors };
      if (Array.isArray(genre)) {
        if (genre.length > 0) {
          payload.genres = genre;
          // For backward compatibility on the server (fallback paths),
          // also send the first genre as a single string.
          payload.genre = genre[0];
        }
      } else if (genre) {
        payload.genre = genre;
      }

      // Send selected colors to backend
      const matchResponse = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/match-color`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const matchData = await matchResponse.json();
      
      if (!matchResponse.ok) {
        console.error('Match color error response:', matchData);
        throw new Error(matchData.error || 'Failed to match colors');
      }

      if (matchData.results && matchData.results.length > 0) {
        console.log(`Found ${matchData.results.length} tracks from backend`);
        
        const userColorRgbs: [number, number, number][] = colors.map(c => [c.r, c.g, c.b] as [number, number, number]);
        console.log('User selected colors:', userColorRgbs);
        
        console.log(`\n🎨 Analyzing ${matchData.results.length} album covers for color matching...`);
        console.log(`⏱️ This may take ${Math.round(matchData.results.length / 20)} seconds...`);
        
        const startTime = Date.now();
        
        // Extract colors from all album covers and calculate similarity
        const songsWithColors = await Promise.all(
          matchData.results.map(async (song: Song, index: number) => {
            try {
              // Log progress every 20 albums
              if ((index + 1) % 20 === 0) {
                const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
                console.log(`  📊 Analyzed ${index + 1}/${matchData.results.length} albums (${elapsed}s)...`);
              }
              
              // COLOR MATCHING ALGORITHM:
              // 1. Single color: Direct LAB color space similarity (0-100)
              //    - CIEDE2000 distance in perceptually uniform LAB space
              // 2. Multiple colors: Palette-based approach with ratio bonus
              //    - Extract top palette colors with weights from album art
              //    - Match each user color to best palette color (weighted)
              //    - Add bonus when weights are close to 50/50 (balanced coverage)
              let similarity: number;
              if (userColorRgbs.length === 1) {
                // Single color: Direct similarity
                const albumColorRgb = await extractColorFromUrl(song.albumArt);
                similarity = calculateColorSimilarity(userColorRgbs[0], albumColorRgb);
              } else {
                const palette = await extractPaletteFromUrl(song.albumArt);
                similarity = calculateMultipleColorSimilarityWithPalette(userColorRgbs, palette);
              }
              
              return {
                ...song,
                colorSimilarity: similarity,
              };
            } catch (error) {
              console.error(`Failed to extract color from ${song.title}:`, error);
              return {
                ...song,
                colorSimilarity: 0,
              };
            }
          })
        );
        
        // Sort by color similarity (highest first)
        const sortedSongs = songsWithColors.sort((a, b) => 
          (b.colorSimilarity || 0) - (a.colorSimilarity || 0)
        );
        
        // Take top 10 matches
        const topMatches = sortedSongs.slice(0, 10);
        
        console.log('Top 10 matches:', topMatches.map(s => 
          `${s.title} (${s.colorSimilarity?.toFixed(1)})`
        ));
        
        setSearchResults(topMatches);
        const keys = topMatches.map(songKey);
        setSeenKeys(keys);
        setLastDualParams({
          colors,
          genre: Array.isArray(genre) ? genre[0] : genre,
          genres: Array.isArray(genre) ? genre : undefined,
        });
        setScreen('search-results');
      } else {
        alert('No matching songs found. Try a different color or genre!');
        setScreen('color-match');
      }
    } catch (error) {
      console.error('Error matching color:', error);
      alert(`Failed to match color: ${error.message}`);
      setScreen('color-match');
    }
  };

  // Client-side fallback for both mode (color + lyrics)
  const runClientSideBothFallback = async (
    lyrics: string,
    colors: { r: number; g: number; b: number }[],
    genre?: string,
    retryCount = 0,
    startTime = Date.now(),
    bestSoFar: Song[] = [],
  ): Promise<Song[]> => {
    try {
      // Check timeout (25 seconds)
      if (Date.now() - startTime > 25000) {
        console.log('[Fallback] Timeout reached (25s). Returning best results found so far.');
        return bestSoFar;
      }

      // STRATEGY:
      // Level 0: With Genre (if any), Full Query
      // Level 1: No Genre, Full Query
      // Level 2: No Genre, Significant Words (>3 chars)
      // Level 3: No Genre, Single longest word
      
      const colorPayload: any = { colors };
      const lyricPayload: any = { lyrics };
      
      // Level 0: Use genre
      if (retryCount === 0 && genre && genre !== 'all') {
        colorPayload.genre = genre;
        lyricPayload.genre = genre;
      }
      
      console.log(`[Fallback] Attempt ${retryCount} (Time: ${Date.now() - startTime}ms)...`);
      
      // Fetch from BOTH sources in parallel
      const baseUrl = `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329`;
      const remaining = 25000 - (Date.now() - startTime);
      const timeoutMs = Math.max(2500, Math.min(9000, remaining - 250));

      const fetchColor = fetchJsonWithTimeout(
        `${baseUrl}/match-color`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify(colorPayload),
        },
        timeoutMs,
      ).catch(() => ({ ok: false, data: { results: [] } }));

      const fetchLyrics = fetchJsonWithTimeout(
        `${baseUrl}/search-lyrics`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify(lyricPayload),
        },
        timeoutMs,
      ).catch(() => ({ ok: false, data: { results: [] } }));

      const [colorResp, lyricResp] = await Promise.all([fetchColor, fetchLyrics]);
      const colorData: any = colorResp && colorResp.ok ? colorResp.data : { results: [] };
      const lyricData: any = lyricResp && lyricResp.ok ? lyricResp.data : { results: [] };

      const colorResults = colorData.results || [];
      const lyricResults = lyricData.results || [];
      
      console.log(`[Fallback] Found ${colorResults.length} color matches and ${lyricResults.length} lyric matches.`);

      if (colorResults.length === 0 && lyricResults.length === 0) {
         // If no matches, immediately retry with looser constraints if time permits
         if (retryCount < 3 && Date.now() - startTime < 25000) {
            return runClientSideBothFallback(lyrics, colors, genre, retryCount + 1, startTime, bestSoFar);
         }
         return bestSoFar;
      }

      // Merge Results (deduplicate)
      const allResultsMap = new Map<string, Song>();
      const addToMap = (songs: Song[]) => {
        songs.forEach(s => {
          const key = `${s.artist.toLowerCase()}-${s.title.toLowerCase()}`;
          if (!allResultsMap.has(key)) {
            allResultsMap.set(key, s);
          }
        });
      };
      addToMap(colorResults);
      addToMap(lyricResults);
      
      const mergedCandidates = Array.from(allResultsMap.values());

      console.log(`[Fallback] Scoring ${mergedCandidates.length} unique candidates...`);
      
      const q = lyrics.trim().toLowerCase();
      const effectiveQuery = (() => {
        if (retryCount <= 1) return lyrics;
        if (retryCount === 2) return q.split(' ').filter((w) => w.length > 3).join(' ');
        const words = q.split(' ');
        const longest = words.reduce((a, b) => (a.length > b.length ? a : b), '');
        return longest;
      })();

      const userColorRgbs = colors.map(c => [c.r, c.g, c.b] as [number, number, number]);
      const scoreKeyword = createKeywordScorer(effectiveQuery);

      // Process candidates
      const scoredCandidates = await Promise.all(
        mergedCandidates.map(async (song: Song) => {
          try {
            // 1. Color Score
            let colorScore = 0;
            try {
              if (userColorRgbs.length === 1) {
                const albumColorRgb = await withTimeout<[number, number, number] | null>(
                  extractColorFromUrl(song.albumArt),
                  2500,
                  null,
                );
                if (albumColorRgb) colorScore = calculateColorSimilarity(userColorRgbs[0], albumColorRgb);
              } else {
                const palette = await withTimeout<{ rgb: [number, number, number]; weight: number }[] | null>(
                  extractPaletteFromUrl(song.albumArt),
                  3200,
                  null,
                );
                if (palette) colorScore = calculateMultipleColorSimilarityWithPalette(userColorRgbs, palette);
              }
            } catch {
              colorScore = 0;
            }

            // 2. Keyword Score
            const keywordScore = scoreKeyword(song);

            const rawTotal = colorScore * 0.75 + keywordScore * 0.25 + (keywordScore >= 60 ? 6 : 0);
            const finalScore = Math.min(100, Math.round(rawTotal));

            return {
              ...song,
              colorSimilarity: colorScore,
              matchScore: finalScore,
              lyricMatch: keywordScore >= 45,
              colorMatch: colorScore >= 55,
            };
          } catch (e) {
            return { ...song, matchScore: 0 };
          }
        })
      );

      // Filter and Sort
      const validResults = scoredCandidates
        .filter(s => s.matchScore > 0)
        .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));

      // Quality Check
      // Top 2 >= 75%, Top 4 >= 60%
      const countAbove75 = validResults.filter(s => (s.matchScore || 0) >= 75).length;
      const countAbove60 = validResults.filter(s => (s.matchScore || 0) >= 60).length;
      
      const qualityMet = countAbove75 >= 2 && countAbove60 >= 4;
      const nextBest = (() => {
        const merged = [...bestSoFar, ...validResults]
          .sort((a: any, b: any) => (b.matchScore || 0) - (a.matchScore || 0))
          .filter((s, idx, arr) => arr.findIndex((x) => songKey(x) === songKey(s)) === idx)
          .slice(0, 10);
        return merged;
      })();
      
      if (!qualityMet && retryCount < 3 && Date.now() - startTime < 25000) {
         console.log(`[Fallback] Quality criteria not met (>=75%: ${countAbove75}, >=60%: ${countAbove60}). Retrying...`);
         
         const nextResults = await runClientSideBothFallback(lyrics, colors, genre, retryCount + 1, startTime, nextBest);
         
         // Compare quality
         const next75 = nextResults.filter(s => (s.matchScore || 0) >= 75).length;
         const next60 = nextResults.filter(s => (s.matchScore || 0) >= 60).length;
         
         // Use next results if they are better
         if (next75 > countAbove75 || (next75 === countAbove75 && next60 > countAbove60)) {
            return nextResults;
         }
         // If current results are decent (e.g. have some results) and next ones are empty, keep current
         if (validResults.length > 0 && nextResults.length === 0) {
            return validResults.slice(0, 10);
         }
      }

      return nextBest;
      
    } catch (error) {
      console.error('Client-side fallback error:', error);
      return bestSoFar;
    }
  };

  const runClientSideBothLoop = async (
    lyrics: string,
    colors: { r: number; g: number; b: number }[],
    genre?: string | string[],
  ) => {
    const startTime = Date.now();
    const deadlineMs = 25000;
    const bestCompare = (songs: any[]) => {
      const list = Array.isArray(songs) ? songs : [];
      const countAbove75 = list.filter((s) => (s.matchScore || 0) >= 75).length;
      const countAbove60 = list.filter((s) => (s.matchScore || 0) >= 60).length;
      const topScore = list[0]?.matchScore || 0;
      const sumTop = list.slice(0, 5).reduce((acc, s) => acc + (s.matchScore || 0), 0);
      return { countAbove75, countAbove60, topScore, sumTop };
    };
    const isBetter = (a: any[], b: any[]) => {
      const A = bestCompare(a);
      const B = bestCompare(b);
      if (A.countAbove75 !== B.countAbove75) return A.countAbove75 > B.countAbove75;
      if (A.countAbove60 !== B.countAbove60) return A.countAbove60 > B.countAbove60;
      if (A.topScore !== B.topScore) return A.topScore > B.topScore;
      return A.sumTop > B.sumTop;
    };
    const qualityMet = (songs: any[]) => {
      const list = Array.isArray(songs) ? songs : [];
      const countAbove75 = list.filter((s) => (s.matchScore || 0) >= 75).length;
      const countAbove60 = list.filter((s) => (s.matchScore || 0) >= 60).length;
      return countAbove75 >= 2 && countAbove60 >= 4;
    };

    const selectedGenres = Array.isArray(genre) ? genre : genre ? [genre] : [];
    const dualUrlBase = `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329`;
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${publicAnonKey}`,
    };

    let best: Song[] = [];
    const seen = new Set<string>();

    const fetchCandidates = async (endpoint: 'dual-match' | 'dual-match/more') => {
      const remaining = deadlineMs - (Date.now() - startTime);
      if (remaining <= 300) return { ok: false, data: { results: [] } };
      const payload: any = { lyrics, colors, clientRescore: true };
      if (selectedGenres.length > 0 && selectedGenres[0] !== 'all') {
        payload.genres = selectedGenres;
        payload.genre = selectedGenres[0];
      }
      if (endpoint === 'dual-match/more') {
        payload.more = true;
        payload.seenKeys = Array.from(seen);
      }
      return fetchJsonWithTimeout(
        `${dualUrlBase}/${endpoint}`,
        { method: 'POST', headers, body: JSON.stringify(payload) },
        Math.min(12000, remaining),
      );
    };

    const initial = await fetchCandidates('dual-match');
    if (!initial.ok) return [];
    const initialCandidates: Song[] = Array.isArray(initial.data?.results) ? initial.data.results : [];
    if (initialCandidates.length === 0) return [];

    let scoredBatch = await scoreBothCandidates(lyrics, colors, initialCandidates, seen);
    if (scoredBatch.length > 0 && isBetter(scoredBatch, best)) best = scoredBatch;
    scoredBatch.forEach((s) => seen.add(songKey(s)));
    if (qualityMet(best)) return best.slice(0, 10);

    while (Date.now() - startTime < deadlineMs) {
      const next = await fetchCandidates('dual-match/more');
      if (!next.ok) break;
      const candidates: Song[] = Array.isArray(next.data?.results) ? next.data.results : [];
      if (candidates.length === 0) break;

      const scored = await scoreBothCandidates(lyrics, colors, candidates, seen);
      if (scored.length > 0) {
        const merged = [...best, ...scored]
          .sort((a: any, b: any) => (b.matchScore || 0) - (a.matchScore || 0))
          .filter((s, idx, arr) => {
            const k = songKey(s);
            return arr.findIndex((x) => songKey(x) === k) === idx;
          })
          .slice(0, 10);
        if (isBetter(merged, best)) best = merged;
        scored.forEach((s) => seen.add(songKey(s)));
      }

      if (qualityMet(best)) break;
    }

    return best.slice(0, 10);
  };

  const handleLoadMore = async () => {
    // Prevent multiple clicks or invalid state
    if (screen === 'loading' || !lastDualParams) return;

    setScreen('loading');
    
    try {
      let moreResults: Song[] = [];
      const currentSeenKeys = seenKeys;
      const seenSet = new Set(currentSeenKeys);

      if (mode === 'both') {
        // Both mode additional results
        const { lyrics, colors, genre, genres } = lastDualParams;
        if (!lyrics || !colors) {
          setScreen('search-results');
          return;
        }

        const bestMore = await searchBothWithDeadline(lyrics, colors, genres || genre, currentSeenKeys);
        moreResults = Array.isArray(bestMore) ? bestMore : [];
      } else if (mode === 'lyric') {
        // Lyric mode additional results
        const lyrics = lastDualParams.lyrics || userQuery;
        const genre = lastDualParams.genre || 'all';

        const url = `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/search-lyrics`;
        const startTime = Date.now();
        const deadlineMs = 20000;
        const lyricVariants = buildLyricVariants(lyrics);
        const genreVariants = genre && genre !== 'all' ? [genre, 'all'] : ['all'];
        const collected: Song[] = [];

        const tryFetchUnique = async (q: string, g: string) => {
          const remaining = deadlineMs - (Date.now() - startTime);
          if (remaining <= 300) return;
          const resp = await fetchJsonWithTimeout(
            url,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${publicAnonKey}`,
              },
              body: JSON.stringify({
                lyrics: q,
                genre: g,
                more: true,
                seenIds: currentSeenKeys,
              }),
            },
            Math.min(12000, remaining),
          );
          const list: Song[] = resp.ok && Array.isArray(resp.data?.results) ? resp.data.results : [];
          for (const s of list) {
            const k = songKey(s);
            if (!k) continue;
            if (seenSet.has(k)) continue;
            if (collected.findIndex((x) => songKey(x) === k) !== -1) continue;
            collected.push(s);
            if (collected.length >= 12) break;
          }
        };

        for (const g of genreVariants) {
          if (collected.length >= 12) break;
          await tryFetchUnique(lyrics, g);
        }

        for (const g of genreVariants) {
          for (const q of lyricVariants) {
            const remaining = deadlineMs - (Date.now() - startTime);
            if (remaining <= 300) break;
            if (collected.length >= 12) break;
            await tryFetchUnique(q, g);
          }
          if (collected.length >= 12) break;
        }

        moreResults = collected.slice(0, 10);
      } else if (mode === 'color') {
        // Color mode additional results
        const colors = lastDualParams.colors || [];
        const genre = lastDualParams.genre || 'all';
        const genres = lastDualParams.genres;
        const imageBase64 = uploadedImage ? uploadedImage.split(',')[1] : undefined;

        const payload: any = { 
          colors, 
          genre, 
          genres,
          imageBase64,
          seenIds: currentSeenKeys,
          more: true,
        };

        const response = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/match-color`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify(payload),
          }
        );

        if (response.ok) {
          const data = await response.json();
          if (data.results) {
             // We need to calculate similarity for these new results
             const userColorRgbs: [number, number, number][] = colors.map(c => [c.r, c.g, c.b] as [number, number, number]);
             
             const enriched = await Promise.all(
               data.results.map(async (song: Song) => {
                 try {
                    let similarity = 0;
                    if (userColorRgbs.length === 1) {
                      const albumColorRgb = await extractColorFromUrl(song.albumArt);
                      similarity = calculateColorSimilarity(userColorRgbs[0], albumColorRgb);
                    } else {
                      const palette = await extractPaletteFromUrl(song.albumArt);
                      similarity = calculateMultipleColorSimilarityWithPalette(userColorRgbs, palette);
                    }
                    return { ...song, colorSimilarity: similarity };
                 } catch {
                   return { ...song, colorSimilarity: 0 };
                 }
               })
             );
             moreResults = enriched
               .filter(s => !seenSet.has(songKey(s)))
               .sort((a, b) => (b.colorSimilarity || 0) - (a.colorSimilarity || 0))
               .slice(0, 10);
          }
        }
      }

      if (moreResults.length > 0) {
        moreResults = moreResults.filter(r => !seenSet.has(songKey(r)));
        // Append new results
        setSearchResults(prev => [...prev, ...moreResults]);
        
        // Update seen keys
        const newKeys = moreResults.map(songKey);
        setSeenKeys(prev => [...prev, ...newKeys]);
      } else {
        alert('No more unique results found.');
      }
      
      setScreen('search-results');
    } catch (error) {
      console.error('Error loading more results:', error);
      setScreen('search-results');
      alert('Failed to load more results');
    }
  };

  const handleDualSearch = async (lyrics: string, file: File, genre?: string) => {
    setScreen('loading');
    setUserQuery(`"${lyrics}" + Photo`);
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      const imageUrl = e.target?.result as string;
      setUploadedImage(imageUrl);
      
      try {
        const base64Image = imageUrl.split(',')[1];
        
        const response = await fetch(
          `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/dual-match`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${publicAnonKey}`,
            },
            body: JSON.stringify({ lyrics, imageBase64: base64Image, genre }),
          }
        );
        
        const data = await response.json();
        
        if (!response.ok) {
          console.error('Dual match error response:', data);
          throw new Error(data.error || 'Failed to dual match');
        }
        
        if (data.results && data.results.length > 0) {
          console.log(`Found ${data.results.length} dual matches`);
          setSearchResults(data.results);
          const palette = Array.isArray(data.extractedPalette) ? data.extractedPalette : [];
          const colorFromPalette = palette && palette.length > 0 ? palette[0] : null;
          const userColors = Array.isArray(data.userColors) ? data.userColors : [];
          const colorFromUser = userColors && userColors.length > 0 ? userColors[0] : null;
          const picked = colorFromUser || colorFromPalette || null;
          setLastDualParams({ lyrics, color: picked, colors: picked ? [picked] : [], genre });
          const keys = data.results.map(songKey);
          setSeenKeys(keys);
          setScreen('search-results');
        } else {
          console.log('Dual-match returned empty results. Running client-side fallback...');
          const dominantHex = await extractDominantColor(file);
          const r = parseInt(dominantHex.slice(1, 3), 16);
          const g = parseInt(dominantHex.slice(3, 5), 16);
          const b = parseInt(dominantHex.slice(5, 7), 16);
          const fallbackResults = await runClientSideBothFallback(lyrics, [{ r, g, b }], genre);

          if (fallbackResults.length > 0) {
            setSearchResults(fallbackResults as any);
            setLastDualParams({ lyrics, colors: [{ r, g, b }], genre });
            const keys = (fallbackResults as any[]).map(songKey);
            setSeenKeys(keys);
            setScreen('search-results');
          } else {
            alert('No matching songs found. Try different inputs!');
            setScreen('dual-match');
          }
        }
      } catch (error) {
        console.error('Error in dual match:', error);
        alert(`Failed to match: ${error.message}`);
        setScreen('dual-match');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleColorDualSearch = async (lyrics: string, colors: { r: number; g: number; b: number }[], genre?: string | string[]) => {
    setScreen('loading');
    setUserQuery(`"${lyrics}" + ${colors.length === 1 ? `RGB(${colors[0].r}, ${colors[0].g}, ${colors[0].b})` : `2 Colors`}`);
    
    try {
      const best = await searchBothWithDeadline(lyrics, colors, genre, []);
      if (best.length === 0) {
        alert('No matching songs found. Try different inputs!');
        setScreen('dual-match');
        return;
      }

      setSearchResults(best as any);
      setLastDualParams({
        lyrics,
        colors,
        genre: Array.isArray(genre) ? genre[0] : genre,
        genres: Array.isArray(genre) ? genre : undefined,
      });
      const keys = best.map(songKey);
      setSeenKeys(keys);
      setScreen('search-results');
    } catch (error) {
      console.error('Error in dual match:', error);
      alert(`Failed to match: ${error.message}`);
      setScreen('dual-match');
    }
  };

  const handleBack = () => {
    if (screen === 'result') {
      setScreen('search-results');
    } else if (screen === 'search-results') {
      // Return to the previous search screen based on mode
      if (mode === 'lyric') {
        setScreen('lyric-search');
      } else if (mode === 'color') {
        setScreen('color-match');
      } else {
        setScreen('dual-match');
      }
      setCurrentSong(null);
      setUploadedImage(null);
      setSearchResults([]);
    }
  };

  const handleSelectSong = (song: Song) => {
    setCurrentSong(song);
    setScreen('result');
  };

  return (
    <div className="size-full flex items-center justify-center bg-gray-950">
      {/* iPhone 14 Frame */}
      <div 
        className="relative bg-black rounded-[3rem] shadow-2xl overflow-hidden"
        style={{
          width: '390px',
          height: '844px',
          boxShadow: '0 0 60px rgba(139, 92, 246, 0.3)',
        }}
      >
        {/* iPhone notch */}
        <div 
          className="absolute top-0 left-1/2 -translate-x-1/2 w-40 h-7 bg-black rounded-b-3xl z-50 pointer-events-none"
        />
        
        {/* Screen Content */}
        <div className="size-full overflow-y-auto relative z-10">
          {screen === 'lyric-search' && (
            <LyricSearchScreen 
              onSwitchMode={handleSwitchMode}
              onSearch={handleLyricSearch}
            />
          )}
          
          {screen === 'color-match' && (
            <ColorMatchScreen 
              onSwitchMode={handleSwitchMode}
              onColorSelect={handleColorSelect}
            />
          )}
          
          {screen === 'dual-match' && (
            <DualMatchScreen 
              onSwitchMode={handleSwitchMode}
              onDualMatch={handleColorDualSearch}
            />
          )}
          
          {screen === 'loading' && (
            <LoadingScreen mode={mode} />
          )}
          
          {screen === 'result' && currentSong && (
            <ResultScreen 
              mode={mode}
              song={currentSong}
              backgroundImage={mode === 'color' ? uploadedImage || undefined : undefined}
              onBack={handleBack}
            />
          )}
          
          {screen === 'search-results' && (
            <SearchResultsScreen 
              mode={mode}
              results={searchResults}
              userQuery={userQuery}
              onBack={handleBack}
              onSelectSong={handleSelectSong}
              onLoadMore={handleLoadMore}
            />
          )}
        </div>
      </div>
    </div>
  );
}
