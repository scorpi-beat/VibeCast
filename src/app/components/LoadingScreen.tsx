import { motion } from 'motion/react';
import { Loader2, Music2, Palette } from 'lucide-react';

interface LoadingScreenProps {
  mode: 'lyric' | 'color';
}

export function LoadingScreen({ mode }: LoadingScreenProps) {
  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center px-6">
      {/* Animated Icon */}
      <motion.div
        animate={{ 
          rotate: 360,
          scale: [1, 1.2, 1],
        }}
        transition={{ 
          rotate: { duration: 2, repeat: Infinity, ease: 'linear' },
          scale: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
        }}
        className="mb-8 w-20 h-20 rounded-full flex items-center justify-center"
        style={{
          background: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
        }}
      >
        {mode === 'lyric' ? (
          <Music2 className="w-10 h-10" />
        ) : (
          <Palette className="w-10 h-10" />
        )}
      </motion.div>

      {/* Loading Text */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-center"
      >
        <h2 className="text-xl font-bold mb-2">
          {mode === 'lyric' ? 'Searching lyrics...' : 'Analyzing colors...'}
        </h2>
        <p className="text-sm text-gray-400">
          {mode === 'lyric' 
            ? 'Finding the perfect match' 
            : 'Matching your vibe with songs'}
        </p>
      </motion.div>

      {/* Loading Dots */}
      <div className="flex gap-2 mt-8">
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            animate={{
              y: [0, -10, 0],
            }}
            transition={{
              duration: 0.6,
              repeat: Infinity,
              delay: i * 0.2,
            }}
            className="w-2 h-2 rounded-full bg-purple-500"
          />
        ))}
      </div>
    </div>
  );
}
