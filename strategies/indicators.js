// strategies/indicators.js

function sma(data, period) {
  const closes = data.map(d => d.close);
  const result = [];
  for (let i = period - 1; i < closes.length; i++) {
    const sum = closes.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
    result.push(sum / period);
  }
  return result;
}

function ema(data, period) {
  const k = 2 / (period + 1);
  const emaArr = [data[0].close];
  for (let i = 1; i < data.length; i++) {
    emaArr.push(data[i].close * k + emaArr[i - 1] * (1 - k));
  }
  return emaArr;
}

function rsi(data, period = 14) {
  const deltas = data.map((d, i) => i === 0 ? 0 : d.close - data[i - 1].close);
  const gains = deltas.map(d => d > 0 ? d : 0);
  const losses = deltas.map(d => d < 0 ? -d : 0);

  let avgGain = gains.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;

  if (avgLoss === 0) return 100;

  for (let i = period + 1; i < deltas.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
  }

  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

function atr(data, period = 14) {
  const tr = [];
  for (let i = 1; i < data.length; i++) {
    const high = data[i].high;
    const low = data[i].low;
    const prevClose = data[i - 1].close;
    tr.push(Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)));
  }
  const sum = tr.slice(-period).reduce((a, b) => a + b, 0);
  return sum / period;
}

// MACD Indicator
function macd(data, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const emaFast = ema(data, fastPeriod);
  const emaSlow = ema(data, slowPeriod);
  
  const macdLine = emaFast.map((fast, i) => fast - emaSlow[i]);
  
  // Calculate signal line (EMA of MACD)
  const k = 2 / (signalPeriod + 1);
  const signalLine = [macdLine[0]];
  for (let i = 1; i < macdLine.length; i++) {
    signalLine.push(macdLine[i] * k + signalLine[i - 1] * (1 - k));
  }
  
  const histogram = macdLine.map((m, i) => m - signalLine[i]);
  
  return {
    macdLine: macdLine[macdLine.length - 1],
    signalLine: signalLine[signalLine.length - 1],
    histogram: histogram[histogram.length - 1],
    histogramPrev: histogram[histogram.length - 2] || 0
  };
}

// Bollinger Bands
function bollingerBands(data, period = 20, stdDev = 2) {
  const closes = data.map(d => d.close);
  
  if (closes.length < period) {
    return { upper: null, middle: null, lower: null, bandwidth: null };
  }
  
  const slice = closes.slice(-period);
  const middle = slice.reduce((a, b) => a + b, 0) / period;
  
  const variance = slice.reduce((sum, val) => sum + Math.pow(val - middle, 2), 0) / period;
  const sd = Math.sqrt(variance);
  
  const upper = middle + (stdDev * sd);
  const lower = middle - (stdDev * sd);
  const bandwidth = ((upper - lower) / middle) * 100;
  
  return { upper, middle, lower, bandwidth };
}

// Support and Resistance Levels
function findSupportResistance(data, lookback = 50) {
  const recent = data.slice(-lookback);
  const highs = recent.map(d => d.high);
  const lows = recent.map(d => d.low);
  
  // Find local peaks and troughs
  const resistanceLevels = [];
  const supportLevels = [];
  
  for (let i = 2; i < recent.length - 2; i++) {
    // Local high (resistance)
    if (highs[i] > highs[i - 1] && highs[i] > highs[i - 2] &&
        highs[i] > highs[i + 1] && highs[i] > highs[i + 2]) {
      resistanceLevels.push(highs[i]);
    }
    // Local low (support)
    if (lows[i] < lows[i - 1] && lows[i] < lows[i - 2] &&
        lows[i] < lows[i + 1] && lows[i] < lows[i + 2]) {
      supportLevels.push(lows[i]);
    }
  }
  
  // Cluster nearby levels
  const clusterLevels = (levels, threshold = 0.01) => {
    if (levels.length === 0) return [];
    levels.sort((a, b) => a - b);
    const clusters = [[levels[0]]];
    
    for (let i = 1; i < levels.length; i++) {
      const lastCluster = clusters[clusters.length - 1];
      const lastAvg = lastCluster.reduce((a, b) => a + b, 0) / lastCluster.length;
      
      if (Math.abs(levels[i] - lastAvg) / lastAvg < threshold) {
        lastCluster.push(levels[i]);
      } else {
        clusters.push([levels[i]]);
      }
    }
    
    return clusters
      .map(c => c.reduce((a, b) => a + b, 0) / c.length)
      .sort((a, b) => b - a);
  };
  
  const currentPrice = data[data.length - 1].close;
  const resistance = clusterLevels(resistanceLevels).filter(r => r > currentPrice);
  const support = clusterLevels(supportLevels).filter(s => s < currentPrice);
  
  return {
    resistance: resistance.slice(0, 3),
    support: support.slice(-3).reverse()
  };
}

