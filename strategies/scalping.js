// strategies/scalping.js
const { ema, rsi, atr, macd, bollingerBands, stochasticRsi, adx } = require('./indicators');

function analyzeScalping(klines) {
  if (klines.length < 50) {
    return { 
      signal: 'NEUTRAL', 
      confidence: 0, 
      reason: ['Data tidak cukup untuk analisis scalping'],
      riskRewardRatio: 0
    };
  }

  const last = klines[klines.length - 1];
  const prev = klines[klines.length - 2];
  const prev2 = klines[klines.length - 3];

  // Calculate indicators
  const ema9 = ema(klines, 9);
  const ema21 = ema(klines, 21);
  const ema50 = ema(klines, 50);
  const currentRsi = rsi(klines, 14);
  const currentAtr = atr(klines, 14);
  const macdData = macd(klines);
  const bb = bollingerBands(klines, 20, 2);
  const stochRsi = stochasticRsi(klines);
  const adxData = adx(klines, 14);

  const ema9Val = ema9[ema9.length - 1];
  const ema21Val = ema21[ema21.length - 1];
  const ema50Val = ema50[ema50.length - 1];

  // Volume analysis
  const avgVolume = klines.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20;
  const volumeUp = last.volume > avgVolume * 1.3;
  const volumeSpike = last.volume > avgVolume * 2;

  // Price action
  const bullishCandle = last.close > last.open;
  const bearishCandle = last.close < last.open;
  const bodySize = Math.abs(last.close - last.open);
  const candleRange = last.high - last.low;
  const strongCandle = bodySize > candleRange * 0.6;

  // Trend strength
  const trendStrength = adxData.adx;
  const strongTrend = trendStrength > 25;

  let signal = 'NEUTRAL';
  let entry = null, sl = null, tp = null;
  let confidence = 0;
  let reason = [];
  let riskRewardRatio = 0;

  // ===== BUY CONDITIONS (Scalping) =====
  const buyConditions = {
    emaAlignment: last.close > ema9Val && ema9Val > ema21Val,
    rsiBuyZone: currentRsi > 35 && currentRsi < 65,
    macdBullish: macdData.histogram > 0 && macdData.histogram > macdData.histogramPrev,
    volumeConfirmation: volumeUp,
    bbLower: last.low <= bb.lower && last.close > bb.lower, // Bounce from lower band
    stochOversold: stochRsi.k < 30,
    bullishMomentum: bullishCandle && strongCandle,
    diPositive: adxData.plusDI > adxData.minusDI
  };

  const buyScore = Object.values(buyConditions).filter(Boolean).length;

  // ===== SELL CONDITIONS (Scalping) =====
  const sellConditions = {
    emaAlignment: last.close < ema9Val && ema9Val < ema21Val,
    rsiSellZone: currentRsi > 35 && currentRsi < 65,
    macdBearish: macdData.histogram < 0 && macdData.histogram < macdData.histogramPrev,
    volumeConfirmation: volumeUp,
    bbUpper: last.high >= bb.upper && last.close < bb.upper, // Rejection from upper band
    stochOverbought: stochRsi.k > 70,
    bearishMomentum: bearishCandle && strongCandle,
    diNegative: adxData.minusDI > adxData.plusDI
  };

  const sellScore = Object.values(sellConditions).filter(Boolean).length;

  // Generate signals with strict risk management
  if (buyScore >= 5 && strongTrend) {
    signal = 'BUY';
    entry = last.close;
    
    // Tight SL for scalping (0.5-1% or 1 ATR, whichever is smaller)
    const percentSL = entry * 0.008; // 0.8% SL
    const atrSL = currentAtr * 1.2;
    const slDistance = Math.min(percentSL, atrSL);
    sl = entry - slDistance;
    
    // TP with minimum 2:1 R:R for low loss ratio
    const tpDistance = slDistance * 2.5; // 2.5:1 R:R
    tp = entry + tpDistance;
    
    riskRewardRatio = tpDistance / slDistance;
    
    // Calculate confidence
    confidence = Math.min(95, 50 + (buyScore * 6));
    if (volumeSpike) confidence += 5;
    if (macdData.histogram > 0 && macdData.macdLine > macdData.signalLine) confidence += 5;
    
    reason = [];
    if (buyConditions.emaAlignment) reason.push('EMA Bullish Alignment');
    if (buyConditions.macdBullish) reason.push('MACD Momentum Bullish');
    if (buyConditions.volumeConfirmation) reason.push('Volume Confirmation');
    if (buyConditions.bbLower) reason.push('Bounce from Bollinger Lower');
    if (buyConditions.stochOversold) reason.push('Stoch RSI Oversold');
    if (buyConditions.diPositive) reason.push('ADX +DI > -DI');
    
  } else if (sellScore >= 5 && strongTrend) {
    signal = 'SELL';
    entry = last.close;
    
    // Tight SL for scalping
    const percentSL = entry * 0.008;
    const atrSL = currentAtr * 1.2;
    const slDistance = Math.min(percentSL, atrSL);
    sl = entry + slDistance;
    
    // TP with 2.5:1 R:R
    const tpDistance = slDistance * 2.5;
    tp = entry - tpDistance;
    
    riskRewardRatio = tpDistance / slDistance;
    
    confidence = Math.min(95, 50 + (sellScore * 6));
    if (volumeSpike) confidence += 5;
    if (macdData.histogram < 0 && macdData.macdLine < macdData.signalLine) confidence += 5;
    
    reason = [];
    if (sellConditions.emaAlignment) reason.push('EMA Bearish Alignment');
    if (sellConditions.macdBearish) reason.push('MACD Momentum Bearish');
    if (sellConditions.volumeConfirmation) reason.push('Volume Confirmation');
    if (sellConditions.bbUpper) reason.push('Rejection from Bollinger Upper');
    if (sellConditions.stochOverbought) reason.push('Stoch RSI Overbought');
    if (sellConditions.diNegative) reason.push('ADX -DI > +DI');
  }

  // Risk assessment - lower confidence if high volatility without clear direction
  if (bb.bandwidth > 5 && !strongTrend) {
    confidence = Math.max(0, confidence - 15);
    reason.push('Volatilitas tinggi, hati-hati');
  }

  return { 
    signal, 
    entry: entry ? parseFloat(entry.toFixed(6)) : null, 
    sl: sl ? parseFloat(sl.toFixed(6)) : null, 
    tp: tp ? parseFloat(tp.toFixed(6)) : null, 
    confidence: Math.round(confidence),
    reason, 
    rsi: parseFloat(currentRsi.toFixed(2)), 
    atr: parseFloat(currentAtr.toFixed(6)),
    riskRewardRatio: parseFloat(riskRewardRatio.toFixed(2)),
    indicators: {
      ema9: parseFloat(ema9Val.toFixed(6)),
      ema21: parseFloat(ema21Val.toFixed(6)),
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
      stochRsi: parseFloat(stochRsi.k.toFixed(2))
    }
  };
}

module.exports = { analyzeScalping };