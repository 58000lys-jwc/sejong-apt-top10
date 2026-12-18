// 국토교통부 상업업무용 부동산 매매 + 오피스텔 전월세 실거래 수집 (세종시, 최근 N개월)
// 결과: raw/nrg_trade.json, raw/offi_rent.json
import fs from 'fs';
const cfg = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url)));
const K = cfg.serviceKey, L = cfg.lawdCd;
const now = new Date();
const months = [];
const N = +(process.argv[2] || cfg.months);
for (let i = N - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`); }
const parse = xml => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => Object.fromEntries([...m[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(x => [x[1], x[2].trim()])));
async function get(url) { for (let t = 0; t < 4; t++) { try { const s = await (await fetch(url)).text(); if (s.includes('<resultCode>000</resultCode>')) return s; console.log('bad', s.slice(0, 200)); } catch (e) { console.log('err', e.message); } await new Promise(r => setTimeout(r, 1500)); } return ''; }
async function collect(svc, op) {
  const out = [];
  for (const ym of months) {
    for (let p = 1; p < 20; p++) {
      const xml = await get(`https://apis.data.go.kr/1613000/${svc}/${op}?serviceKey=${K}&LAWD_CD=${L}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=${p}`);
      out.push(...parse(xml));
      if (p * 1000 >= +(xml.match(/<totalCount>(\d+)/)?.[1] || 0)) break;
    }
    console.log(svc, ym, out.length);
  }
  return out;
}
const nrg = await collect('RTMSDataSvcNrgTrade', 'getRTMSDataSvcNrgTrade');
const offi = await collect('RTMSDataSvcOffiRent', 'getRTMSDataSvcOffiRent');
fs.writeFileSync(new URL('./raw/nrg_trade.json', import.meta.url), JSON.stringify(nrg));
fs.writeFileSync(new URL('./raw/offi_rent.json', import.meta.url), JSON.stringify(offi));
console.log('done', nrg.length, offi.length);
