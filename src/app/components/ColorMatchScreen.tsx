import { useState, useRef, useEffect } from 'react';
import { Pipette, Image as ImageIcon, Palette } from 'lucide-react';

interface ColorMatchScreenProps {
  onSwitchMode: (mode: 'lyric' | 'color' | 'both') => void;
  onColorSelect: (colors: { r: number; g: number; b: number }[], genre?: string | string[]) => void;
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

export function ColorMatchScreen({ onSwitchMode, onColorSelect }: ColorMatchScreenProps) {
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['all']);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [selectedColors, setSelectedColors] = useState<{ r: number; g: number; b: number }[]>([]);
  const [mode, setMode] = useState<'upload' | 'picker'>('picker');
  const [isEyedropper, setIsEyedropper] = useState(false);
  const [extractedPalette, setExtractedPalette] = useState<{ r: number; g: number; b: number }[] | null>(null);
  const [hasShownMaxColorsWarning, setHasShownMaxColorsWarning] = useState(false);
  const [pickerValue, setPickerValue] = useState('#000000');
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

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

  const toggleGenre = (genreId: string) => {
    // Special handling for "all"
    if (genreId === 'all') {
      setSelectedGenres(['all']);
      return;
    }

    const isSelected = selectedGenres.includes(genreId);

    if (isSelected) {
      const next = selectedGenres.filter((g) => g !== genreId);
      setSelectedGenres(next.length === 0 ? ['all'] : next);
    } else {
      // Remove "all" if a specific genre is chosen
      const current = selectedGenres.filter((g) => g !== 'all');
      if (current.length < 2) {
        setSelectedGenres([...current, genreId]);
      } else {
        // Replace the first selected genre to keep max 2
        setSelectedGenres([current[1], genreId]);
      }
    }
  };

