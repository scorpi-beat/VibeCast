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
  const [lastDualParams, setLastDualParams] = useState<{ lyrics?: string; colors?: { r: number; g: number; b: number }[]; genre?: string }>({});
  const [seenKeys, setSeenKeys] = useState<string[]>([]);
  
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
        const wordBoundaryRegex = new RegExp(`(^|\\s)${q}(\\s|$)`);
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
          // slight bonus to earlier iTunes results to keep stable order among equals
          const tiebreaker = (resultsWithLyrics.length - idx) * 0.001;
          return { s, score: score + tiebreaker };
        });
        const sorted = scored.sort((a, b) => b.score - a.score).map(x => x.s);
        
        setSearchResults(sorted);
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
          setLastDualParams({ lyrics, color: colorFromUser || colorFromPalette || null, genre });
          const keys = data.results.map((r: any) => `${(r.artist || '').toLowerCase()}-${(r.title || '').toLowerCase()}`);
          setSeenKeys(keys);
          setScreen('search-results');
        } else {
          alert('No matching songs found. Try different inputs!');
          setScreen('dual-match');
        }
      } catch (error) {
        console.error('Error in dual match:', error);
        alert(`Failed to match: ${error.message}`);
        setScreen('dual-match');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleColorDualSearch = async (lyrics: string, colors: { r: number; g: number; b: number }[], genre?: string) => {
    setScreen('loading');
    setUserQuery(`"${lyrics}" + ${colors.length === 1 ? `RGB(${colors[0].r}, ${colors[0].g}, ${colors[0].b})` : `2 Colors`}`);
    
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/dual-match`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ lyrics, colors, genre }),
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
        setLastDualParams({ lyrics, colors, genre });
        const keys = data.results.map((r: any) => `${(r.artist || '').toLowerCase()}-${(r.title || '').toLowerCase()}`);
        setSeenKeys(keys);
        setScreen('search-results');
      } else {
        alert('No matching songs found. Try different inputs!');
        setScreen('dual-match');
      }
    } catch (error) {
      console.error('Error in dual match:', error);
      alert(`Failed to match: ${error.message}`);
      setScreen('dual-match');
    }
  };

  const handleLoadMoreBoth = async () => {
    try {
      const payload: any = {
        lyrics: lastDualParams.lyrics || '',
        colors: lastDualParams.colors || [],
        genre: lastDualParams.genre || 'all',
        seenKeys,
      };
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-5d9f9329/dual-match/more`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load more results');
      }
      const newResults: any[] = Array.isArray(data.results) ? data.results : [];
      const keyOf = (r: any) => `${(r.artist || '').toLowerCase()}-${(r.title || '').toLowerCase()}`;
      const combinedMap = new Map<string, any>();
      for (const r of searchResults) {
        combinedMap.set(keyOf(r), r);
      }
      for (const r of newResults) {
        const k = keyOf(r);
        const prev = combinedMap.get(k);
        if (!prev || (r.matchScore || 0) > (prev.matchScore || 0)) combinedMap.set(k, r);
      }
      const merged = Array.from(combinedMap.values()).sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0)).slice(0, 10);
      setSearchResults(merged);
      const updatedSeen = Array.from(new Set([...seenKeys, ...merged.map(r => keyOf(r))]));
      setSeenKeys(updatedSeen);
    } catch (error) {
      alert(`Failed to load more: ${(error as any).message}`);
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
              onLoadMore={mode === 'both' ? handleLoadMoreBoth : undefined}
            />
          )}
        </div>
      </div>
    </div>
  );
}
