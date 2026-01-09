import { ChevronLeft } from 'lucide-react';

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
  matchScore?: number;
  lyricMatch?: boolean;
  colorMatch?: boolean;
}

interface SearchResultsScreenProps {
  mode: 'lyric' | 'color' | 'both';
  results: Song[];
  onSelectSong: (song: Song) => void;
  onBack: () => void;
  userQuery?: string;
  onLoadMore?: () => void;
}

export function SearchResultsScreen({ mode, results, onSelectSong, onBack, userQuery, onLoadMore }: SearchResultsScreenProps) {
  return (
    <div className="size-full relative overflow-hidden">
      <div 
        className="absolute inset-0 z-0"
        style={{
          background: 'linear-gradient(180deg, rgba(16,16,20,0.85) 0%, rgba(16,16,20,0.9) 60%, rgba(16,16,20,0.95) 100%)',
        }}
      />
      <div 
        className="absolute inset-0 z-0"
        style={{
          backdropFilter: 'blur(40px)',
          background: 'rgba(16, 16, 20, 0.6)',
        }}
      />

      <div className="relative z-10 size-full flex flex-col">
        <div className="pt-12 px-6 pb-4">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-gray-300 hover:text-white transition-colors mb-4"
          >
            <ChevronLeft className="size-5" />
            <span className="text-sm font-medium">Back</span>
          </button>
          
          <h1 className="text-3xl font-bold text-white mb-2">
            {mode === 'lyric' ? 'Search Results' : mode === 'color' ? 'Color Matches' : 'Perfect Matches 🎯'}
          </h1>
          <p className="text-gray-400 text-sm">
            {mode === 'lyric' 
              ? `Found ${results.length} songs matching "${userQuery}"`
              : mode === 'color'
              ? `${results.length} albums matching your photo's vibe`
              : `${results.length} songs matching both keyword & color`
            }
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-24 space-y-3">
          {results.map((song, index) => (
            <button
              key={index}
              onClick={() => onSelectSong(song)}
              className="w-full flex items-center gap-4 p-3 rounded-2xl transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              <div className="relative shrink-0">
                <div 
                  className="size-16 rounded-xl overflow-hidden"
                  style={{
                    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                  }}
                >
                  <img
                    src={song.albumArt}
                    alt={song.title}
                    className="size-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div 
                  className="absolute -top-2 -left-2 size-6 rounded-full flex items-center justify-center text-xs font-bold text-white"
                  style={{
                    background: 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)',
                  }}
                >
                  {index + 1}
                </div>
              </div>

              <div className="flex-1 text-left min-w-0">
                <h3 className="text-white font-semibold text-sm line-clamp-1">
                  {song.title}
                </h3>
                <p className="text-gray-400 text-xs line-clamp-1">
                  {song.artist}
                </p>
                {mode === 'both' && (song.matchScore !== undefined) && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      song.matchScore >= 70
                        ? 'bg-gradient-to-r from-purple-500 to-blue-500 text-white'
                        : song.matchScore >= 50
                        ? 'bg-gray-700 text-gray-200'
                        : 'bg-gray-700 text-gray-300'
                    }`}>
                      {song.matchScore}%
                    </span>
                    <div className="flex items-center gap-1">
                      {song.lyricMatch && <span className="text-xs">🎵</span>}
                      {song.colorMatch && <span className="text-xs">🎨</span>}
                    </div>
                  </div>
                )}
                {song.album && mode !== 'both' && (
                  <p className="text-gray-500 text-xs line-clamp-1 mt-0.5">
                    {song.album}
                  </p>
                )}
              </div>

              <div className="text-purple-400 opacity-50">
                <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </button>
          ))}
        </div>
        
        {mode === 'both' && onLoadMore && (
          <div className="absolute bottom-0 left-0 right-0 px-6 pb-6">
            <button
              onClick={onLoadMore}
              className="w-full py-3 rounded-full font-semibold transition-all active:scale-95"
              style={{
                background: 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)',
                border: '1px solid rgba(139, 92, 246, 0.4)',
              }}
            >
              추가 결과 요청
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