  const extractPaletteFromImage = async (imageBase64: string) => {
    try {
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
          setSelectedColors([sortedColors[0]]);
        }
      };
    } catch (error) {
      console.error('Failed to extract palette:', error);
    }
  };

  const toggleColorSelection = (color: { r: number; g: number; b: number }) => {
    const isSelected = selectedColors.some(
      c => c.r === color.r && c.g === color.g && c.b === color.b
    );

    if (isSelected) {
      // Remove color
      setSelectedColors(selectedColors.filter(
        c => !(c.r === color.r && c.g === color.g && c.b === color.b)
      ));
    } else {
      // Add color (max 2)
      if (selectedColors.length < 2) {
        setSelectedColors([...selectedColors, color]);
      } else {
        alert('Maximum 2 colors allowed! Unselect a color first.');
      }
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

    // Add to selected colors (max 2)
    toggleColorSelection(color);
  };

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const hex = e.target.value;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const newColor = { r, g, b };
    setPickerValue(hex);

    if (selectedColors.length === 0) {
      setSelectedColors([newColor]);
      setHasShownMaxColorsWarning(false);
      return;
    }

    if (selectedColors.length === 1) {
      const first = selectedColors[0];
      setSelectedColors([first, newColor]);
      setHasShownMaxColorsWarning(false);
      return;
    }

    if (!hasShownMaxColorsWarning) {
      alert(
        'You already selected 2 colors.\n\nClick one of the selected color circles below to remove it, then pick a new color.'
      );
      setHasShownMaxColorsWarning(true);
    }
  };

  useEffect(() => {
    if (selectedColors.length < 2) {
      setHasShownMaxColorsWarning(false);
    }
  }, [selectedColors.length]);
  
  useEffect(() => {
    if (selectedColors.length === 0) {
      setPickerValue('#000000');
      return;
    }
    const last = selectedColors[selectedColors.length - 1];
    setPickerValue(
      `#${((1 << 24) + (last.r << 16) + (last.g << 8) + last.b)
        .toString(16)
        .slice(1)}`
    );
  }, [selectedColors]);
  const handleSearch = () => {
    if (selectedColors.length > 0) {
      const effectiveGenre: string | string[] =
        selectedGenres.includes('all') && selectedGenres.length === 1
          ? 'all'
          : selectedGenres;
      onColorSelect(selectedColors, effectiveGenre);
    }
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
            Find albums by color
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
              <p className="font-medium text-gray-500 text-sm">Keyword</p>
              <p className="text-xs text-gray-600">Match keyword</p>
            </button>
            <div 
              className="flex-1 rounded-2xl p-3 text-sm cursor-default"
              style={{
                background: 'rgba(139, 92, 246, 0.2)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(139, 92, 246, 0.3)',
              }}
            >
              <p className="font-medium text-sm">Color</p>
              <p className="text-xs text-gray-400">Match colors</p>
            </div>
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
              Select Colors (Up to 2)
            </p>
            <div 
              className="rounded-2xl p-6 flex flex-col items-center gap-4"
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <input
                type="color"
                onChange={handleColorPickerChange}
                value={pickerValue}
                onPointerDown={() => setPickerValue('#000000')}
                onBlur={() => {
                  if (selectedColors.length === 0) {
                    setPickerValue('#000000');
                  } else {
                    const last = selectedColors[selectedColors.length - 1];
                    setPickerValue(
                      `#${((1 << 24) + (last.r << 16) + (last.g << 8) + last.b)
                        .toString(16)
                        .slice(1)}`
                    );
                  }
                }}
                disabled={selectedColors.length >= 2}
                className="w-full h-32 rounded-xl cursor-pointer border-2 border-white/20"
                style={{ background: 'transparent' }}
                title={
                  selectedColors.length >= 2
                    ? 'Maximum 2 colors selected. Click circles below to remove.'
                    : 'Click to add color (select again to remove)'
                }
              />
              
              {/* Selected Colors Display */}
              {selectedColors.length > 0 ? (
                <div className="w-full">
                  <p className="text-xs text-gray-500 mb-3 text-center">
                    Selected Colors ({selectedColors.length}/2) - Click to remove
                  </p>
                  <div className="flex justify-center gap-3 flex-wrap">
                    {selectedColors.map((color, index) => (
                      <button
                        key={index}
                        onClick={() => toggleColorSelection(color)}
                        className="flex flex-col items-center gap-2 transition-all active:scale-95 hover:opacity-75"
                      >
                        <div 
                          className="size-16 rounded-full border-2 border-white/30 relative"
                          style={{ background: colorToHex(color) }}
                        >
                          {/* X icon on hover */}
                          <div 
                            className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                          >
                            <span className="text-white text-xl font-bold">×</span>
                          </div>
                        </div>
                        <div className="text-center">
                          <p className="text-xs font-mono text-gray-400">
                            {colorToHex(color).toUpperCase()}
                          </p>
                          <p className="text-[10px] text-gray-600">
                            RGB({color.r}, {color.g}, {color.b})
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                  {selectedColors.length >= 2 && (
                    <p className="text-xs text-purple-400 text-center mt-2">
                      ✓ Maximum 2 colors selected
                    </p>
                  )}
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm text-gray-500">
                    Pick a color from above
                  </p>
                  <p className="text-xs text-gray-600 mt-1">
                    You can select up to 2 colors
                  </p>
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
                className="w-full rounded-2xl flex flex-col items-center justify-center gap-4 transition-all active:scale-95 py-12"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  backdropFilter: 'blur(10px)',
                  border: '2px dashed rgba(139, 92, 246, 0.3)',
                }}
              >
                <div
                  className="size-16 rounded-full flex items-center justify-center"
                  style={{
                    background: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
                  }}
                >
                  <ImageIcon className="size-8" />
                </div>
                <div className="text-center">
                  <p className="text-base font-semibold mb-1">
                    Upload Photo
                  </p>
                  <p className="text-xs text-gray-400">
                    Tap to select from gallery
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </button>
            ) : (
              <div 
                className="rounded-2xl p-4 flex flex-col items-center gap-4"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  backdropFilter: 'blur(10px)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  className="rounded-xl max-w-full cursor-crosshair border-2 border-white/20"
                  style={{
                    cursor: isEyedropper ? 'crosshair' : 'default',
                  }}
                />
                <img ref={imageRef} src={uploadedImage} className="hidden" alt="" />
                
                <div className="flex gap-2 w-full">
                  <button
                    onClick={() => setIsEyedropper(!isEyedropper)}
                    className="flex-1 rounded-xl py-2.5 px-4 text-xs font-medium transition-all flex items-center justify-center gap-2"
                    style={{
                      background: isEyedropper
                        ? 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)'
                        : 'rgba(255, 255, 255, 0.1)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                    }}
                  >
                    <Pipette className="size-4" />
                    {isEyedropper ? 'Click on Image' : 'Pick Color'}
                  </button>
                  <button
                    onClick={handleUploadClick}
                    className="rounded-xl py-2.5 px-4 text-xs font-medium transition-all"
                    style={{
                      background: 'rgba(255, 255, 255, 0.1)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                    }}
                  >
                    Change Photo
                  </button>
                </div>

                {/* Extracted Color Palette */}
                {extractedPalette && extractedPalette.length > 0 && (
                  <div className="w-full">
                    <p className="text-xs uppercase tracking-wider text-gray-500 mb-3 text-center">
                      🎨 Extracted Palette (Select up to 2 colors)
                    </p>
                    <div className="flex justify-center gap-3">
                      {extractedPalette.map((paletteColor, index) => {
                        const isSelected = selectedColors.some(
                          c => c.r === paletteColor.r && c.g === paletteColor.g && c.b === paletteColor.b
                        );
                        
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

                {/* Selected Colors Display */}
                {selectedColors.length > 0 && (
                  <div 
                    className="w-full rounded-xl p-4"
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                    }}
                  >
                    <p className="text-xs text-gray-500 mb-3 text-center">
                      Selected Colors ({selectedColors.length}/2) - Click to remove
                    </p>
                    <div className="flex justify-center gap-2 flex-wrap">
                      {selectedColors.map((color, index) => (
                        <button 
                          key={index} 
                          onClick={() => toggleColorSelection(color)}
                          className="text-center transition-all active:scale-95 hover:opacity-75"
                        >
                          <div 
                            className="size-12 rounded-full mx-auto mb-1 border-2 border-white/30 relative"
                            style={{ background: colorToHex(color) }}
                          >
                            {/* X icon on hover */}
                            <div 
                              className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                            >
                              <span className="text-white text-xl font-bold">×</span>
                            </div>
                          </div>
                          <p className="text-[10px] font-mono text-gray-500">
                            {colorToHex(color).toUpperCase()}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Search Button */}
        <button
          onClick={handleSearch}
          disabled={selectedColors.length === 0}
          className="w-full py-4 rounded-full font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95"
          style={{
            background: selectedColors.length > 0
              ? 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)'
              : 'rgba(255, 255, 255, 0.1)',
          }}
        >
          Find Songs 🎨
        </button>

        {/* Info */}
        <div className="text-xs text-gray-600 space-y-1">
          <p>🎨 How it works:</p>
          <p className="pl-4">• Select 1-2 colors using picker or photo</p>
          <p className="pl-4">• Multiple colors: Finds albums with both colors</p>
          <p className="pl-4">• AI matches album covers by color similarity</p>
          <p className="pl-4">• Discover music with similar vibes</p>
        </div>
      </div>
    </div>
  );
}
