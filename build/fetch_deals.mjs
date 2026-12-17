// 국토교통부 아파트 매매/전월세 실거래가 수집 (세종시, 최근 N개월)
import fs from 'fs';
const cfg = JSON.parse(fs.readFileSync(new URL('./config.json', import.meta.url)));
const K = cfg.serviceKey, L = cfg.lawdCd;
const now = new Date();
const months = [];
for (let i = cfg.months - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`); }
const parse = xml => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => Object.fromEntries([...m[1].matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(x => [x[1], x[2].trim()])));
async function get(url) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url); const s = await r.text(); if (s.includes('<resultCode>000</resultCode>')) return s; console.log('bad', s.slice(0, 200)); } catch (e) { console.log('err', e.message); } await new Promise(r => setTimeout(r, 1500)); } return ''; }
async function collect(svc, op) {
  const out = [];
  for (const ym of months) {
    for (let p = 1; p < 20; p++) {
      const xml = await get(`https://apis.data.go.kr/1613000/${svc}/${op}?serviceKey=${K}&LAWD_CD=${L}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=${p}`);
      const items = parse(xml); out.push(...items);
      const total = +(xml.match(/<totalCount>(\d+)/)?.[1] || 0);
      if (p * 1000 >= total) break;
    }
    console.log(svc, ym, out.length);
  }
  return out;
}
const trade = await collect('RTMSDataSvcAptTrade', 'getRTMSDataSvcAptTrade');
const rent = await collect('RTMSDataSvcAptRent', 'getRTMSDataSvcAptRent');
fs.writeFileSync(new URL('./raw/trade.json', import.meta.url), JSON.stringify(trade));
fs.writeFileSync(new URL('./raw/rent.json', import.meta.url), JSON.stringify(rent));
console.log('done', trade.length, rent.length);
