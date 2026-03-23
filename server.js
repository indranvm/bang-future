const express = require('express');
const cors = require('cors');
const path = require('path');
const binanceService = require('./services/binanceService');
const { analyzeScalping } = require('./strategies/scalping');
const { analyzeSwing } = require('./strategies/swing');

const app = express();
const PORT = process.env.PORT || 3000;

function basicAuth(req, res, next) {
    const authHeader = req.headers['authorization'];

    if (!authHeader) {
        res.setHeader('WWW-Authenticate', 'Basic');
        return res.status(401).send('Authentication required.');
    }

    // ambil base64
    const base64 = authHeader.split(' ')[1];
    const decoded = Buffer.from(base64, 'base64').toString();
    const [username, password] = decoded.split(':');

    // validasi (hardcoded dulu)
    if (username === '123' && password === '45') {
        return next();
    }

    res.setHeader('WWW-Authenticate', 'Basic');
    return res.status(401).send('Invalid credentials.');
}

app.use(cors());
app.use(express.json());
app.use(basicAuth);
app.use(express.static(path.join(__dirname, 'public')));



// Endpoint: Get all available trading pairs
app.get('/api/symbols', async (req, res) => {
  try {
    const symbols = await binanceService.getExchangeInfo();
    res.json(symbols);
  } catch (err) {
    console.error('Gagal mengambil symbols:', err.message);
    res.status(500).json({ error: 'Gagal mengambil daftar trading pairs' });
  }
});

// Endpoint: Get ticker data for all pairs
app.get('/api/tickers', async (req, res) => {
  try {
    const tickers = await binanceService.getTicker24h();
    res.json(tickers);
  } catch (err) {
    console.error('Gagal mengambil tickers:', err.message);
    res.status(500).json({ error: 'Gagal mengambil data ticker' });
  }
});

// Endpoint: Get top liquid pairs with ticker data
app.get('/api/top-pairs', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const pairs = await binanceService.getTopLiquidPairs(limit);
    res.json(pairs);
  } catch (err) {
    console.error('Gagal mengambil top pairs:', err.message);
    res.status(500).json({ error: 'Gagal mengambil top trading pairs' });
  }
});

// Endpoint: Analyze specific pair
app.get('/api/analyze/:symbol/:interval', async (req, res) => {
  const { symbol, interval } = req.params;
  try {
    const klines = await binanceService.getKlines(symbol.toUpperCase(), interval, 200);
    if (!klines || klines.length < 50) {
      return res.status(400).json({ error: 'Data tidak cukup untuk analisis' });
    }

    const ticker = await binanceService.getTicker24h(symbol.toUpperCase());
    const scalping = analyzeScalping(klines);
    const swing = analyzeSwing(klines);

    // Calculate win probability based on multiple factors
    const bestAnalysis = scalping.confidence > swing.confidence ? scalping : swing;
    const strategyType = scalping.confidence > swing.confidence ? 'scalping' : 'swing';
    
    // Calculate potential profit/loss percentages
    let profitPercent = 0;
    let lossPercent = 0;
    
    if (bestAnalysis.entry && bestAnalysis.tp && bestAnalysis.sl) {
      if (bestAnalysis.signal === 'BUY') {
        profitPercent = ((bestAnalysis.tp - bestAnalysis.entry) / bestAnalysis.entry) * 100;
        lossPercent = ((bestAnalysis.entry - bestAnalysis.sl) / bestAnalysis.entry) * 100;
      } else if (bestAnalysis.signal === 'SELL') {
        profitPercent = ((bestAnalysis.entry - bestAnalysis.tp) / bestAnalysis.entry) * 100;
        lossPercent = ((bestAnalysis.sl - bestAnalysis.entry) / bestAnalysis.entry) * 100;
      }
    }

    res.json({
      symbol,
      interval,
      ticker,
      currentPrice: klines[klines.length - 1].close,
      data: klines.slice(-10),
      scalping,
      swing,
      recommendation: {
        strategy: strategyType,
        signal: bestAnalysis.signal,
        confidence: bestAnalysis.confidence,
        entry: bestAnalysis.entry,
        sl: bestAnalysis.sl,
        tp: bestAnalysis.tp,
        riskRewardRatio: bestAnalysis.riskRewardRatio,
        profitPercent: parseFloat(profitPercent.toFixed(2)),
        lossPercent: parseFloat(lossPercent.toFixed(2)),
        reason: bestAnalysis.reason
      }
    });
  } catch (err) {
    console.error(`Error analyzing ${symbol}:`, err.message);
    res.status(500).json({ error: 'Gagal menganalisis pair' });
  }
});

