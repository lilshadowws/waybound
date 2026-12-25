// The official speed limit sources in the static speed index: one entry per authority whose open data
// is used. Shared by the app (labels, credits, saving an area) and the builder (tools/speed-index),
// where sources.mjs says how each one is downloaded and read.
//
// - cc: country (or country-subdivision) it covers; label: the short text on the limit meter.
// - credit: the attribution its licence asks for. Only sources whose terms allow reuse belong here.

export const SOURCES = {
  gip: { cc: 'AT', label: 'GIP', name: 'Austria', by: 'GIP.at', url: 'https://www.gip.gv.at/', licence: 'CC BY 4.0', credit: 'Datenquelle: gip.gv.at' },
  no: { cc: 'NO', label: 'NVDB', name: 'Norway', by: 'Statens vegvesen, NVDB', url: 'https://nvdb.atlas.vegvesen.no/', licence: 'NLOD', credit: 'Contains data under the Norwegian licence for Open Government data (NLOD) distributed by Statens vegvesen' },
  fi: { cc: 'FI', label: 'Digiroad', name: 'Finland', by: 'Finnish Transport Infrastructure Agency, Digiroad', url: 'https://vayla.fi/en/transport-network/data/digiroad', licence: 'CC BY 4.0', credit: 'Finnish Transport Infrastructure Agency / Digiroad' },
  nl: { cc: 'NL', label: 'WKD', name: 'Netherlands', by: 'Rijkswaterstaat, Wegkenmerkendatabase', url: 'https://downloads.rijkswaterstaatdata.nl/wkd/', licence: 'Public domain', credit: 'Rijkswaterstaat, WKD' },
  hk: { cc: 'HK', label: 'TD', name: 'Hong Kong', by: 'Transport Department', url: 'https://data.gov.hk/en-data/dataset/hk-td-tis_15-road-network-v2', licence: 'DATA.GOV.HK terms', credit: 'Transport Department, Government of the Hong Kong SAR, via DATA.GOV.HK' },
  nz: { cc: 'NZ', label: 'NSLR', name: 'New Zealand', by: 'NZ Transport Agency Waka Kotahi, National Speed Limit Register', url: 'https://nzta.govt.nz/safety/partners/speed-and-infrastructure/speed-limits/national-speed-limit-register', licence: 'CC BY 4.0', credit: 'NZ Transport Agency Waka Kotahi, National Speed Limit Register' },
  'au-vic': { cc: 'AU', label: 'VIC', name: 'Victoria', by: 'Department of Transport and Planning, Victoria', url: 'https://opendata.transport.vic.gov.au/dataset/speed-zones', licence: 'CC BY 4.0', credit: 'State of Victoria, Department of Transport and Planning' },
  'au-nsw': { cc: 'AU', label: 'NSW', name: 'New South Wales', by: 'Transport for NSW', url: 'https://opendata.transport.nsw.gov.au/data/dataset/speed-zones', licence: 'CC BY', credit: 'Transport for NSW' },
  us: { cc: 'US', label: 'FHWA', name: 'United States', by: 'Federal Highway Administration', url: 'https://geo.dot.gov/server/rest/services/Hosted/FHWA__2022_Speed_Limit_Study_Results__All_States/FeatureServer', licence: 'US government work', credit: 'US DOT, Federal Highway Administration' },
  'be-bru': { cc: 'BE', label: 'BM', name: 'Brussels', by: 'Brussels Mobility', url: 'https://data.mobility.brussels/', licence: 'CC0', credit: 'Brussels Mobility' },
  'de-be': { cc: 'DE', label: 'Berlin', name: 'Berlin', by: 'Land Berlin', url: 'https://gdi.berlin.de/', licence: 'dl-de/zero-2-0', credit: 'Geoportal Berlin / Tempolimits' },
  'de-hh': { cc: 'DE', label: 'Hamburg', name: 'Hamburg', by: 'Freie und Hansestadt Hamburg', url: 'https://api.hamburg.de/datasets/v1/zulaessige_hoechstgeschwindigkeiten', licence: 'dl-de/by-2-0', credit: 'Freie und Hansestadt Hamburg' },
  jp: { cc: 'JP', label: 'JARTIC', name: 'Japan', by: 'Japan Road Traffic Information Center', url: 'https://www.jartic.or.jp/service/opendata/', licence: 'JARTIC open data terms', credit: '日本道路交通情報センター (JARTIC)' },
  'ch-zh': { cc: 'CH', label: 'Kt. ZH', name: 'Zürich', by: 'Kanton Zürich, Tiefbauamt', url: 'https://ckan.opendata.swiss/dataset/wfs-signalisierte-geschwindigkeit-kantonsstrassen', licence: 'opendata.swiss BY', credit: 'Tiefbauamt Kanton Zürich' },
  'ch-be': { cc: 'CH', label: 'Bern', name: 'Bern', by: 'Tiefbauamt der Stadt Bern', url: 'https://ckan.opendata.swiss/en/dataset/signalisierte-hochstgeschwindigkeit', licence: 'opendata.swiss BY', credit: 'Tiefbauamt der Stadt Bern' },
  'fr-01': { cc: 'FR', label: 'Dép. 01', name: 'Ain', by: "Département de l'Ain", url: 'https://www.data.gouv.fr/datasets/rd-limitation-vitesse', licence: 'Licence Ouverte 2.0', credit: "Département de l'Ain" },
  'fr-06': { cc: 'FR', label: 'Dép. 06', name: 'Alpes-Maritimes', by: 'Département des Alpes-Maritimes', url: 'https://www.data.gouv.fr/datasets/limitations-vitesse-hors-agglomeration-les-alpes-maritimes', licence: 'Licence Ouverte 2.0', credit: 'Département des Alpes-Maritimes' },
  'fr-48': { cc: 'FR', label: 'Dép. 48', name: 'Lozère', by: 'Département de la Lozère', url: 'https://www.data.gouv.fr/datasets/limitations-de-vitesse', licence: 'Licence Ouverte 2.0', credit: 'Département de la Lozère' },
  'fr-nantes': { cc: 'FR', label: 'Nantes', name: 'Nantes', by: 'Nantes Métropole', url: 'https://www.data.gouv.fr/datasets/limitations-de-vitesse-a-nantes-metropole', licence: 'Licence Ouverte 2.0', credit: 'Nantes Métropole' },
};

export const officialLabel = (id) => SOURCES[id]?.label || '';
