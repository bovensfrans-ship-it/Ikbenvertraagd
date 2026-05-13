const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const zlib = require('zlib');
const { parse } = require('csv-parse');
const { Readable } = require('stream');

const app = express();
const PORT = process.env.PORT || 3000;
const NS_KEY = process.env.NS_API_KEY || 'JOUW_API_KEY_HIER';

app.use(express.static(path.join(__dirname, 'public')));

// ── Station → aanbieder mapping ───────────────────────────────────────────────
// Bron: NS, Arriva, Connexxion, Keolis, Syntus bedieningsgebieden
const STATION_OPERATOR = {
  // Arriva (Noord, Oost, Limburg)
  LW:'Arriva', SHR:'Arriva', HRL:'Arriva', FRA:'Arriva', SNK:'Arriva', MKZ:'Arriva',
  HDB:'Arriva', BZM:'Arriva', DRON:'Arriva', ASS:'Arriva', WDN:'Arriva', HVSP:'Arriva',
  STD:'Arriva', RON:'Arriva', SIT:'Arriva', VL:'Arriva', BWK:'Arriva', EHV:'Arriva',
  HLT:'Arriva', WTV:'Arriva', KRD:'Arriva', NMD:'Arriva', RMD:'Arriva', WBL:'Arriva',
  BSMZ:'Arriva', EHC:'Arriva', HLM2:'Arriva', TBR:'Arriva', VLDH:'Arriva',
  // Connexxion (Amstelland, Vechtstreek)
  ABK:'Connexxion', BSMR:'Connexxion', BSNK:'Connexxion', KMA:'Connexxion',
  // Keolis (Achterhoek, Rivierenland)
  BRDT:'Keolis', DTC:'Keolis', DOED:'Keolis', DOEL:'Keolis', HLGN:'Keolis',
  LNGE:'Keolis', WDNB:'Keolis', WRC:'Keolis', ZTM:'Keolis',
  // Syntus (Overijssel, Gelderland)
  AKM:'Syntus', ALM:'Syntus', APD:'Syntus', DV:'Syntus', ENS:'Syntus',
  GOOR:'Syntus', HGL:'Syntus', HNK:'Syntus', HRLM:'Syntus', LDN:'Syntus',
  NWLK:'Syntus', OLZ:'Syntus', SGEL:'Syntus', WTBS:'Syntus', WVN:'Syntus',
  ZPH:'Syntus', ZTRP:'Syntus',
};

function getOperator(stationCode) {
  return STATION_OPERATOR[stationCode.toUpperCase()] || 'NS';
}

// ── In-memory stats cache ─────────────────────────────────────────────────────
const statsCache = {};
const cacheBuilding = {};