// Endpoint: Scan for best entry opportunities
app.get('/api/scan', async (req, res) => {
  try {
    // Get top liquid pairs
    const topPairs = await binanceService.getTopLiquidPairs(30);
    const results = [];
    const intervals = { 
      scalping: '15m', 
      swing: '1h' 
    };

    for (const pair of topPairs) {
      try {
        // Get klines for both strategies
        const [scalpingKlines, swingKlines] = await Promise.all([
          binanceService.getKlines(pair.symbol, intervals.scalping, 200),
          binanceService.getKlines(pair.symbol, intervals.swing, 200)
        ]);

        if (scalpingKlines.length < 50) continue;

        const scalpingAnalysis = analyzeScalping(scalpingKlines);
        const swingAnalysis = analyzeSwing(swingKlines);

        // Only include signals with high confidence and good R:R
        const minConfidence = 65;
        const minRR = 2;

        let bestAnalysis = null;
        let strategyType = '';

        if (scalpingAnalysis.confidence >= minConfidence && 
            scalpingAnalysis.riskRewardRatio >= minRR &&
            scalpingAnalysis.signal !== 'NEUTRAL') {
          bestAnalysis = scalpingAnalysis;
          strategyType = 'scalping';
        }

        if (swingAnalysis.confidence >= minConfidence && 
            swingAnalysis.riskRewardRatio >= minRR &&
            swingAnalysis.signal !== 'NEUTRAL') {
          if (!bestAnalysis || swingAnalysis.confidence > bestAnalysis.confidence) {
            bestAnalysis = swingAnalysis;
            strategyType = 'swing';
          }
        }

        if (bestAnalysis) {
          // Calculate profit/loss percentages
          let profitPercent = 0;
          let lossPercent = 0;
          
          if (bestAnalysis.entry && bestAnalysis.tp && bestAnalysis.sl) {
            if (bestAnalysis.signal === 'BUY') {
              profitPercent = ((bestAnalysis.tp - bestAnalysis.entry) / bestAnalysis.entry) * 100;
              lossPercent = ((bestAnalysis.entry - bestAnalysis.sl) / bestAnalysis.entry) * 100;
            } else {
              profitPercent = ((bestAnalysis.entry - bestAnalysis.tp) / bestAnalysis.entry) * 100;
              lossPercent = ((bestAnalysis.sl - bestAnalysis.entry) / bestAnalysis.entry) * 100;
            }
          }

          results.push({
            symbol: pair.symbol,
            priceChange24h: pair.priceChangePercent,
            currentPrice: pair.lastPrice,
            volume24h: pair.quoteVolume,
            strategy: strategyType,
            signal: bestAnalysis.signal,
            confidence: bestAnalysis.confidence,
            entry: bestAnalysis.entry,
            sl: bestAnalysis.sl,
            tp: bestAnalysis.tp,
            riskRewardRatio: bestAnalysis.riskRewardRatio,
            profitPercent: parseFloat(profitPercent.toFixed(2)),
            lossPercent: parseFloat(lossPercent.toFixed(2)),
            reason: bestAnalysis.reason,
            indicators: bestAnalysis.indicators
          });
        }

        // Add small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (e) {
        console.warn(`Failed to analyze ${pair.symbol}:`, e.message);
      }
    }

    // Sort by confidence * riskRewardRatio (best opportunities first)
    results.sort((a, b) => {
      const scoreA = a.confidence * a.riskRewardRatio;
      const scoreB = b.confidence * b.riskRewardRatio;
      return scoreB - scoreA;
    });

    res.json({
      timestamp: new Date().toISOString(),
      totalScanned: topPairs.length,
      signalsFound: results.length,
      signals: results.slice(0, 15) // Top 15 opportunities
    });
  } catch (err) {
    console.error('Scan error:', err.message);
    res.status(500).json({ error: 'Gagal melakukan scanning' });
  }
});

