import { ArrowLeft, ExternalLink, Share2 } from 'lucide-react';
import { motion } from 'motion/react';

interface Song {
  title: string;
  artist: string;
  album: string;
  albumArt: string;
  lyric?: string;
  matchedColor?: string;
  userColor?: string;
}

interface ResultScreenProps {
  mode: 'lyric' | 'color';
  song: Song;
  backgroundImage?: string;
  onBack: () => void;
}

export function ResultScreen({ mode, song, backgroundImage, onBack }: ResultScreenProps) {
  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Background */}
      {mode === 'color' && backgroundImage ? (
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${backgroundImage})` }}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-2xl" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-purple-900 via-pink-900 to-blue-900">
          <div className="absolute inset-0 bg-black/40" />
        </div>
      )}

      {/* Content */}
      <div className="relative z-10 min-h-screen flex flex-col px-6 py-12 text-white">
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between mb-12"
        >
          <button 
            onClick={onBack}
            className="p-2 rounded-full"
            style={{
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
            }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <button 
            className="p-2 rounded-full"
            style={{
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(10px)',
            }}
          >
            <Share2 className="w-5 h-5" />
          </button>
        </motion.div>

        {/* Song Card */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.6 }}
          className="flex-1 flex flex-col justify-center"
        >
          <div 
            className="rounded-3xl p-8 backdrop-blur-xl"
            style={{
              background: 'rgba(255, 255, 255, 0.1)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
            }}
          >
            {/* Album Art */}
            <div className="relative mb-6">
              <div className="aspect-square rounded-2xl overflow-hidden">
                <img 
                  src={song.albumArt} 
                  alt={song.album}
                  className="w-full h-full object-cover"
                />
              </div>
              
              {/* Glow effect */}
              <div 
                className="absolute -inset-4 rounded-2xl blur-2xl opacity-50 -z-10"
                style={{
                  background: mode === 'lyric' 
                    ? 'linear-gradient(135deg, #a855f7, #ec4899)'
                    : `radial-gradient(circle, ${song.matchedColor || '#3b82f6'}, transparent)`,
                }}
              />
            </div>

            {/* Song Info */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold mb-1">{song.title}</h2>
              <p className="text-gray-300">{song.artist}</p>
              <p className="text-sm text-gray-400">{song.album}</p>
            </div>

            {/* Mode-specific content */}
            {mode === 'lyric' && song.lyric && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="mb-6 p-6 rounded-2xl"
                style={{
                  background: 'rgba(168, 85, 247, 0.2)',
                  border: '1px solid rgba(168, 85, 247, 0.3)',
                }}
              >
                <p className="text-xs uppercase tracking-wider text-purple-300 mb-2">
                  Matched Keyword
                </p>
                <p className="text-lg italic leading-relaxed">
                  "{song.lyric}"
                </p>
              </motion.div>
            )}

            {mode === 'color' && song.matchedColor && song.userColor && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="mb-6"
              >
                <p className="text-xs uppercase tracking-wider text-gray-400 mb-3">
                  Color Match
                </p>
                <div className="flex items-center justify-center gap-4">
                  <div className="text-center">
                    <div 
                      className="w-16 h-16 rounded-full mb-2 ring-2 ring-white/30"
                      style={{ backgroundColor: song.userColor }}
                    />
                    <p className="text-xs text-gray-400">Your Photo</p>
                  </div>
                  
                  <div className="text-2xl text-gray-500">→</div>
                  
                  <div className="text-center">
                    <div 
                      className="w-16 h-16 rounded-full mb-2 ring-2 ring-white/30"
                      style={{ backgroundColor: song.matchedColor }}
                    />
                    <p className="text-xs text-gray-400">Album Cover</p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Listen Button */}
            <motion.button 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="w-full py-4 rounded-full font-semibold flex items-center justify-center gap-2 transition-transform hover:scale-105"
              style={{
                background: 'linear-gradient(135deg, #1DB954 0%, #1ed760 100%)',
              }}
            >
              Listen on Spotify
              <ExternalLink className="w-4 h-4" />
            </motion.button>
          </div>
        </motion.div>

        {/* Footer */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
          className="text-center mt-8"
        >
          <p className="text-xs text-gray-400 mb-2">
            Powered by Spotify · {mode === 'lyric' ? 'Genius' : 'Google Cloud Vision'}
          </p>
          <button 
            onClick={onBack}
            className="text-sm text-purple-400 hover:text-purple-300 transition-colors"
          >
            Try another search →
          </button>
        </motion.div>
      </div>
    </div>
  );
}