// Stochastic RSI
function stochasticRsi(data, period = 14, kPeriod = 3, dPeriod = 3) {
  const rsiValues = [];
  
  for (let i = period; i < data.length; i++) {
    const slice = data.slice(i - period, i + 1);
    rsiValues.push(rsi(slice, period));
  }
  
  if (rsiValues.length < period) {
    return { k: 50, d: 50 };
  }
  
  const recentRsi = rsiValues.slice(-period);
  const minRsi = Math.min(...recentRsi);
  const maxRsi = Math.max(...recentRsi);
  
  const currentRsi = rsiValues[rsiValues.length - 1];
  const stochRsi = maxRsi === minRsi ? 50 : ((currentRsi - minRsi) / (maxRsi - minRsi)) * 100;
  
  return { k: stochRsi, d: stochRsi }; // Simplified
}

// Volume Profile
function volumeProfile(data, bins = 10) {
  const closes = data.map(d => d.close);
  const volumes = data.map(d => d.volume);
  
  const minPrice = Math.min(...closes);
  const maxPrice = Math.max(...closes);
  const range = maxPrice - minPrice;
  const binSize = range / bins;
  
  const profile = new Array(bins).fill(0);
  
  for (let i = 0; i < closes.length; i++) {
    const binIndex = Math.min(bins - 1, Math.floor((closes[i] - minPrice) / binSize));
    profile[binIndex] += volumes[i];
  }
  
  const maxVolumeIndex = profile.indexOf(Math.max(...profile));
  const poc = minPrice + (maxVolumeIndex + 0.5) * binSize; // Point of Control
  
  return { poc, profile };
}

// ADX - Average Directional Index
function adx(data, period = 14) {
  if (data.length < period + 1) {
    return { adx: 25, plusDI: 25, minusDI: 25 };
  }
  
  const tr = [];
  const plusDM = [];
  const minusDM = [];
  
  for (let i = 1; i < data.length; i++) {
    const high = data[i].high;
    const low = data[i].low;
    const prevHigh = data[i - 1].high;
    const prevLow = data[i - 1].low;
    const prevClose = data[i - 1].close;
    
    tr.push(Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)));
    
    const upMove = high - prevHigh;
    const downMove = prevLow - low;
    
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  
  // Smooth with EMA
  const smoothTR = tr.slice(-period).reduce((a, b) => a + b, 0);
  const smoothPlusDM = plusDM.slice(-period).reduce((a, b) => a + b, 0);
  const smoothMinusDM = minusDM.slice(-period).reduce((a, b) => a + b, 0);
  
  const plusDI = (smoothPlusDM / smoothTR) * 100;
  const minusDI = (smoothMinusDM / smoothTR) * 100;
  const dx = Math.abs(plusDI - minusDI) / (plusDI + minusDI) * 100;
  
  return { adx: dx, plusDI, minusDI };
}

module.exports = { 
  sma, 
  ema, 
  rsi, 
  atr, 
  macd, 
  bollingerBands, 
  findSupportResistance, 
  stochasticRsi, 
  volumeProfile,
  adx 
};