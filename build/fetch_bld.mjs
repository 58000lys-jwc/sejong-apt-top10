// 국토교통부 건축물대장(표제부) 수집: 상가·오피스텔 거래가 있었던 건물별
// 결과: raw/bld.json  { "나성동|720": [표제부 item, ...], ... }
import fs from 'fs';
const here = p => new URL(p, import.meta.url);
const { serviceKey: K } = JSON.parse(fs.readFileSync(here('./config.json')));
const R = p => JSON.parse(fs.readFileSync(here('./raw/' + p)));
const nrg = R('nrg_trade.json'), offi = R('offi_rent.json'), stores = R('stores.json');
const code = {}; stores.forEach(s => { code[s.ldongNm] = s.ldongCd; });
const keys = new Set();
for (const r of [...nrg, ...offi]) if (r.jibun && !/\*/.test(r.jibun)) keys.add(r.umdNm + '|' + r.jibun);
const outPath = here('./raw/bld.json');
const out = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath)) : {};
let n = 0;
for (const k of keys) {
  if (k in out) continue;
  const [umd, jibun] = k.split('|');
  const c = code[umd]; if (!c) { out[k] = null; continue; } // 읍·면 리 단위는 코드 미확보 → 생략
  const [bun, ji = '0'] = jibun.split('-');
  const u = `https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?serviceKey=${K}&sigunguCd=${c.slice(0, 5)}&bjdongCd=${c.slice(5)}&bun=${bun.padStart(4, '0')}&ji=${ji.padStart(4, '0')}&numOfRows=50&pageNo=1&_type=json`;
  try {
    const j = await (await fetch(u)).json();
    const it = j?.response?.body?.items?.item; out[k] = it ? [].concat(it) : [];
  } catch (e) { console.log('err', k, e.message); }
  if (++n % 25 === 0) { console.log(n, '/', keys.size); fs.writeFileSync(outPath, JSON.stringify(out)); }
}
fs.writeFileSync(outPath, JSON.stringify(out));
console.log('건축물대장', Object.values(out).filter(v => v && v.length).length, '/', keys.size);
