// Where each official speed limit source (js/limitsources.js) is downloaded and how its records are read.
// Used by official.mjs. GIP (Austria) has its own reader in gip.sh and build.mjs.
//
// - get: one download or several, see KINDS in official.mjs.
// - read(properties): { value, dir? } | { fwd, bwd } | null, see toRecords there.
// - unit: 'mph' where signs show miles; step: the steps signs come in (default 10 km/h).
// - min: fewer usable limits than this means the download is broken, and the last good copy is kept.
// - zones: the limits are areas, put on the OpenStreetMap roads of the Geofabrik extract `roads`.
//
// A new source: write its entry here and in js/limitsources.js, look at its fields with
// `official.mjs --source <id> --peek`, and check that they are limits as signed or decreed. Averaged,
// measured, modelled or "recommended routing" speeds do not belong here.

// The newest file of a CKAN dataset whose name or link matches.
const ckan = (site, dataset, match) => async (getJson) => {
  const { result } = await getJson(`${site}/api/3/action/package_show?id=${dataset}`);
  const hits = result.resources.filter((r) => match.test(`${r.name} ${r.format} ${r.url}`))
    .sort((a, b) => String(b.last_modified || b.created).localeCompare(String(a.last_modified || a.created)));
  if (!hits.length) throw new Error(`no matching file in ${dataset}`);
  return hits[0].url;
};

// The newest DD-MM-YYYY.zip in Rijkswaterstaat's folder listing.
const WKD = 'https://downloads.rijkswaterstaatdata.nl/wkd/geogegevens/Geopackage/Maximum%20snelheden/';
const newestWkd = async (_, fetch) => {
  const html = await (await fetch(WKD)).text();
  const day = (d) => d.split('-').reverse().join('');
  const days = [...new Set([...html.matchAll(/(\d\d-\d\d-\d{4})\.zip/g)].map((m) => m[1]))].sort((a, b) => day(b).localeCompare(day(a)));
  if (!days.length) throw new Error('no WKD file listed');
  return `${WKD}${days[0]}.zip`;
};

// Compass direction of travel ("North East") against the way a line is drawn: 1 along it, -1 against it,
// undefined (both) when it says nothing or runs across.
const COMPASS = { north: 0, 'north east': 45, east: 90, 'south east': 135, south: 180, 'south west': 225, west: 270, 'north west': 315 };
export function compassDir(name, geometry) {
  const want = COMPASS[String(name || '').toLowerCase()];
  const pts = geometry?.type === 'MultiLineString' ? geometry.coordinates.flat() : geometry?.coordinates;
  if (want == null || !pts || pts.length < 2) return undefined;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const brg = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
  const off = Math.abs(((brg - want + 540) % 360) - 180);
  return off < 75 ? 1 : off > 105 ? -1 : undefined;
}

const FYLKER = [3, 11, 15, 18, 31, 32, 33, 34, 39, 40, 42, 46, 50, 55, 56]; // Norway's counties

// The survey of 2022 was sent in by each state, and some mixed up trucks, directions or old limits. These (FIPS
// codes) agreed with OpenStreetMap at 75% or more of the spots of two runs of `official.mjs --by-group`.
// Never compared, as the servers were busy: 18 and 47.
const US_STATES = [1, 2, 4, 5, 12, 16, 21, 24, 26, 28, 29, 30, 33, 34, 38, 40, 41, 44, 46, 50, 51].join();