// ── Live storingen: NS via API, rest via rijdendetreinen.nl scrape ────────────
app.get('/api/disruptions/:station', async (req, res) => {
  const station = req.params.station.toUpperCase();
  const operator = getOperator(station);

  try {
    let disruptions = [];

    if (operator === 'NS') {
      // NS: gebruik officiële API
      const url = `https://gateway.apiportal.ns.nl/disruptions/v3/station/${station}`;
      const r = await fetch(url, { headers: { 'Ocp-Apim-Subscription-Key': NS_KEY } });
      if (r.ok) disruptions = await r.json();
    } else {
      // Arriva/Connexxion/Keolis/Syntus: scrape rijdendetreinen.nl
      disruptions = await scrapeRDTDisruptions(station, operator);
    }

    res.json({ operator, disruptions });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Scrape rijdendetreinen.nl voor niet-NS storingen ─────────────────────────
async function scrapeRDTDisruptions(stationCode, operator) {
  try {
    const url = `https://www.rijdendetreinen.nl/storingen?station=${stationCode}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; treinapp/1.0)' }
    });
    if (!r.ok) return [];
    const html = await r.text();

    // Parse storingen uit HTML
    const disruptions = [];
    const re = /<div[^>]+class="[^"]*disruption[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const block = m[1];
      const titleM = block.match(/<h\d[^>]*>([^<]+)<\/h\d>/);
      const timeM  = block.match(/(\d{2}:\d{2})/);
      if (titleM) {
        disruptions.push({
          title: titleM[1].trim(),
          startTime: timeM ? timeM[1] : '',
          type: operator,
          impact: 0,
          cancelled: block.toLowerCase().includes('opgeheven') || block.toLowerCase().includes('rijdt niet'),
          source: 'rijdendetreinen.nl'
        });
      }
    }
    return disruptions;
  } catch(e) {
    return [];
  }
}

// ── Statistieken endpoint ─────────────────────────────────────────────────────
app.get('/api/stats', async (req, res) => {
  const from = (req.query.from || '').toUpperCase().trim();
  const to   = (req.query.to   || '').toUpperCase().trim();
  if (!from || !to) return res.status(400).json({ error: 'from en to zijn verplicht' });

  const key = `${from}-${to}`;
  if (statsCache[key] && (Date.now() - statsCache[key].updated) < 12 * 3600 * 1000) {
    return res.json(statsCache[key]);
  }
  if (cacheBuilding[key]) {
    return res.json({ building: true });
  }
  cacheBuilding[key] = true;
  try {
    const stats = await buildStats(from, to);
    statsCache[key] = { ...stats, updated: Date.now() };
    delete cacheBuilding[key];
    res.json(statsCache[key]);
  } catch (e) {
    delete cacheBuilding[key];
    res.status(500).json({ error: e.message });
  }
});

// ── Aanbieder detectie endpoint (voor de frontend) ────────────────────────────
app.get('/api/operator/:station', (req, res) => {
  const station = req.params.station.toUpperCase();
  res.json({ station, operator: getOperator(station) });
});

// ── Stats builder (alle aanbieders zitten in dezelfde CSV) ────────────────────
async function buildStats(fromCode, toCode) {
  const months = getRecentMonths(2);
  const byDow  = new Array(7).fill(0).map(() => ({ total:0, delayed:0, cancelled:0 }));
  const byHour = new Array(24).fill(0).map(() => ({ total:0, delayed:0, cancelled:0 }));
  let totalTrips=0, totalDelayed=0, totalCancelled=0, totalDelayMin=0;

  for (const { year, month } of months) {
    try {
      const rows = await fetchAndParseCSV(year, month, fromCode, toCode);
      for (const row of rows) {
        totalTrips++;
        byDow[row.dow].total++;
        byHour[row.hour].total++;
        if (row.cancelled) {
          totalCancelled++;
          byDow[row.dow].cancelled++;
          byHour[row.hour].cancelled++;
        } else if (row.delayed) {
          totalDelayed++;
          totalDelayMin += row.delayMin;
          byDow[row.dow].delayed++;
          byHour[row.hour].delayed++;
        }
      }
    } catch(e) { console.log(`Skip ${year}-${month}: ${e.message}`); }
  }

  if (totalTrips === 0) throw new Error('Geen data gevonden voor dit traject');

  const pctOnTime = Math.round((1-(totalDelayed+totalCancelled)/totalTrips)*100);
  const avgDelay  = totalDelayed > 0 ? Math.round(totalDelayMin/totalDelayed) : 0;
  const worstDow  = byDow.map((d,i)=>({i,r:d.total>0?(d.delayed+d.cancelled)/d.total:0})).sort((a,b)=>b.r-a.r)[0].i;
  const worstHour = byHour.map((h,i)=>({i,r:h.total>0?(h.delayed+h.cancelled)/h.total:0})).filter(h=>byHour[h.i].total>=3).sort((a,b)=>b.r-a.r)[0]?.i??8;
  const todayDow  = new Date().getDay();
  const tod = byDow[todayDow];
  const todayChance = tod.total>0 ? Math.round(((tod.delayed+tod.cancelled)/tod.total)*100) : null;
  const DAYS = ['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'];
  const SH   = ['zo','ma','di','wo','do','vr','za'];

  return {
    from:fromCode, to:toCode,
    operator: getOperator(fromCode),
    totalTrips, totalDelayed, totalCancelled,
    pctOnTime, avgDelay,
    worstDay: DAYS[worstDow], worstHour, todayChance,
    byDow: byDow.map((d,i)=>({ day:DAYS[i], dayShort:SH[i], total:d.total, delayed:d.delayed, cancelled:d.cancelled, pctDelay:d.total>0?Math.round(((d.delayed+d.cancelled)/d.total)*100):0 })),
    byHour: byHour.map((h,i)=>({ hour:i, total:h.total, delayed:h.delayed, cancelled:h.cancelled, pctDelay:h.total>0?Math.round(((h.delayed+h.cancelled)/h.total)*100):0 }))
  };
}

async function fetchAndParseCSV(year, month, fromCode, toCode) {
  const mm = String(month).padStart(2,'0');
  const urls = [
    `https://blobs.duckdb.org/nl-railway/services-${year}-${mm}.csv.gz`,
    `https://static.rijdendetreinen.nl/open-data/treinarchief/services-${year}-${mm}.csv.gz`
  ];
  let buffer = null;
  for (const url of urls) {
    try { const r=await fetch(url,{timeout:30000}); if(r.ok){buffer=await r.buffer();break;} } catch(e){}
  }
  if (!buffer) throw new Error(`CSV niet beschikbaar voor ${year}-${mm}`);

  const csv = await new Promise((res,rej)=>zlib.gunzip(buffer,(e,r)=>e?rej(e):res(r.toString('utf8'))));
  const fromRows=[], toIds=new Set();

  await new Promise((resolve,reject)=>{
    const parser = parse(csv,{columns:true,skip_empty_lines:true,relax_column_count:true});
    parser.on('data',(row)=>{
      const st = (row['Stop:Station:Code']||row['Stop:Station']||'').toUpperCase();
      const id = row['Service:RDT-ID'];
      const cancelled = row['Service:Completely cancelled']==='true'||row['Stop:Cancelled']==='true';
      const dep = parseInt(row['Stop:Departure:Delay']||'0',10)||0;
      const arr = parseInt(row['Stop:Arrival:Delay']||'0',10)||0;
      const delayMin = Math.max(dep,arr);
      const delayed = !cancelled && delayMin>=5;
      const depTime = row['Stop:Departure:Planned']||row['Stop:Arrival:Planned']||'';
      const dt = depTime?new Date(depTime):(row['Service:Date']?new Date(row['Service:Date']):null);
      if(st===fromCode) fromRows.push({svcId:id,cancelled,delayed,delayMin,dow:dt?dt.getDay():0,hour:dt?dt.getHours():0});
      if(st===toCode) toIds.add(id);
    });
    parser.on('end',resolve);
    parser.on('error',reject);
    Readable.from([csv]).pipe(parser);
  });

  return fromRows.filter(r=>toIds.has(r.svcId));
}

function getRecentMonths(n) {
  const result=[], now=new Date();
  for(let i=1;i<=n;i++){
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    result.push({year:d.getFullYear(),month:d.getMonth()+1});
  }
  return result;
}

app.listen(PORT,()=>console.log(`🚆 Treinapp draait op poort ${PORT}`));
