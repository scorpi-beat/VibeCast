import { Music, Palette } from 'lucide-react';
import { motion } from 'motion/react';

interface HomeScreenProps {
  onSelectMode: (mode: 'lyric' | 'color') => void;
}

export function HomeScreen({ onSelectMode }: HomeScreenProps) {
  return (
    <div className="min-h-screen bg-black text-white flex flex-col px-6 py-12">
      {/* Header */}
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="mb-12"
      >
        <h1 className="text-4xl font-bold mb-2 bg-gradient-to-r from-purple-400 via-pink-500 to-blue-500 bg-clip-text text-transparent">
          VibeCast
        </h1>
        <p className="text-gray-400 text-sm">
          Find songs that match your vibe
        </p>
      </motion.div>

      {/* Mode Selection */}
      <div className="flex-1 flex flex-col gap-4">
        <motion.p 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.6 }}
          className="text-xs uppercase tracking-wider text-gray-500 mb-2"
        >
          Choose Search Type
        </motion.p>

        {/* Lyric Search Card */}
        <motion.button
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.3, duration: 0.6 }}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onSelectMode('lyric')}
          className="relative group overflow-hidden rounded-3xl p-8 text-left"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          {/* Gradient overlay on hover */}
          <div className="absolute inset-0 bg-gradient-to-br from-purple-500/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
          
          <div className="relative z-10">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center mb-4">
              <Music className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-semibold mb-2">Keyword</h2>
            <p className="text-gray-400 text-sm">Find by specific phrase</p>
          </div>
        </motion.button>

        {/* Color Match Card */}
        <motion.button
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.4, duration: 0.6 }}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onSelectMode('color')}
          className="relative group overflow-hidden rounded-3xl p-8 text-left"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          {/* Gradient overlay on hover */}
          <div className="absolute inset-0 bg-gradient-to-br from-blue-500/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
          
          <div className="relative z-10">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center mb-4">
              <Palette className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-semibold mb-2">Color</h2>
            <p className="text-gray-400 text-sm">Match album cover to your photo</p>
          </div>
        </motion.button>
      </div>

      {/* Footer hint */}
      <motion.p 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6, duration: 0.6 }}
        className="text-center text-xs text-gray-600 mt-8"
      >
        Perfect for Instagram Stories & Reels
      </motion.p>
    </div>
  );
}