export const DOWNLOADS = {
  no: {
    get: FYLKER.map((fylke) => ({ kind: 'nvdb', url: 'https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4', type: 105, filter: { fylke: String(fylke) } })),
    parallel: 4,
    read: (p) => ({ value: p[2021] }),
    min: 500000,
  },
  fi: {
    get: { kind: 'wfs', url: 'https://avoinapi.vaylapilvi.fi/vaylatiedot/ows', type: 'digiroad:dr_nopeusrajoitus', key: 'id_pk', page: 20000 },
    read: (p) => ({ value: p.arvo, dir: { 2: 1, 3: -1 }[p.vaik_suunt] }), // 1 both, 2 along, 3 against
    min: 100000,
  },
  nl: {
    get: { kind: 'file', url: newestWkd },
    step: 5, // 15 in a woonerf
    // Not on cycleways, footpaths and busways, nor values marked as half certain. KENM_RICHT: H along, T
    // against, B both. Motorways with 100 by day and more by night keep the day's limit.
    read: (p) => (/^(FP|VP|VZ|BUS|TRB|BVP|VD|OVB|CADO)$/.test(p.BST_CODE) || p.BETRWBHEID === '50%' || p.MAXSHD === '5' ? null : { value: p.MAXSHD, dir: { H: 1, T: -1 }[p.KENM_RICHT] }),
    min: 300000,
  },
  hk: {
    get: { kind: 'file', url: 'https://static.data.gov.hk/td/road-network-v2/RdNet_IRNP.gdb.zip', layer: 'SPEED_LIMIT' },
    read: (p) => ({ value: p.SPEED_LIMIT, dir: p.BOUND || undefined }), // the exceptions to the general 50 km/h
    min: 2000,
  },
  jp: {
    // Limits decided by the prefectural police. 112: on a stretch (113 varies, 114 is a zone). Left out: limits
    // for some vehicles or hours only, and those for one side of the road, as the side is only in words.
    get: { kind: 'jartic', base: 'https://www.jartic.or.jp/d/opendata', type: 'typeD' },
    read: (p) => (p['共通規制種別コード'] === '112' && /^(1|10)?$/.test(p['対象車両コード1_A'] || '')
      && ![p['対象車両コード1_B'], p['対象車両コード1_C'], p['対象車両コード1_D']].some((v) => v && v !== '0')
      && /^[0:]*$/.test(p['規制時間1_開始'] || '') && /^(24:?00|2359)?$/.test(p['規制時間1_終了'] || '') && !p['規制曜日コード1']
      && !p['対象車両コード2_A'] && !p['意思決定廃止日'] && p['片側・両側コード'] !== '2' ? { value: p['速度'] } : null),
    min: 50000,
  },
  nz: {
    get: { kind: 'arcgis', url: 'https://services.arcgis.com/CXBb7LAjgIIdcsPt/ArcGIS/rest/services/SpeedLimitZoneFull__View/FeatureServer/0', where: "speedCategoryName='Permanent'", fields: ['speedLimitZoneValue', 'speedCategoryName', 'speedLimitZoneLanePurposeName'], page: 200, offset: 0.00002 },
    zones: true, roads: 'australia-oceania/new-zealand',
    read: (p) => ({ value: p.speedLimitZoneValue }),
    min: 2000,
  },
  'au-vic': {
    get: { kind: 'file', url: ckan('https://opendata.transport.vic.gov.au', 'speed-zones', /geojson/i) },
    // School zones and the like only hold at times, and the value given is the lowest of the day.
    read: (p, g) => ([].concat(p.zone_conditions || 'Normal Operation').join() === 'Normal Operation' ? { value: p.speed_limit, dir: compassDir(p.direction, g) } : null),
    step: 5,
    min: 200000,
  },
  'au-nsw': {
    get: { kind: 'file', url: 'https://opendata.transport.nsw.gov.au/data/dataset/4253a054-b377-4b5b-83d1-71385bb6ff33/resource/bc2da977-65d2-4caa-a73a-48d0c8bf1100/download/speed_zones.geojson' },
    read: (p) => (/^(Default|Ordinary Permanent|High Pedestrian|Shared|Local Traffic)$/.test(p.Type) && p.Status === 'Existing' ? { value: p.Speed } : null),
    step: 5,
    min: 200000,
  },
  us: {
    get: { kind: 'arcgis', url: 'https://geo.dot.gov/server/rest/services/Hosted/FHWA__2022_Speed_Limit_Study_Results__All_States/FeatureServer/0', where: `speed_limit > 0 AND state_code IN (${US_STATES})`, fields: ['speed_limit', 'state_code'], page: 2000 },
    group: (p) => p.state_code,
    unit: 'mph',
    read: (p) => ({ value: p.speed_limit }),
    min: 10000,
  },
  'de-be': { get: { kind: 'wfs', url: 'https://gdi.berlin.de/services/wfs/tempolimits', type: /tempo/i }, read: (p) => (p.zeit_t || p.dann_t ? null : { value: p.wert_ves }), min: 15000 },
  'ch-zh': { get: { kind: 'wfs', url: 'https://maps.zh.ch/wfs/TBAGeschZHWFS', type: /./, format: 'application/json; subtype=geojson' }, read: (p) => ({ value: p.geschw }), min: 1000 },
  'ch-be': { get: { kind: 'arcgis', url: 'https://map.bern.ch/arcgis/rest/services/Geoportal/Signalisierte_Hoechstgeschwindigkeit/MapServer/0' }, read: (p) => ({ value: p.V_sig }), min: 1500 },
  'fr-01': {
    get: { kind: 'arcgis', url: 'https://geodata.ain.fr/server/rest/services/Hosted/externe_BDR_RD_AXE/FeatureServer/15' },
    read: (p) => ({ fwd: p.sens_croissant_pr, bwd: p.sens_decroissant_pr }), // -1: not given
    min: 2000,
  },
  'fr-48': { get: { kind: 'file', url: 'https://www.data.gouv.fr/api/1/datasets/r/7f46806d-aa70-462e-9265-55537538015d' }, read: (p) => (/^du /i.test(p.info || '') ? null : { value: p.vitesse, dir: { Croissant: 1, 'Décroissant': -1 }[p.lateralite] }), min: 1000 },
  'fr-nantes': { get: { kind: 'file', url: 'https://www.data.gouv.fr/api/1/datasets/r/043c0db6-ba9c-4384-a423-a2e2aebd5c1e' }, read: (p) => ({ value: p.vitesse }), min: 15000 },
};
