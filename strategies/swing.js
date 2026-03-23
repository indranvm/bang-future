// strategies/swing.js
const { ema, rsi, atr, macd, bollingerBands, findSupportResistance, adx, volumeProfile } = require('./indicators');

function analyzeSwing(klines) {
  if (klines.length < 100) {
    return { 
      signal: 'NEUTRAL', 
      confidence: 0, 
      reason: ['Data tidak cukup untuk swing analysis'],
      riskRewardRatio: 0
    };
  }

  const last = klines[klines.length - 1];
  const prev = klines[klines.length - 2];
  const prev2 = klines[klines.length - 3];

  // Calculate indicators
  const ema21 = ema(klines, 21);
  const ema50 = ema(klines, 50);
  const ema100 = ema(klines, 100);
  const ema200 = ema(klines, 200);
  const currentRsi = rsi(klines, 14);
  const currentAtr = atr(klines, 14);
  const macdData = macd(klines);
  const bb = bollingerBands(klines, 20, 2);
  const sr = findSupportResistance(klines, 50);
  const adxData = adx(klines, 14);
  const vp = volumeProfile(klines);

  const ema21Val = ema21[ema21.length - 1];
  const ema50Val = ema50[ema50.length - 1];
  const ema100Val = ema100[ema100.length - 1];
  const ema200Val = ema200[ema200.length - 1];

  // Volume analysis
  const avgVolume = klines.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20;
  const volumeAboveAvg = last.volume > avgVolume * 1.2;
  const volumeSpike = last.volume > avgVolume * 1.8;

  // Trend strength
  const trendStrength = adxData.adx;
  const strongTrend = trendStrength > 20;

  // Price relative to POC (Point of Control)
  const nearPOC = Math.abs(last.close - vp.poc) / last.close < 0.02;

  // Check for key level proximity
  const nearSupport = sr.support.some(s => Math.abs(last.close - s) / s < 0.015);
  const nearResistance = sr.resistance.some(r => Math.abs(last.close - r) / r < 0.015);

  let signal = 'NEUTRAL';
  let entry = null, sl = null, tp = null;
  let confidence = 0;
  let reason = [];
  let riskRewardRatio = 0;

  // ===== BUY CONDITIONS (Swing) =====
  const buyConditions = {
    uptrend: last.close > ema21Val && ema21Val > ema50Val,
    strongUptrend: ema50Val > ema100Val && ema100Val > ema200Val,
    rsiHealthy: currentRsi > 40 && currentRsi < 65,
    macdBullish: macdData.macdLine > macdData.signalLine,
    macdCrossover: macdData.histogram > 0 && macdData.histogramPrev <= 0,
    pullbackToEMA: last.low <= ema21Val * 1.01 && last.close > ema21Val,
    volumeConfirmation: volumeAboveAvg,
    diPositive: adxData.plusDI > adxData.minusDI,
    nearSupportLevel: nearSupport,
    aboveMiddleBB: last.close > bb.middle
  };

  const buyScore = Object.values(buyConditions).filter(Boolean).length;

  // ===== SELL CONDITIONS (Swing) =====
  const sellConditions = {
    downtrend: last.close < ema21Val && ema21Val < ema50Val,
    strongDowntrend: ema50Val < ema100Val && ema100Val < ema200Val,
    rsiHealthy: currentRsi > 35 && currentRsi < 60,
    macdBearish: macdData.macdLine < macdData.signalLine,
    macdCrossover: macdData.histogram < 0 && macdData.histogramPrev >= 0,
    pullbackToEMA: last.high >= ema21Val * 0.99 && last.close < ema21Val,
    volumeConfirmation: volumeAboveAvg,
    diNegative: adxData.minusDI > adxData.plusDI,
    nearResistanceLevel: nearResistance,
    belowMiddleBB: last.close < bb.middle
  };

  const sellScore = Object.values(sellConditions).filter(Boolean).length;

  // Generate signals with optimal R:R
  if (buyScore >= 6 && (strongTrend || buyConditions.strongUptrend)) {
    signal = 'BUY';
    entry = last.close;
    
    // Calculate SL based on structure
    const recentLow = Math.min(...klines.slice(-5).map(k => k.low));
    const supportBasedSL = sr.support[0] ? sr.support[0] * 0.995 : recentLow - currentAtr;
    const emaBasedSL = ema50Val - currentAtr * 0.5;
    
    // Use the tighter SL but not too tight
    sl = Math.max(supportBasedSL, emaBasedSL);
    sl = Math.max(sl, entry - (entry * 0.02)); // Max 2% SL
    sl = Math.min(sl, entry - (entry * 0.005)); // Min 0.5% SL
    
    const slDistance = entry - sl;
    
    // TP based on R:R minimum 3:1 for swing
    const resistanceTP = sr.resistance[0] || entry + (currentAtr * 4);
    const rrTP = entry + (slDistance * 3); // 3:1 R:R minimum
    tp = Math.min(resistanceTP, rrTP);
    
    // If TP is too close, adjust for 3:1
    if ((tp - entry) / slDistance < 3) {
      tp = entry + (slDistance * 3);
    }
    
    riskRewardRatio = (tp - entry) / slDistance;
    
    // Calculate confidence
    confidence = Math.min(95, 45 + (buyScore * 5));
    if (buyConditions.macdCrossover) confidence += 8;
    if (volumeSpike) confidence += 5;
    if (buyConditions.strongUptrend) confidence += 7;
    
    reason = [];
    if (buyConditions.uptrend) reason.push('Uptrend konfirmasi EMA');
    if (buyConditions.strongUptrend) reason.push('Strong Uptrend (EMA50>100>200)');
    if (buyConditions.pullbackToEMA) reason.push('Pullback ke EMA21');
    if (buyConditions.macdBullish) reason.push('MACD Bullish');
    if (buyConditions.macdCrossover) reason.push('MACD Crossover');
    if (buyConditions.nearSupportLevel) reason.push('Near Support Level');
    if (buyConditions.diPositive) reason.push('ADX Bullish (+DI > -DI)');
    
  } else if (sellScore >= 6 && (strongTrend || sellConditions.strongDowntrend)) {
    signal = 'SELL';
    entry = last.close;
    
    // Calculate SL based on structure
    const recentHigh = Math.max(...klines.slice(-5).map(k => k.high));
    const resistanceBasedSL = sr.resistance[0] ? sr.resistance[0] * 1.005 : recentHigh + currentAtr;
    const emaBasedSL = ema50Val + currentAtr * 0.5;
    
    sl = Math.min(resistanceBasedSL, emaBasedSL);
    sl = Math.min(sl, entry + (entry * 0.02)); // Max 2% SL
    sl = Math.max(sl, entry + (entry * 0.005)); // Min 0.5% SL
    
    const slDistance = sl - entry;
    
    // TP based on R:R minimum 3:1 for swing
    const supportTP = sr.support[0] || entry - (currentAtr * 4);
    const rrTP = entry - (slDistance * 3); // 3:1 R:R minimum
    tp = Math.max(supportTP, rrTP);
    
    if ((entry - tp) / slDistance < 3) {
      tp = entry - (slDistance * 3);
    }
    
    riskRewardRatio = (entry - tp) / slDistance;
    
    confidence = Math.min(95, 45 + (sellScore * 5));
    if (sellConditions.macdCrossover) confidence += 8;
    if (volumeSpike) confidence += 5;
    if (sellConditions.strongDowntrend) confidence += 7;
    
    reason = [];
    if (sellConditions.downtrend) reason.push('Downtrend konfirmasi EMA');
    if (sellConditions.strongDowntrend) reason.push('Strong Downtrend (EMA50<100<200)');
    if (sellConditions.pullbackToEMA) reason.push('Rejection dari EMA21');
    if (sellConditions.macdBearish) reason.push('MACD Bearish');
    if (sellConditions.macdCrossover) reason.push('MACD Crossover');
    if (sellConditions.nearResistanceLevel) reason.push('Near Resistance Level');
    if (sellConditions.diNegative) reason.push('ADX Bearish (-DI > +DI)');
  }

  // Filter weak signals
  const emaSpread = Math.abs(ema21Val - ema50Val) / ema21Val;
  if (emaSpread < 0.003 && signal !== 'NEUTRAL') {
    confidence = Math.max(0, confidence - 20);
    if (confidence < 55) {
      signal = 'NEUTRAL';
      reason.push('Market sideways (EMA terlalu rapat)');
    }
  }

  return {
    signal,
    entry: signal !== 'NEUTRAL' ? parseFloat(entry.toFixed(6)) : null,
    sl: signal !== 'NEUTRAL' ? parseFloat(sl.toFixed(6)) : null,
    tp: signal !== 'NEUTRAL' ? parseFloat(tp.toFixed(6)) : null,
    confidence: Math.round(confidence),
    reason,
    rsi: parseFloat(currentRsi.toFixed(2)),
    atr: parseFloat(currentAtr.toFixed(6)),
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    indicators: {
      ema21: parseFloat(ema21Val.toFixed(6)),
      ema50: parseFloat(ema50Val.toFixed(6)),
      ema100: parseFloat(ema100Val.toFixed(6)),
      ema200: parseFloat(ema200Val.toFixed(6)),
      macd: {
        line: parseFloat(macdData.macdLine.toFixed(6)),
        signal: parseFloat(macdData.signalLine.toFixed(6)),
        histogram: parseFloat(macdData.histogram.toFixed(6))
      },
      bb: {
        upper: bb.upper ? parseFloat(bb.upper.toFixed(6)) : null,
        middle: bb.middle ? parseFloat(bb.middle.toFixed(6)) : null,
        lower: bb.lower ? parseFloat(bb.lower.toFixed(6)) : null
      },
      adx: parseFloat(trendStrength.toFixed(2)),
      poc: parseFloat(vp.poc.toFixed(6))
    },
    supportResistance: {
      support: sr.support.map(s => parseFloat(s.toFixed(6))),
      resistance: sr.resistance.map(r => parseFloat(r.toFixed(6)))
    }
  };
}

module.exports = { analyzeSwing };