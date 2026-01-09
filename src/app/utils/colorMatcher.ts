// Color matching utility to compare album covers with user's photo

// Convert RGB to LAB color space for better perceptual color distance
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  // Normalize RGB values
  r = r / 255;
  g = g / 255;
  b = b / 255;

  // Convert to linear RGB
  r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
  g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
  b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

  // Convert to XYZ
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) * 100;
  let y = (r * 0.2126 + g * 0.7152 + b * 0.0722) * 100;
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) * 100;

  // Normalize for D65 white point
  x = x / 95.047;
  y = y / 100.000;
  z = z / 108.883;

  // Convert to LAB
  x = x > 0.008856 ? Math.pow(x, 1/3) : (7.787 * x) + 16/116;
  y = y > 0.008856 ? Math.pow(y, 1/3) : (7.787 * y) + 16/116;
  z = z > 0.008856 ? Math.pow(z, 1/3) : (7.787 * z) + 16/116;

  const L = (116 * y) - 16;
  const A = 500 * (x - y);
  const B = 200 * (y - z);

  return [L, A, B];
}

// Calculate color distance using CIEDE2000 (simplified version)
function colorDistance(lab1: [number, number, number], lab2: [number, number, number]): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  
  const deltaL = L1 - L2;
  const deltaA = a1 - a2;
  const deltaB = b1 - b2;
  
  // Simplified CIEDE2000 - just Euclidean distance in LAB space
  return Math.sqrt(deltaL * deltaL + deltaA * deltaA + deltaB * deltaB);
}

function rgbToSaturation(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max <= 1e-6) return 0;
  return (max - min) / max;
}

function applyNeutralPenalty(similarity: number, userRgb: [number, number, number], paletteRgb: [number, number, number]): number {
  const userSat = rgbToSaturation(userRgb);
  const palSat = rgbToSaturation(paletteRgb);
  if (userSat >= 0.22 && palSat <= 0.10) return similarity * 0.55;
  if (userSat >= 0.18 && palSat <= 0.08) return similarity * 0.65;
  return similarity;
}

// Extract dominant color from an image URL using ColorThief
export async function extractColorFromUrl(imageUrl: string): Promise<[number, number, number]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      
      // Get image data
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = imageData.data;
      
      // Simple color extraction - get most common color
      const colorCounts: { [key: string]: number } = {};
      
      for (let i = 0; i < pixels.length; i += 4 * 10) { // Sample every 10th pixel
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        
        // Quantize colors to reduce variations
        const quantizedR = Math.round(r / 32) * 32;
        const quantizedG = Math.round(g / 32) * 32;
        const quantizedB = Math.round(b / 32) * 32;
        
        const key = `${quantizedR},${quantizedG},${quantizedB}`;
        colorCounts[key] = (colorCounts[key] || 0) + 1;
      }
      
      // Find most common color
      let maxCount = 0;
      let dominantColor = [128, 128, 128];
      
      for (const [color, count] of Object.entries(colorCounts)) {
        if (count > maxCount) {
          maxCount = count;
          dominantColor = color.split(',').map(Number);
        }
      }
      
      resolve(dominantColor as [number, number, number]);
    };
    
    img.onerror = () => {
      reject(new Error('Failed to load image'));
    };
    
    img.src = imageUrl;
  });
}

// Extract top palette colors and their approximate proportions from an image URL
// Returns up to 3 colors with weights summing to ~1
export async function extractPaletteFromUrl(imageUrl: string): Promise<{ rgb: [number, number, number]; weight: number }[]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      // Resize to small size to speed up analysis
      const size = 64;
      canvas.width = size;
      canvas.height = size;
      ctx.drawImage(img, 0, 0, size, size);
      
      const imageData = ctx.getImageData(0, 0, size, size);
      const pixels = imageData.data;
      
      const colorCounts: { [key: string]: { r: number; g: number; b: number; count: number } } = {};
      let totalSamples = 0;
      
      for (let i = 0; i < pixels.length; i += 4 * 4) { // sample every 4th pixel
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const a = pixels[i + 3];
        if (a < 128) continue;
        
        // Quantize to reduce similar colors
        const qR = Math.round(r / 32) * 32;
        const qG = Math.round(g / 32) * 32;
        const qB = Math.round(b / 32) * 32;
        const key = `${qR},${qG},${qB}`;
        
        if (!colorCounts[key]) {
          colorCounts[key] = { r: 0, g: 0, b: 0, count: 0 };
        }
        colorCounts[key].r += r;
        colorCounts[key].g += g;
        colorCounts[key].b += b;
        colorCounts[key].count++;
        totalSamples++;
      }
      
      const sorted = Object.values(colorCounts)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);
      
      const palette = sorted.map(bucket => ({
        rgb: [
          Math.round(bucket.r / bucket.count),
          Math.round(bucket.g / bucket.count),
          Math.round(bucket.b / bucket.count),
        ] as [number, number, number],
        weight: bucket.count / Math.max(1, totalSamples),
      }));
      
      // Normalize weights to sum to 1
      const sumW = palette.reduce((s, p) => s + p.weight, 0) || 1;
      const normalized = palette.map(p => ({ rgb: p.rgb, weight: p.weight / sumW }));
      
      resolve(normalized);
    };
    
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = imageUrl;
  });
}

