const axios = require('axios');

const instance = axios.create({
  baseURL: 'https://fapi.binance.com',
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; TradingAnalyzer/2.0)'
  },
  timeout: 15000
});

// Cache for exchange info
let exchangeInfoCache = null;
let exchangeInfoTimestamp = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

async function getExchangeInfo() {
  const now = Date.now();
  if (exchangeInfoCache && (now - exchangeInfoTimestamp) < CACHE_DURATION) {
    return exchangeInfoCache;
  }

  try {
    const res = await instance.get('/fapi/v1/exchangeInfo');
    const symbols = res.data.symbols
      .filter(s => s.status === 'TRADING' && s.quoteAsset === 'USDT')
      .map(s => ({
        symbol: s.symbol,
        baseAsset: s.baseAsset,
        quoteAsset: s.quoteAsset,
        pricePrecision: s.pricePrecision,
        quantityPrecision: s.quantityPrecision
      }));
    
    exchangeInfoCache = symbols;
    exchangeInfoTimestamp = now;
    return symbols;
  } catch (error) {
    console.error('Failed to get exchange info:', error.message);
    throw error;
  }
}

async function getKlines(symbol, interval, limit = 200) {
  const res = await instance.get('/fapi/v1/klines', {
    params: { symbol, interval, limit }
  });
  return res.data.map(candle => ({
    time: candle[0],
    open: parseFloat(candle[1]),
    high: parseFloat(candle[2]),
    low: parseFloat(candle[3]),
    close: parseFloat(candle[4]),
    volume: parseFloat(candle[5]),
    closeTime: candle[6],
    quoteVolume: parseFloat(candle[7]),
    trades: candle[8]
  }));
}

async function getTicker24h(symbol = null) {
  const params = symbol ? { symbol } : {};
  const res = await instance.get('/fapi/v1/ticker/24hr', { params });
  
  if (Array.isArray(res.data)) {
    return res.data
      .filter(t => t.symbol.endsWith('USDT'))
      .map(t => ({
        symbol: t.symbol,
        priceChange: parseFloat(t.priceChange),
        priceChangePercent: parseFloat(t.priceChangePercent),
        lastPrice: parseFloat(t.lastPrice),
        volume: parseFloat(t.volume),
        quoteVolume: parseFloat(t.quoteVolume),
        highPrice: parseFloat(t.highPrice),
        lowPrice: parseFloat(t.lowPrice)
      }))
      .sort((a, b) => b.quoteVolume - a.quoteVolume);
  }
  
  return {
    symbol: res.data.symbol,
    priceChange: parseFloat(res.data.priceChange),
    priceChangePercent: parseFloat(res.data.priceChangePercent),
    lastPrice: parseFloat(res.data.lastPrice),
    volume: parseFloat(res.data.volume),
    quoteVolume: parseFloat(res.data.quoteVolume),
    highPrice: parseFloat(res.data.highPrice),
    lowPrice: parseFloat(res.data.lowPrice)
  };
}

async function getTopLiquidPairs(limit = 50) {
  const tickers = await getTicker24h();
  return tickers.slice(0, limit);
}

module.exports = { 
  getKlines, 
  getExchangeInfo, 
  getTicker24h, 
  getTopLiquidPairs 
};