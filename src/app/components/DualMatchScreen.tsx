import { useState, useRef, useEffect } from 'react';
import { Pipette, Image as ImageIcon, Palette, Search } from 'lucide-react';

interface DualMatchScreenProps {
  onSwitchMode: (mode: 'lyric' | 'color' | 'both') => void;
  onDualMatch: (lyrics: string, colors: { r: number; g: number; b: number }[], genre?: string | string[]) => void;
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

export function DualMatchScreen({ onSwitchMode, onDualMatch }: DualMatchScreenProps) {
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['all']);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<{ r: number; g: number; b: number } | null>(null);
  const [selectedColors, setSelectedColors] = useState<{ r: number; g: number; b: number }[]>([]);
  const [mode, setMode] = useState<'upload' | 'picker'>('picker');
  const [isEyedropper, setIsEyedropper] = useState(false);
  const [lyrics, setLyrics] = useState('');
  const [extractedPalette, setExtractedPalette] = useState<{ r: number; g: number; b: number }[] | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const toggleGenre = (genreId: string) => {
    if (genreId === 'all') {
      setSelectedGenres(['all']);
      return;
    }

    const isSelected = selectedGenres.includes(genreId);

    if (isSelected) {
      const next = selectedGenres.filter((g) => g !== genreId);
      setSelectedGenres(next.length === 0 ? ['all'] : next);
      return;
    }

    const current = selectedGenres.filter((g) => g !== 'all');
    if (current.length < 2) {
      setSelectedGenres([...current, genreId]);
      return;
    }
    setSelectedGenres([current[1], genreId]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const imageBase64 = event.target?.result as string;
        setUploadedImage(imageBase64);
        setMode('upload');
        
        // Auto-extract palette when image is uploaded
        extractPaletteFromImage(imageBase64);
      };
      reader.readAsDataURL(file);
    }
  };

  const extractPaletteFromImage = async (imageBase64: string) => {
    try {
      // Simple client-side palette extraction
      // Just extract the dominant color for now
      const img = new Image();
      img.src = imageBase64;
      
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        if (!ctx) return;
        
        // Resize to small size for faster processing
        const size = 50;
        canvas.width = size;
        canvas.height = size;
        ctx.drawImage(img, 0, 0, size, size);
        
        const imageData = ctx.getImageData(0, 0, size, size);
        const data = imageData.data;
        
        // Extract top 3 dominant colors using simple color quantization
        const colorBuckets: { [key: string]: { r: number; g: number; b: number; count: number } } = {};
        
        // Group pixels into color buckets (quantize to reduce similar colors)
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          
          // Skip transparent pixels
          if (a < 128) continue;
          
          // Quantize: round to nearest 32 to group similar colors
          const qR = Math.round(r / 32) * 32;
          const qG = Math.round(g / 32) * 32;
          const qB = Math.round(b / 32) * 32;
          
          const key = `${qR},${qG},${qB}`;
          
          if (!colorBuckets[key]) {
            colorBuckets[key] = { r: 0, g: 0, b: 0, count: 0 };
          }
          
          colorBuckets[key].r += r;
          colorBuckets[key].g += g;
          colorBuckets[key].b += b;
          colorBuckets[key].count++;
        }
        
        // Sort by frequency and get top 3
        const sortedColors = Object.values(colorBuckets)
          .sort((a, b) => b.count - a.count)
          .slice(0, 3)
          .map(bucket => ({
            r: Math.round(bucket.r / bucket.count),
            g: Math.round(bucket.g / bucket.count),
            b: Math.round(bucket.b / bucket.count),
          }));
        
        console.log('🎨 Extracted color palette:', sortedColors);
        
        if (sortedColors.length > 0) {
          setExtractedPalette(sortedColors);
          // Auto-select the most dominant color
          setSelectedColor(sortedColors[0]);
        }
      };
    } catch (error) {
      console.error('Failed to extract palette:', error);
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  useEffect(() => {
    if (uploadedImage && canvasRef.current && imageRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      const img = imageRef.current;

      img.onload = () => {
        // Fit image to canvas
        const maxWidth = 300;
        const maxHeight = 300;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = (height * maxWidth) / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = (width * maxHeight) / height;
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx?.drawImage(img, 0, 0, width, height);
      };
    }
  }, [uploadedImage]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isEyedropper || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Get pixel color
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const pixelData = ctx.getImageData(x * scaleX, y * scaleY, 1, 1).data;

    const color = {
      r: pixelData[0],
      g: pixelData[1],
      b: pixelData[2],
    };

    setSelectedColor(color);
    setSelectedColors(prev => {
      const exists = prev.find(c => c.r === color.r && c.g === color.g && c.b === color.b);
      if (exists) return prev;
      if (prev.length < 2) return [...prev, color];
      return [prev[0], color];
    });
    setIsEyedropper(false);
  };

  const toggleColorSelection = (color: { r: number; g: number; b: number }) => {
    setSelectedColors(prev => {
      const idx = prev.findIndex(c => c.r === color.r && c.g === color.g && c.b === color.b);
      if (idx >= 0) {
        const next = prev.filter((_, i) => i !== idx);
        setSelectedColor(next[0] || null);
        return next;
      }
      const next = prev.length < 2 ? [...prev, color] : [prev[0], color];
      setSelectedColor(next[0] || null);
      return next;
    });
  };

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>, index: 0 | 1) => {
    const hex = e.target.value;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const color = { r, g, b };
    setSelectedColor(color);
    setSelectedColors(prev => {
      const current = [...prev];
      if (index === 0) {
        const next = [color, current[1]].filter(Boolean) as { r: number; g: number; b: number }[];
        return next.slice(0, 2);
      }
      if (current[0]) {
        return [current[0], color].slice(0, 2);
      }
      return [color];
    });
  };

  const handleSearch = () => {
    if (!lyrics.trim()) {
      alert('Please enter lyrics!');
      return;
    }

    if (selectedColors.length === 0) {
      alert('Please select at least one color!');
      return;
    }

    const effectiveGenre: string | string[] =
      selectedGenres.includes('all') && selectedGenres.length === 1 ? 'all' : selectedGenres;
    onDualMatch(lyrics, selectedColors, effectiveGenre);
  };

  const colorToHex = (color: { r: number; g: number; b: number }) => {
    return `#${((1 << 24) + (color.r << 16) + (color.g << 8) + color.b).toString(16).slice(1)}`;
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
            Find songs by lyrics + color
          </p>
        </div>

        {/* Mode Indicator */}
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Search Mode
          </p>
          <div className="flex gap-2">
            <button 
              onClick={() => onSwitchMode('lyric')}
              className="flex-1 rounded-2xl p-3 text-sm hover:bg-white/5 transition-all cursor-pointer"
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <p className="font-medium text-gray-500 text-sm">Lyrics</p>
              <p className="text-xs text-gray-600">By song title</p>
            </button>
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
              className="flex-1 rounded-2xl p-3 text-sm cursor-default"
              style={{
                background: 'rgba(139, 92, 246, 0.15)',
                border: '1px solid rgba(139, 92, 246, 0.3)',
              }}
            >
              <p className="font-medium text-sm">Both</p>
              <p className="text-xs text-gray-400">Perfect match</p>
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
                onClick={() => toggleGenre(genre.id)}
                className="py-2.5 px-3 rounded-xl text-xs font-medium transition-all"
                style={{
                  background: selectedGenres.includes(genre.id)
                    ? 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)'
                    : 'rgba(255, 255, 255, 0.05)',
                  border: selectedGenres.includes(genre.id)
                    ? '1px solid rgba(139, 92, 246, 0.5)'
                    : '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                {genre.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode Selection */}
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Choose Color Method
          </p>
          <div className="flex gap-3">
            <button
              onClick={() => setMode('picker')}
              className="flex-1 rounded-xl p-3 text-xs font-medium transition-all flex items-center justify-center gap-2"
              style={{
                background: mode === 'picker'
                  ? 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: mode === 'picker'
                  ? '1px solid rgba(139, 92, 246, 0.5)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <Palette className="size-4" />
              Color Picker
            </button>
            <button
              onClick={() => setMode('upload')}
              className="flex-1 rounded-xl p-3 text-xs font-medium transition-all flex items-center justify-center gap-2"
              style={{
                background: mode === 'upload'
                  ? 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)'
                  : 'rgba(255, 255, 255, 0.05)',
                border: mode === 'upload'
                  ? '1px solid rgba(139, 92, 246, 0.5)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <ImageIcon className="size-4" />
              Photo Eyedropper
            </button>
          </div>
        </div>

        {/* Color Picker Mode */}
        {mode === 'picker' && (
          <div>
            <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
              Select up to 2 Colors
            </p>
            <div 
              className="rounded-2xl p-6 flex flex-col items-center gap-4"
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div className="grid grid-cols-2 gap-3 w-full">
                <input
                  type="color"
                  onChange={(e) => handleColorPickerChange(e, 0)}
                  className="w-full h-24 rounded-xl cursor-pointer border-2 border-white/20"
                  style={{ background: 'transparent' }}
                />
                <input
                  type="color"
                  onChange={(e) => handleColorPickerChange(e, 1)}
                  className="w-full h-24 rounded-xl cursor-pointer border-2 border-white/20"
                  style={{ background: 'transparent' }}
                />
              </div>
              {selectedColors.length > 0 && (
                <div className="flex items-center gap-4">
                  {selectedColors.map((c, i) => (
                    <button key={i} onClick={() => toggleColorSelection(c)} className="text-center transition-all active:scale-95">
                      <div 
                        className="w-12 h-12 rounded-full mx-auto mb-2 border-2 border-white/30 relative"
                        style={{ background: colorToHex(c) }}
                      >
                        <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                          <span className="text-white text-xl font-bold">×</span>
                        </div>
                      </div>
                      <p className="text-xs font-mono text-gray-400">
                        {colorToHex(c).toUpperCase()}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Photo Eyedropper Mode */}
        {mode === 'upload' && (
          <div>
            <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
              Upload Photo & Pick Color
            </p>
            
            {!uploadedImage ? (
              <button
                onClick={handleUploadClick}
                className="w-full h-64 rounded-2xl flex flex-col items-center justify-center gap-3 text-gray-400 hover:text-purple-400 hover:border-purple-500/50 transition-all"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  backdropFilter: 'blur(10px)',
                  border: '2px dashed rgba(255, 255, 255, 0.2)',
                }}
              >
                <ImageIcon className="size-16" />
                <span className="text-sm font-medium">Upload Photo</span>
                <span className="text-xs text-gray-600">Click to select image</span>
              </button>
            ) : (
              <div className="space-y-3">
                <div 
                  className="rounded-2xl p-4 relative"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                  }}
                >
                  <canvas
                    ref={canvasRef}
                    onClick={handleCanvasClick}
                    className={`max-w-full h-auto mx-auto rounded-lg ${isEyedropper ? 'cursor-crosshair' : 'cursor-default'}`}
                    style={{ maxHeight: '300px' }}
                  />
                  <img
                    ref={imageRef}
                    src={uploadedImage}
                    alt="Upload"
                    className="hidden"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setIsEyedropper(!isEyedropper)}
                    className="flex-1 py-3 px-4 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-2"
                    style={{
                      background: isEyedropper
                        ? 'linear-gradient(135deg, #8B5CF6 0%, #3B82F6 100%)'
                        : 'rgba(255, 255, 255, 0.05)',
                      border: isEyedropper
                        ? '1px solid rgba(139, 92, 246, 0.5)'
                        : '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    <Pipette className="size-4" />
                    {isEyedropper ? 'Click on photo to pick color' : 'Pick Color from Photo'}
                  </button>
                  <button
                    onClick={handleUploadClick}
                    className="py-3 px-4 rounded-xl text-sm font-medium transition-all"
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    Change Photo
                  </button>
                </div>

                {/* Extracted Color Palette */}
                {extractedPalette && extractedPalette.length > 0 && (
                  <div 
                    className="rounded-2xl p-4"
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      backdropFilter: 'blur(10px)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    <p className="text-xs uppercase tracking-wider text-gray-500 mb-3 text-center">
                      🎨 Extracted Palette (Click to Select)
                    </p>
                    <div className="flex justify-center gap-3">
                      {extractedPalette.map((paletteColor, index) => {
                        const isSelected = selectedColors.some(c => c.r === paletteColor.r && c.g === paletteColor.g && c.b === paletteColor.b);
                        
                        return (
                          <button
                            key={index}
                            onClick={() => toggleColorSelection(paletteColor)}
                            className="flex flex-col items-center gap-2 transition-all active:scale-95"
                          >
                            <div 
                              className="size-16 rounded-2xl transition-all"
                              style={{ 
                                background: colorToHex(paletteColor),
                                border: isSelected 
                                  ? '3px solid rgba(168, 85, 247, 1)' 
                                  : '2px solid rgba(255, 255, 255, 0.2)',
                                boxShadow: isSelected 
                                  ? '0 0 20px rgba(168, 85, 247, 0.5)' 
                                  : 'none',
                              }}
                            />
                            <div className="text-center">
                              <p className="text-xs font-mono text-gray-400">
                                {colorToHex(paletteColor).toUpperCase()}
                              </p>
                                {isSelected && (
                                  <p className="text-xs text-purple-400 font-semibold mt-0.5">
                                  ✓ Selected
                                  </p>
                                )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedColors.length > 0 && (
                  <div 
                    className="rounded-2xl p-4 flex items-center gap-4"
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      backdropFilter: 'blur(10px)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    <div className="flex gap-3">
                      {selectedColors.map((c, i) => (
                        <button key={i} onClick={() => toggleColorSelection(c)} className="flex items-center gap-3 transition-all active:scale-95">
                          <div 
                            className="size-12 rounded-full border-2 border-white/30 flex-shrink-0 relative"
                            style={{ background: colorToHex(c) }}
                          >
                            <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                              <span className="text-white text-xl font-bold">×</span>
                            </div>
                          </div>
                          <div>
                            <p className="text-sm font-medium">Selected Color {i + 1}</p>
                            <p className="text-xs text-gray-500 font-mono">
                              {colorToHex(c)} • RGB({c.r}, {c.g}, {c.b})
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        )}

        {/* Lyrics Input */}
        <div className="flex-1">
          <p className="text-xs uppercase tracking-wider text-gray-500 mb-3">
            Enter Lyrics or Song Phrase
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
              placeholder="Type any lyrics you remember..."
              className="w-full bg-transparent pl-9 text-base outline-none placeholder:text-gray-600"
            />
          </div>

          <div className="text-xs text-gray-600 space-y-1 mt-3">
            <p>💡 Example: "spaghetti" + Red + K-Pop</p>
          </div>
        </div>

        {/* Search Button */}
        <button
          onClick={handleSearch}
          disabled={!lyrics.trim() || selectedColors.length === 0}
          className="w-full py-4 rounded-full font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95"
          style={{
            background: lyrics.trim() && selectedColors.length > 0
              ? 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)'
              : 'rgba(255, 255, 255, 0.1)',
          }}
        >
          Find Perfect Match 🎯
        </button>
      </div>
    </div>
  );
}