// Endpoint: Chat-style recommendation
app.post('/api/chat', async (req, res) => {
  const { message, symbol } = req.body;
  
  try {
    let response = {
      type: 'text',
      content: ''
    };

    const lowerMessage = message.toLowerCase();

    if (lowerMessage.includes('saran') || lowerMessage.includes('recommend') || 
        lowerMessage.includes('entry') || lowerMessage.includes('terbaik')) {
      // Get best recommendations
      const scanRes = await fetch(`http://localhost:${PORT}/api/scan`);
      const scanData = await scanRes.json();
      
      if (scanData.signals && scanData.signals.length > 0) {
        const top3 = scanData.signals.slice(0, 3);
        response.type = 'recommendations';
        response.content = {
          message: '🎯 Berikut adalah 3 token terbaik untuk entry saat ini:',
          recommendations: top3
        };
      } else {
        response.content = '⏳ Tidak ada sinyal kuat saat ini. Pasar mungkin sedang sideways. Tunggu momentum yang lebih baik.';
      }
    } else if (lowerMessage.includes('analisis') || lowerMessage.includes('analyze')) {
      if (symbol) {
        response.type = 'analysis';
        response.content = {
          message: `📊 Menganalisis ${symbol.toUpperCase()}...`,
          redirect: `/analyze/${symbol.toUpperCase()}`
        };
      } else {
        response.content = '🔍 Silakan pilih token terlebih dahulu untuk dianalisis.';
      }
    } else if (lowerMessage.includes('risk') || lowerMessage.includes('risiko')) {
      response.content = `📉 **Manajemen Risiko**\n\n` +
        `• Selalu gunakan Stop Loss\n` +
        `• Maksimal 1-2% risiko per trade\n` +
        `• Minimum Risk:Reward ratio 1:2.5 (scalping) atau 1:3 (swing)\n` +
        `• Jangan overtrade - maksimal 3 posisi terbuka\n` +
        `• Selalu konfirmasi dengan volume`;
    } else if (lowerMessage.includes('strategi') || lowerMessage.includes('strategy')) {
      response.content = `📈 **Strategi Trading**\n\n` +
        `**Scalping (15m)**:\n` +
        `• Entry cepat, target 1-2%\n` +
        `• SL ketat 0.5-1%\n` +
        `• Butuh: EMA, MACD, Bollinger, Volume\n\n` +
        `**Swing (1H-4H)**:\n` +
        `• Hold beberapa jam/hari\n` +
        `• Target 3-5%\n` +
        `• SL lebih lebar 1-2%\n` +
        `• Butuh: Trend kuat, Support/Resistance`;
    } else {
      response.content = `👋 Halo! Saya asisten trading Anda.\n\n` +
        `Perintah yang tersedia:\n` +
        `• "saran" - Dapatkan rekomendasi token terbaik\n` +
        `• "analisis" - Analisis token yang dipilih\n` +
        `• "risiko" - Tips manajemen risiko\n` +
        `• "strategi" - Penjelasan strategi trading`;
    }

    res.json(response);
  } catch (err) {
    console.error('Chat error:', err.message);
    res.status(500).json({ 
      type: 'error', 
      content: 'Maaf, terjadi kesalahan. Silakan coba lagi.' 
    });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`\n🚀 Futur-Bang Trading Assistant`);
  console.log(`✅ Server running at http://localhost:${PORT}`);
  console.log(`📊 API Endpoints:`);
  console.log(`   GET  /api/symbols     - Daftar trading pairs`);
  console.log(`   GET  /api/tickers     - Data harga 24h`);
  console.log(`   GET  /api/top-pairs   - Top liquid pairs`);
  console.log(`   GET  /api/analyze/:symbol/:interval - Analisis pair`);
  console.log(`   GET  /api/scan        - Scan sinyal terbaik`);
  console.log(`   POST /api/chat        - Chat assistant\n`);
});