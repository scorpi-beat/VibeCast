import { useState } from 'react';
import { Search } from 'lucide-react';

interface LyricSearchScreenProps {
  onSwitchMode: (mode: 'lyric' | 'color' | 'both') => void;
  onSearch: (lyrics: string, genre?: string) => void;
}

const GENRES = [
  { id: 'all', label: 'All Genres' },
  { id: 'pop', label: 'Pop' },
  { id: 'rock', label: 'Rock' },
  { id: 'hip-hop', label: 'Hip-Hop' },
  { id: 'r&b', label: 'R&B' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'indie', label: 'Indie' },
  { id: 'country', label: 'Country' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'k-pop', label: 'K-Pop' },
];

export function LyricSearchScreen({ onSwitchMode, onSearch }: LyricSearchScreenProps) {
  const [lyrics, setLyrics] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('all');

  const handleSearch = () => {
    if (lyrics.trim()) {
      onSearch(lyrics, selectedGenre);
    }
  };

  return (
    <div className="size-full bg-black text-white flex flex-col px-6 py-12 relative overflow-y-auto">
      {/* Background gradient */}
      <div 
        className="absolute inset-0 z-0 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, rgba(139, 92, 246, 0.15) 0%, rgba(59, 130, 246, 0.1) 50%, rgba(16, 16, 20, 0.95) 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col gap-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold mb-2 bg-gradient-to-r from-purple-400 via-fuchsia-500 to-purple-600 bg-clip-text text-transparent">
            VibeCast
          </h1>
          <p className="text-gray-400 text-sm">
            Find songs that match your vibe
          </p>
        </div>

        {/* Mode Indicator */}
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Search Mode
          </p>
          <div className="flex gap-2">
            <div 
              className="flex-1 rounded-2xl p-3 text-sm cursor-default"
              style={{
                background: 'rgba(139, 92, 246, 0.2)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(139, 92, 246, 0.3)',
              }}
            >
              <p className="font-medium text-sm">Keyword</p>
              <p className="text-xs text-gray-400">Match keyword</p>
            </div>
            <button 
              onClick={() => onSwitchMode('color')}
              className="flex-1 rounded-2xl p-3 text-sm hover:bg-white/5 transition-all cursor-pointer"
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <p className="font-medium text-gray-500 text-sm">Color</p>
              <p className="text-xs text-gray-600">Match colors</p>
            </button>
            <button 
              onClick={() => onSwitchMode('both')}
              className="flex-1 rounded-2xl p-3 text-sm hover:bg-white/5 transition-all cursor-pointer"
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <p className="font-medium text-gray-500 text-sm">Both</p>
              <p className="text-xs text-gray-600">Perfect match</p>
            </button>
          </div>
        </div>

        {/* Genre Selection */}
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Select Genre
          </p>
          <div className="grid grid-cols-3 gap-2">
            {GENRES.map((genre) => (
              <button
                key={genre.id}
                onClick={() => setSelectedGenre(genre.id)}
                className="py-2.5 px-3 rounded-xl text-xs font-medium transition-all"
                style={{
                  background: selectedGenre === genre.id
                    ? 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)'
                    : 'rgba(255, 255, 255, 0.05)',
                  border: selectedGenre === genre.id
                    ? '1px solid rgba(139, 92, 246, 0.5)'
                    : '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                {genre.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search Input */}
        <div className="flex-1">
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Enter Keyword or Song Phrase
          </p>
          
          <div 
            className="relative rounded-2xl p-4"
            style={{
              background: 'rgba(255, 255, 255, 0.05)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
            }}
          >
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-gray-500 pointer-events-none" />
            <input
              type="text"
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Type any keyword or phrase..."
              className="w-full bg-transparent pl-9 text-base outline-none placeholder:text-gray-600"
              autoFocus
            />
          </div>

          <div className="text-xs text-gray-600 space-y-1 mt-3">
            <p>💡 Examples:</p>
            <p className="pl-4">• "dubai" → Songs with "dubai" in lyrics</p>
            <p className="pl-4">• "dance with somebody"</p>
            <p className="pl-4">• "hello from the other side"</p>
          </div>
        </div>

        {/* Search Button */}
        <button
          onClick={handleSearch}
          disabled={!lyrics.trim()}
          className="w-full py-4 rounded-full font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95"
          style={{
            background: lyrics.trim() 
              ? 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)'
              : 'rgba(255, 255, 255, 0.1)',
          }}
        >
          Find Songs
        </button>
      </div>
    </div>
  );
}
