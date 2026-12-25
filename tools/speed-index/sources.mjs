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

export const DOWNLOADS = {
  no: {
    get: { kind: 'nvdb', url: 'https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4', type: 105 },
    read: (p) => ({ value: p[2021] }),
    min: 50000,
  },
  fi: {
    get: { kind: 'wfs', url: 'https://avoinapi.vaylapilvi.fi/vaylatiedot/ows', type: 'digiroad:dr_nopeusrajoitus', sort: 'id' },
    read: (p) => ({ value: p.arvo, dir: { 2: 1, 3: -1 }[p.vaik_suunt] }), // 1 both, 2 along, 3 against
    min: 100000,
  },
  nl: { get: { kind: 'file', url: newestWkd }, read: (p) => ({ value: p.maxshd ?? p.MAXSHD }), min: 100000 },
  hk: {
    get: { kind: 'file', url: 'https://static.data.gov.hk/td/road-network-v2/SPEED_LIMIT.gml', srs: 'EPSG:2326' },
    read: (p) => ({ value: p.SPEED_LIMIT }), // the exceptions to the general 50 km/h
    min: 300,
  },
  nz: {
    get: { kind: 'arcgis', url: 'https://services.arcgis.com/CXBb7LAjgIIdcsPt/ArcGIS/rest/services/SpeedLimitZoneFull__View/FeatureServer/0', where: "speedCategoryName='Permanent'", fields: ['speedLimitZoneValue', 'speedCategoryName', 'speedLimitZoneLanePurposeName'], page: 200 },
    zones: true, roads: 'australia-oceania/new-zealand',
    read: (p) => ({ value: p.speedLimitZoneValue }),
    min: 2000,
  },
  'au-vic': {
    get: { kind: 'file', url: ckan('https://opendata.transport.vic.gov.au', 'speed-zones', /geojson/i) },
    read: (p) => ({ value: p.speed_limit }),
    min: 50000,
  },
  'au-nsw': {
    get: { kind: 'file', url: 'https://opendata.transport.nsw.gov.au/data/dataset/4253a054-b377-4b5b-83d1-71385bb6ff33/resource/bc2da977-65d2-4caa-a73a-48d0c8bf1100/download/speed_zones.geojson' },
    read: (p) => ({ value: p.speed_limit }),
    min: 20000,
  },
  us: {
    get: { kind: 'arcgis', url: 'https://geo.dot.gov/server/rest/services/Hosted/FHWA__2022_Speed_Limit_Study_Results__All_States/FeatureServer/0', where: 'speed_limit > 0', fields: ['speed_limit'], page: 2000 },
    unit: 'mph',
    read: (p) => ({ value: p.speed_limit }),
    min: 50000,
  },
  'be-bru': {
    get: { kind: 'file', url: 'https://data.mobility.brussels/geoserver/bm_network/wfs?service=wfs&version=1.1.0&request=GetFeature&typeName=bm_network:ville30&outputFormat=json&srsName=EPSG:4326' },
    read: (p) => ({ value: p.speed }),
    min: 1000,
  },
  'de-be': { get: { kind: 'wfs', url: 'https://gdi.berlin.de/services/wfs/tempolimits', type: 'tempolimits:tempolimits' }, read: (p) => (p.zeit_t ? null : { value: p.wert_ves }), min: 5000 },
  'de-hh': {
    get: { kind: 'ogcapi', url: 'https://api.hamburg.de/datasets/v1/zulaessige_hoechstgeschwindigkeiten/collections/zulaessige_hoechstgeschwindigkeiten' },
    read: (p) => ({ fwd: p.geschwindigkeit_in, bwd: p.geschwindigkeit_gegen }),
    min: 5000,
  },
};
