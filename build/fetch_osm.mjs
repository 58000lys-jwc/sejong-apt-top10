// OpenStreetMap(Overpass) - 세종시 생활인프라(정류장·BRT·학교·마트·공원 등) 및 아파트 단지 위치 수집
import fs from 'fs';
const BBOX = '36.40,127.13,36.74,127.42';
const Q = `[out:json][timeout:180][bbox:${BBOX}];
(
 node[highway=bus_stop]; node[public_transport=platform][bus=yes];
 nwr[amenity~"^(school|kindergarten|university|college|library|hospital|clinic|pharmacy|police|fire_station|post_office|townhall|community_centre|bank|marketplace|cinema|childcare)$"];
 nwr[shop~"^(supermarket|department_store|mall|convenience)$"];
 nwr[leisure~"^(park|sports_centre|swimming_pool|stadium|playground)$"][name];
 nwr[landuse=residential][name]; nwr[building=apartments][name]; nwr[place=neighbourhood][name];
 nwr[railway=station];
);
out center tags;
rel[route=bus];
out tags;
rel[route=bus][ref~"^(B|BRT)"];
node(r);
out tags center;`;
const mirrors = ['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
for (let round = 0; round < 8; round++) {
  for (const m of mirrors) {
    try {
      const r = await fetch(m, { method: 'POST', headers: { 'User-Agent': 'sejong-apt-dashboard-build/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(Q), signal: AbortSignal.timeout(200000) });
      const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); if (j.elements?.length) { fs.writeFileSync(new URL('./raw/osm.json', import.meta.url), t); console.log('OK', m, j.elements.length); process.exit(0); } }
      console.log('fail', m, r.status, t.slice(0, 120).replace(/\s+/g, ' '));
    } catch (e) { console.log('err', m, e.message); }
  }
  await new Promise(r => setTimeout(r, 20000 * (round + 1)));
}
console.log('GAVE UP'); process.exit(1);