// Calculate similarity score between two colors (0-100, higher is better)
// Uses NON-LINEAR function: similarity decreases sharply as distance increases
// This makes close matches score much higher than distant ones
export function calculateColorSimilarity(
  userColor: [number, number, number],
  albumColor: [number, number, number]
): number {
  const userLab = rgbToLab(...userColor);
  const albumLab = rgbToLab(...albumColor);
  
  const distance = colorDistance(userLab, albumLab);
  
  // NON-LINEAR similarity function (sharper drop-off)
  // Using squared function: similarity = 100 * (1 - (distance/maxDistance)^2)
  // This makes close colors (distance < 20) score very high
  // And distant colors (distance > 50) score very low (more accurate matching)
  // 
  // In LAB color space, max perceptible distance is ~100
  // But we use 70 as threshold to make it more sensitive
  const maxDistance = 70;
  const normalizedDistance = Math.min(distance / maxDistance, 1);
  
  // Squared function: much sharper drop-off than linear
  // Distance 0:   similarity = 100 (perfect match)
  // Distance 20:  similarity = ~92 (very close, still high)
  // Distance 35:  similarity = ~75 (moderate, decent score)
  // Distance 50:  similarity = ~49 (distant, low score)
  // Distance 70+: similarity = 0 (very distant, no match)
  const similarity = 100 * (1 - normalizedDistance * normalizedDistance);
  
  return Math.max(0, similarity);
}

// Calculate similarity for multiple colors
// When user selects multiple colors, we want albums that have regions similar to EACH color
// Example: User selects [Red, Blue] → Album should have red regions AND blue regions
// Mixed color (Purple) should get LOW score because it's not close to either Red or Blue
export function calculateMultipleColorSimilarity(
  userColors: [number, number, number][],
  albumColor: [number, number, number]
): number {
  if (userColors.length === 0) return 0;
  if (userColors.length === 1) {
    return calculateColorSimilarity(userColors[0], albumColor);
  }
  
  const individualSimilarities = userColors.map(color => 
    calculateColorSimilarity(color, albumColor)
  );
  
  const sumSimilarity = individualSimilarities.reduce((sum, s) => sum + s, 0);
  
  const normalizedSimilarity = Math.min(100, sumSimilarity / userColors.length);
  
  return normalizedSimilarity;
}

// Multi-color similarity using album palette with ratio bonus
// Rewards albums where the palette weights for the matched colors are balanced (e.g., ~50/50)
export function calculateMultipleColorSimilarityWithPalette(
  userColors: [number, number, number][],
  albumPalette: { rgb: [number, number, number]; weight: number }[]
): number {
  if (userColors.length === 0) return 0;
  if (userColors.length === 1) {
    // Use the best palette color match
    const best = albumPalette
      .map(p => calculateColorSimilarity(userColors[0], p.rgb))
      .reduce((m, s) => Math.max(m, s), 0);
    return best;
  }
  
  // For two colors: match each user color to the best palette color (allow same palette color if necessary)
  const palette = albumPalette.slice(0, 5);
  const u1 = userColors[0];
  const u2 = userColors[1];

  type Pairing = {
    sim1: number;
    sim2: number;
    w1: number;
    w2: number;
    same: boolean;
  };

  const pairings: Pairing[] = [];

  for (let i = 0; i < palette.length; i++) {
    for (let j = 0; j < palette.length; j++) {
      const p1 = palette[i];
      const p2 = palette[j];
      let sim1 = calculateColorSimilarity(u1, p1.rgb);
      let sim2 = calculateColorSimilarity(u2, p2.rgb);
      sim1 = applyNeutralPenalty(sim1, u1, p1.rgb);
      sim2 = applyNeutralPenalty(sim2, u2, p2.rgb);
      pairings.push({
        sim1,
        sim2,
        w1: p1.weight,
        w2: p2.weight,
        same: i === j,
      });
    }
  }

  const best = pairings.sort((a, b) => {
    const aMin = Math.min(a.sim1, a.sim2);
    const bMin = Math.min(b.sim1, b.sim2);
    if (bMin !== aMin) return bMin - aMin;
    const aAvg = (a.sim1 + a.sim2) / 2;
    const bAvg = (b.sim1 + b.sim2) / 2;
    return bAvg - aAvg;
  })[0];

  if (!best) return 0;

  const minSim = Math.min(best.sim1, best.sim2);
  const avgSim = (best.sim1 + best.sim2) / 2;

  let base = minSim * 0.75 + avgSim * 0.25;

  if (best.same) {
    base *= 0.75;
    return Math.min(100, Math.max(0, base));
  }

  const sumW = Math.max(1e-6, best.w1 + best.w2);
  const n1 = best.w1 / sumW;
  const n2 = best.w2 / sumW;
  const ratioDiff = Math.abs(n1 - n2);
  const ratioScore = 1 - Math.min(1, ratioDiff);

  const qualityFactor = Math.min(1, minSim / 80);
  const bonus = 18 * ratioScore * qualityFactor;

  return Math.min(100, Math.max(0, base + bonus));
}
