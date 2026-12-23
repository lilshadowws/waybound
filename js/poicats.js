// Kinds of places (points of interest) that can be searched by what they are rather than by name:
// "fuel", "Tankstelle", "pharmacie", "supermercado", "pizza near me". Each kind maps to
// OpenStreetMap tags, which are the same in every country, so the same catalogue finds a petrol
// station in Graz, Nairobi or a small village in Chile (js/poi.js asks Overpass for them).
//
// `q` lists alternatives; each alternative is a list of [key, values] conditions that must all hold.
// values is a '|'-separated list of exact values, '*' for "any value". The same description is used
// to build the Overpass query and to sort cached places into kinds on the phone (classify()).
//
// `t` holds the search words per language (en, de, fr, es, it, nl, pl, cs, pt: the languages of
// the spoken directions), plus a few common ones. Words are matched without accents and case.

import { tr } from './i18n.js';

export const CATEGORIES = [
  // Driving
  { id: 'fuel', label: 'Fuel', icon: '⛽', q: [[['amenity', 'fuel']]], t: 'fuel petrol gas station gas petrol station filling station tankstelle tanke station essence station-service carburant gasolinera gasolina estacion de servicio distributore benzinaio benzina tankstation stacja paliw stacja benzynowa cerpaci stanice benzinka posto de combustivel bomba de gasolina combustivel' },
  { id: 'charging', label: 'EV charging', icon: '⚡', q: [[['amenity', 'charging_station']]], t: 'ev charging charging station charger charge point supercharger ladestation ladesaule e-tankstelle borne de recharge recharge electrique punto de recarga electrolinera colonnina ricarica stazione di ricarica laadpaal laadstation ladowarka stacja ladowania nabijeci stanice nabijecka posto de carregamento carregador' },
  { id: 'parking', label: 'Parking', icon: '🅿', q: [[['amenity', 'parking']]], t: 'parking car park parking lot parking garage parkplatz parkhaus tiefgarage parken stationnement aparcamiento estacionamiento parcheggio parkeerplaats parkeergarage parking parkoviste parque de estacionamento' },
  { id: 'car_repair', label: 'Car repair', icon: '🔧', q: [[['shop', 'car_repair|tyres']]], t: 'car repair garage mechanic tyres tires werkstatt autowerkstatt reifen garage auto mecanicien taller mecanico officina meccanico gommista autogarage warsztat samochodowy wulkanizacja autoservis pneuservis oficina mecanica' },
  { id: 'car_wash', label: 'Car wash', icon: '🧽', q: [[['amenity', 'car_wash']]], t: 'car wash waschanlage autowaschanlage lavage auto station de lavage lavadero autolavado autolavaggio wasstraat myjnia myci linka lavagem auto' },
  { id: 'car_rental', label: 'Car rental', icon: '🚗', q: [[['amenity', 'car_rental']]], t: 'car rental rent a car car hire autovermietung mietwagen location de voiture alquiler de coches noleggio auto autoverhuur wypozyczalnia samochodow autopujcovna aluguer de carros aluguel de carros' },
  { id: 'rest_area', label: 'Rest area', icon: '🛑', q: [[['highway', 'rest_area|services']]], t: 'rest area rest stop services service area raststatte rastplatz autohof aire de repos aire de service area de descanso area di servizio autogrill verzorgingsplaats parkeerplaats snelweg miejsce obslugi podroznych mop odpocivadlo area de servico' },
  // Food and shopping
  { id: 'supermarket', label: 'Supermarket', icon: '🛒', q: [[['shop', 'supermarket']]], t: 'supermarket grocery groceries grocery store supermarkt lebensmittel einkaufen supermarche epicerie supermercado alimentacion supermercato alimentari supermarkt boodschappen supermarket sklep spozywczy supermarket potraviny mercearia hipermercado' },
  { id: 'convenience', label: 'Convenience store', icon: '🏪', q: [[['shop', 'convenience']]], t: 'convenience store corner shop minimarket spati spatkauf nahversorger greissler superette tienda de conveniencia minimarket alimentari avondwinkel sklep osiedlowy vecerka loja de conveniencia' },
  { id: 'bakery', label: 'Bakery', icon: '🥖', q: [[['shop', 'bakery|pastry']]], t: 'bakery baker bread backerei backer konditorei boulangerie patisserie panaderia pasteleria panetteria forno pasticceria bakkerij bakker piekarnia cukiernia pekarna cukrarna padaria pastelaria' },
  { id: 'butcher', label: 'Butcher', icon: '🥩', q: [[['shop', 'butcher']]], t: 'butcher metzger fleischer fleischhauer metzgerei boucherie carniceria macelleria slager slagerij rzeznik sklep miesny reznictvi talho acougue' },
  { id: 'restaurant', label: 'Restaurant', icon: '🍽', q: [[['amenity', 'restaurant']]], t: 'restaurant restaurants food eat dinner lunch gasthaus gasthof wirtshaus restaurant manger restaurante comer comida ristorante trattoria osteria mangiare restaurant eten restauracja jedzenie restaurace jidlo hospoda restaurante' },
  { id: 'fast_food', label: 'Fast food', icon: '🍔', q: [[['amenity', 'fast_food']]], t: 'fast food takeaway take away burger imbiss schnellimbiss restauration rapide comida rapida comida para llevar fast-food rosticceria afhaal snackbar cafetaria szybkie jedzenie bistro rychle obcerstveni comida rapida lanchonete' },
  { id: 'pizza', label: 'Pizza', icon: '🍕', q: [[['amenity', 'restaurant|fast_food'], ['cuisine', '~pizza']]], t: 'pizza pizzeria pizzas pizzaria' },
  { id: 'cafe', label: 'Café', icon: '☕', q: [[['amenity', 'cafe']]], t: 'cafe coffee coffee shop kaffee cafe kaffeehaus konditorei cafeteria cafe bar caffe caffetteria koffie koffiebar kawiarnia kawa kavarna kava cafe pastelaria' },
  { id: 'bar', label: 'Bar', icon: '🍸', q: [[['amenity', 'bar']]], t: 'bar bars cocktail bar kneipe lokal bar bar de tapas bar kroeg bar knajpa bar bar' },
  { id: 'pub', label: 'Pub', icon: '🍺', q: [[['amenity', 'pub|biergarten']]], t: 'pub pubs beer beer garden biergarten kneipe beisl heuriger brasserie pub cerveceria birreria pub cafe kroeg piwiarnia pub hospoda pivnice cervejaria' },
  { id: 'ice_cream', label: 'Ice cream', icon: '🍦', q: [[['amenity', 'ice_cream']], [['shop', 'ice_cream']]], t: 'ice cream gelato eis eisdiele eissalon glacier glace heladeria helado gelateria gelato ijs ijssalon lodziarnia lody zmrzlina zmrzlinarna sorveteria gelado' },
  { id: 'mall', label: 'Shopping centre', icon: '🛍', q: [[['shop', 'mall|department_store']]], t: 'mall shopping mall shopping centre shopping center department store einkaufszentrum kaufhaus centre commercial grand magasin centro comercial grandes almacenes centro commerciale winkelcentrum warenhuis centrum handlowe galeria obchodni centrum obchodni dum centro comercial shopping' },
  { id: 'clothes', label: 'Clothes', icon: '👕', q: [[['shop', 'clothes|boutique|fashion']]], t: 'clothes clothing fashion boutique kleidung mode bekleidung vetements habillement ropa moda abbigliamento kleding odziez obleceni roupa' },
  { id: 'shoes', label: 'Shoes', icon: '👟', q: [[['shop', 'shoes']]], t: 'shoes shoe shop schuhe schuhgeschaft chaussures zapateria zapatos scarpe calzature schoenen buty obuwie obuv sapatos sapataria' },
  { id: 'electronics', label: 'Electronics', icon: '🔌', q: [[['shop', 'electronics|mobile_phone|computer']]], t: 'electronics phone shop mobile phone computer shop elektronik elektro handy handyshop electronique informatique telephone electronica telefonia elettronica telefonia elektronica telefoonwinkel elektronika sklep komputerowy elektronika eletronica' },
  { id: 'hardware', label: 'Hardware store', icon: '🔨', q: [[['shop', 'hardware|doityourself']]], t: 'hardware hardware store diy home improvement baumarkt eisenwaren bricolage quincaillerie ferreteria bricolaje ferramenta fai da te bouwmarkt ijzerwaren market budowlany sklep zelazny zelezarstvi hobby market loja de ferragens bricolagem' },
  { id: 'florist', label: 'Florist', icon: '💐', q: [[['shop', 'florist']]], t: 'florist flowers blumen blumenladen fleuriste fleurs floristeria flores fioraio fiori bloemist bloemen kwiaciarnia kwiaty kvetinarstvi kvetiny florista' },
  { id: 'books', label: 'Bookshop', icon: '📚', q: [[['shop', 'books']]], t: 'bookshop bookstore books buchhandlung bucher librairie libreria libros libreria libri boekhandel boeken ksiegarnia knihkupectvi knihy livraria' },
  { id: 'kiosk', label: 'Kiosk', icon: '📰', q: [[['shop', 'kiosk|newsagent|tobacco']]], t: 'kiosk newsagent tobacco trafik tabak zeitschriften tabac presse kiosco estanco tabacchi edicola tabaccheria kiosk tijdschriften kiosk ruch trafika tabacaria quiosque' },
  { id: 'marketplace', label: 'Market', icon: '🧺', q: [[['amenity', 'marketplace']]], t: 'market marketplace farmers market wochenmarkt marktplatz marche mercado mercato targ targowisko trh trziste feira' },
  { id: 'hairdresser', label: 'Hairdresser', icon: '💇', q: [[['shop', 'hairdresser|barber']]], t: 'hairdresser barber haircut friseur frisor coiffeur salon de coiffure barbier peluqueria barberia parrucchiere barbiere kapper kapsalon fryzjer kadernictvi holic cabeleireiro barbearia' },
  { id: 'laundry', label: 'Laundry', icon: '🧺', q: [[['shop', 'laundry|dry_cleaning']]], t: 'laundry laundrette laundromat dry cleaning wascherei waschsalon reinigung laverie pressing lavanderia lavanderia wasserette stomerij pralnia pradelna cistirna lavandaria' },
  // Money and post
  { id: 'atm', label: 'ATM', icon: '🏧', q: [[['amenity', 'atm']], [['amenity', 'bank'], ['atm', 'yes']]], t: 'atm cash machine cash point cashpoint geldautomat bankomat geld distributeur distributeur de billets dab cajero cajero automatico bancomat bancomat geldautomaat pinautomaat bankomat bankomat multibanco caixa eletronico caixa automatico' },
  { id: 'bank', label: 'Bank', icon: '🏦', q: [[['amenity', 'bank']]], t: 'bank banks bank sparkasse banque banco banca bank bank banka banco' },
  { id: 'post', label: 'Post office', icon: '📮', q: [[['amenity', 'post_office']]], t: 'post office post postamt post filiale bureau de poste la poste oficina de correos correos ufficio postale poste postkantoor poczta urzad pocztowy posta postovni urad correios estacao de correios' },
  { id: 'exchange', label: 'Currency exchange', icon: '💱', q: [[['amenity', 'bureau_de_change']]], t: 'currency exchange exchange money exchange wechselstube geldwechsel bureau de change cambio casa de cambio cambio valuta wisselkantoor kantor smenarna cambio' },
  // Health and help
  { id: 'pharmacy', label: 'Pharmacy', icon: '💊', q: [[['amenity', 'pharmacy']]], t: 'pharmacy chemist drugstore apotheke pharmacie farmacia farmacia apotheek apteka lekarna farmacia drogaria' },
  { id: 'hospital', label: 'Hospital', icon: '🏥', q: [[['amenity', 'hospital']]], t: 'hospital emergency er a&e krankenhaus klinikum notaufnahme hopital urgences hospital urgencias ospedale pronto soccorso ziekenhuis spoedeisende hulp szpital sor nemocnice pohotovost hospital urgencia' },
  { id: 'doctor', label: 'Doctor', icon: '🩺', q: [[['amenity', 'doctors|clinic']]], t: 'doctor doctors gp clinic medical centre arzt arztin hausarzt praxis medecin cabinet medical clinique medico consultorio clinica medico ambulatorio dottore huisarts dokter lekarz przychodnia lekar poliklinika ordinace medico centro de saude posto de saude' },
  { id: 'dentist', label: 'Dentist', icon: '🦷', q: [[['amenity', 'dentist']]], t: 'dentist dental zahnarzt dentiste dentista dentista tandarts dentysta stomatolog zubar zubni lekar dentista' },
  { id: 'vet', label: 'Vet', icon: '🐾', q: [[['amenity', 'veterinary']]], t: 'vet veterinary veterinarian tierarzt tierklinik veterinaire veterinario veterinario dierenarts weterynarz veterinar veterinario' },
  { id: 'police', label: 'Police', icon: '👮', q: [[['amenity', 'police']]], t: 'police police station polizei polizeistation polizeiinspektion gendarmerie commissariat policia comisaria polizia carabinieri questura politie politiebureau policja komisariat policie policejni stanice policia esquadra delegacia' },
  { id: 'toilets', label: 'Toilets', icon: '🚻', q: [[['amenity', 'toilets']]], t: 'toilet toilets restroom restrooms bathroom wc loo toilette toiletten klo toilettes sanitaires bano banos aseos servicios bagno bagni servizi igienici toiletten wc toaleta toalety wc toaleta zachod casa de banho banheiro sanitarios' },
  { id: 'drinking_water', label: 'Drinking water', icon: '🚰', q: [[['amenity', 'drinking_water']]], t: 'drinking water water fountain water tap trinkwasser trinkbrunnen brunnen eau potable fontaine agua potable fuente fontanella acqua potabile drinkwater watertappunt woda pitna pitna voda agua potavel bebedouro' },
  { id: 'defibrillator', label: 'Defibrillator', icon: '❤', q: [[['emergency', 'defibrillator']]], t: 'defibrillator aed defi defibrillateur desfibrilador defibrillatore dae defibrillator aed defibrylator defibrilator desfibrilhador' },
  // Sleeping
  { id: 'hotel', label: 'Hotel', icon: '🏨', q: [[['tourism', 'hotel|motel|guest_house']]], t: 'hotel hotels motel guest house b&b bed and breakfast inn lodging pension gasthof unterkunft ubernachtung hotel chambre d hotes auberge hotel hostal pension alojamiento albergo hotel pensione alloggio hotel pension herberg hotel pensjonat nocleg hotel penzion ubytovani hotel pousada alojamento' },
  { id: 'hostel', label: 'Hostel', icon: '🛏', q: [[['tourism', 'hostel']]], t: 'hostel hostels youth hostel jugendherberge auberge de jeunesse albergue ostello jeugdherberg schronisko mlodziezowe hostel ubytovna albergue de juventude' },
  { id: 'camping', label: 'Campsite', icon: '🏕', q: [[['tourism', 'camp_site|caravan_site']]], t: 'camping campsite campground caravan rv park campingplatz wohnmobil stellplatz camping aire camping-car camping area de autocaravanas campeggio area camper camping camperplaats kemping pole namiotowe kemp autokemp parque de campismo' },
  // Travel
  { id: 'train_station', label: 'Train station', icon: '🚉', q: [[['railway', 'station|halt'], ['station', '!subway']], [['public_transport', 'station'], ['train', 'yes']]], t: 'train station railway station train railway bahnhof hauptbahnhof hbf zug bahn gare gare sncf train estacion de tren tren estacion stazione stazione ferroviaria treno station treinstation trein dworzec stacja kolejowa pociag nadrazi vlak estacao de comboios estacao de trem comboio trem' },
  { id: 'subway', label: 'Metro', icon: '🚇', q: [[['railway', 'station'], ['station', 'subway']]], t: 'metro subway underground tube u-bahn metro metro metropolitana metro metrostation metro stacja metra metro metro estacao de metro' },
  { id: 'tram_stop', label: 'Tram stop', icon: '🚋', q: [[['railway', 'tram_stop']]], t: 'tram tram stop streetcar strassenbahn bim tramway arret de tram tranvia parada de tranvia tram fermata del tram tram tramhalte tramwaj przystanek tramwajowy tramvaj zastavka tramvaje electrico eletrico bonde' },
  { id: 'bus_stop', label: 'Bus stop', icon: '🚏', q: [[['highway', 'bus_stop']]], t: 'bus stop bus bushaltestelle haltestelle bus arret de bus autobus parada de autobus parada de bus autobus fermata dell autobus fermata bushalte bus przystanek autobusowy autobus zastavka autobusu autobus paragem de autocarro ponto de onibus autocarro onibus' },
  { id: 'bus_station', label: 'Bus station', icon: '🚌', q: [[['amenity', 'bus_station']]], t: 'bus station coach station busbahnhof fernbus gare routiere estacion de autobuses terminal de autobuses autostazione stazione degli autobus busstation dworzec autobusowy autobusove nadrazi estacao rodoviaria terminal rodoviario rodoviaria' },
  { id: 'airport', label: 'Airport', icon: '✈', q: [[['aeroway', 'aerodrome'], ['aerodrome:type', '!private|military']]], t: 'airport airports flughafen flugplatz aeroport aeropuerto aeroporto luchthaven vliegveld lotnisko letiste aeroporto' },
  { id: 'ferry', label: 'Ferry terminal', icon: '⛴', q: [[['amenity', 'ferry_terminal']]], t: 'ferry ferry terminal fahre fahranleger faehre bac gare maritime ferry transbordador terminal de ferry traghetto porto traghetti veerpont veerboot prom przeprawa promowa privoz ferry terminal ferry ferry boat balsa' },
  { id: 'bicycle', label: 'Bike shop', icon: '🚲', q: [[['shop', 'bicycle']], [['amenity', 'bicycle_rental']]], t: 'bike shop bicycle shop bike rental bicycle rental fahrradgeschaft fahrrad radverleih fahrradverleih velo magasin de velos location de velos tienda de bicicletas alquiler de bicicletas bicicleta negozio di biciclette noleggio bici fietsenwinkel fietsverhuur fiets sklep rowerowy wypozyczalnia rowerow rower cyklo kola pujcovna kol loja de bicicletas aluguer de bicicletas bicicleta' },
  { id: 'tourist_info', label: 'Tourist information', icon: 'ℹ', q: [[['tourism', 'information'], ['information', 'office|visitor_centre']]], t: 'tourist information tourist info visitor centre tourist office touristeninformation touristinfo office de tourisme oficina de turismo informacion turistica ufficio turistico informazioni turistiche vvv toeristische informatie informacja turystyczna informacni centrum posto de turismo informacao turistica' },
  // Things to do
  { id: 'museum', label: 'Museum', icon: '🏛', q: [[['tourism', 'museum|gallery']]], t: 'museum museums gallery art gallery museum galerie musee museo galeria museo galleria museum muzeum muzea galerie museu galeria' },
  { id: 'attraction', label: 'Sights', icon: '📸', q: [[['tourism', 'attraction|viewpoint']], [['historic', 'castle|monument|ruins|memorial'], ['name', '*']]], t: 'sights sightseeing attraction attractions things to do landmark viewpoint sehenswurdigkeit sehenswurdigkeiten aussichtspunkt schloss attraction monument point de vue chateau atraccion monumento mirador castillo attrazione monumento belvedere castello bezienswaardigheid uitzichtpunt kasteel atrakcja zabytek punkt widokowy zamek pamatka vyhlidka hrad atracao monumento miradouro castelo' },
  { id: 'cinema', label: 'Cinema', icon: '🎬', q: [[['amenity', 'cinema']]], t: 'cinema movies movie theater kino filmtheater cinema cine cinema bioscoop kino kino cinema' },
  { id: 'theatre', label: 'Theatre', icon: '🎭', q: [[['amenity', 'theatre|arts_centre']]], t: 'theatre theater concert hall theater oper theatre opera teatro teatro schouwburg teatr divadlo teatro' },
  { id: 'park', label: 'Park', icon: '🌳', q: [[['leisure', 'park|garden'], ['name', '*']]], t: 'park parks garden gardens park garten parc jardin parque jardin parco giardino park tuin park ogrod park zahrada parque jardim' },
  { id: 'playground', label: 'Playground', icon: '🛝', q: [[['leisure', 'playground']]], t: 'playground play area spielplatz aire de jeux parque infantil parco giochi parco giochi speeltuin plac zabaw detske hriste parque infantil parquinho' },
  { id: 'gym', label: 'Gym', icon: '🏋', q: [[['leisure', 'fitness_centre']]], t: 'gym fitness fitness centre fitness studio fitnessstudio salle de sport gimnasio palestra sportschool silownia fitness posilovna ginasio academia' },
  { id: 'swimming', label: 'Swimming', icon: '🏊', q: [[['leisure', 'swimming_pool|water_park'], ['access', '!private|no'], ['name', '*']], [['leisure', 'sports_centre'], ['sport', '~swimming']]], t: 'swimming pool swimming baths swim schwimmbad hallenbad freibad piscine piscina piscina zwembad basen plywalnia koupaliste bazen piscina' },
  { id: 'beach', label: 'Beach', icon: '🏖', q: [[['natural', 'beach'], ['name', '*']], [['leisure', 'beach_resort']]], t: 'beach beaches strand strandbad plage playa spiaggia strand plaza plaz praia' },
  { id: 'worship', label: 'Place of worship', icon: '🛐', q: [[['amenity', 'place_of_worship']]], t: 'church mosque synagogue temple place of worship kirche moschee synagoge tempel eglise mosquee synagogue iglesia mezquita sinagoga templo chiesa moschea sinagoga tempio kerk moskee synagoge kosciol meczet synagoga kostel mesita synagoga igreja mesquita sinagoga' },
  // Learning
  { id: 'school', label: 'School', icon: '🏫', q: [[['amenity', 'school']]], t: 'school schools schule gymnasium volksschule ecole college lycee escuela colegio instituto scuola school szkola skola escola' },
  { id: 'university', label: 'University', icon: '🎓', q: [[['amenity', 'university|college']]], t: 'university college campus universitat hochschule fachhochschule universite fac universidad universita ateneo universiteit hogeschool uniwersytet uczelnia univerzita vysoka skola universidade faculdade' },
  { id: 'library', label: 'Library', icon: '📖', q: [[['amenity', 'library']]], t: 'library bibliothek bucherei bibliotheque biblioteca biblioteca bibliotheek biblioteka knihovna biblioteca' },
  { id: 'kindergarten', label: 'Kindergarten', icon: '🧸', q: [[['amenity', 'kindergarten|childcare']]], t: 'kindergarten nursery daycare childcare kita kindertagesstatte krippe creche ecole maternelle guarderia jardin de infancia asilo scuola materna kinderopvang kinderdagverblijf przedszkole zlobek materska skolka skolka creche jardim de infancia' },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
export const category = (id) => BY_ID.get(id) || null;

// Lower case, without accents, so "Bäckerei", "backerei" and "BACKEREI" are the same word.
export function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ß/g, 'ss').replace(/[łŀ]/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, ' ').replace(/[^\p{L}\p{N}&+-]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

// German spellings without umlauts write "ae", "oe", "ue"; both forms match.
const fold = (s) => s.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');

// Words that only say "near me" in the supported languages; dropped before matching.
const NEARBY = /\b(near me|nearby|near here|around me|close to me|closest|nearest|in der nahe|in meiner nahe|in der umgebung|nachste|nachster|nachstes|in der naehe|pres de moi|a proximite|le plus proche|la plus proche|a cote|cerca de mi|cerca|mas cercano|mas cercana|vicino a me|vicino|piu vicino|piu vicina|in de buurt|dichtbij|in de buurt van mij|dichtstbijzijnde|w poblizu|najblizszy|najblizsza|blizko|v okoli|nejblizsi|perto de mim|perto|mais proximo|mais proxima|on route|on my route|along route|along the route|on the way|unterwegs|auf der route|sur la route|en ruta|lungo il percorso|onderweg|po drodze|po ceste|no caminho)\b/g;
const ALONG = /\b(on route|on my route|along route|along the route|on the way|unterwegs|auf der route|sur la route|en ruta|lungo il percorso|onderweg|po drodze|po ceste|no caminho)\b/;

// Every search phrase (single words and the two- and three-word runs of the term lists), longest
// first, so "gas station" wins over "gas". A run that spans two terms ("petrol gas") never comes up
// in a real search, so it does no harm.
const PHRASES = (() => {
  const out = [];
  for (const c of CATEGORIES) {
    const words = fold(normalize(c.t)).split(' ');
    const seen = new Set();
    for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= words.length; i++) seen.add(words.slice(i, i + n).join(' '));
    for (const p of seen) out.push({ p, id: c.id, n: p.split(' ').length });
  }
  out.sort((a, b) => b.p.length - a.p.length);
  return out;
})();

// Words too general to mean a kind of place on their own (they are part of longer phrases).
const WEAK = new Set(['station', 'stop', 'shop', 'store', 'office', 'centre', 'center', 'area', 'de', 'del', 'di', 'la', 'le', 'des', 'du', 'van', 'the', 'and', 'of', 'auto', 'car', 'bus', 'train', 'water', 'service', 'servizi', 'servicios', 'post', 'info', 'house', 'park', 'garden', 'hall', 'market', 'bank', 'point', 'things', 'machine', 'centro', 'comercial', 'commerciale', 'estacion', 'stazione', 'estacao', 'terminal', 'oficina', 'ufficio', 'posto', 'sklep', 'loja', 'tienda', 'negozio', 'casa', 'punto', 'aire', 'stacja', 'zastavka', 'przystanek', 'fermata', 'arret', 'parada', 'paragem', 'ponto', 'magasin', 'grand', 'grandes', 'location', 'de', 'gare', 'home', 'money', 'art', 'mobile', 'phone', 'computer', 'rent', 'hire', 'bed', 'inn', 'room', 'rest', 'eat', 'food', 'drink', 'play', 'swim', 'cash', 'charge', 'help', 'emergency', 'public', 'local', 'city', 'town', 'old', 'new', 'big', 'small', 'stara', 'nowy', 'nova', 'novo', 'neu', 'alt', 'altes', 'stadt', 'ville', 'ciudad', 'citta']);
// …but some of them are fine as a whole query ("park", "bank", "post", "bus").
const WHOLE_OK = new Set(['park', 'bank', 'post', 'bus', 'train', 'market', 'garden', 'food', 'eat', 'gare', 'casa']);

// What a search text asks for, when it names a kind of place: { id, rest, along, partial }, where
// rest is the remaining text (a brand or name to filter by, "shell" in "tankstelle shell"), along is
// true when the text asks for places on the route ("fuel on route"), and partial is true when only
// the start of a word matched while typing ("tankst"). null for an ordinary search.
export function matchCategory(text) {
  let s = normalize(text);
  if (!s) return null;
  if (/^[a-z_:]+=[a-z0-9_;:-]+$/.test(String(text).trim())) return null; // raw tags are handled by the caller
  const along = ALONG.test(s);
  s = s.replace(NEARBY, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const f = fold(s);
  const words = f.split(' ');
  // 0. The whole text is the name of a kind ("park", "atm") or one of its words, however short ("wc").
  const named = CATEGORIES.find((c) => fold(normalize(c.label)) === f || fold(normalize(tr(c.label))) === f || c.id === f.replace(/ /g, '_'));
  if (named) return { id: named.id, rest: '', along, partial: false };
  const whole = PHRASES.find(({ p }) => p === f);
  if (whole && !(WEAK.has(f) && !WHOLE_OK.has(f))) return { id: whole.id, rest: '', along, partial: false };
  // 1. A whole phrase (or a plural of one) somewhere in the text.
  for (const { p, id } of PHRASES) {
    if (p.length < 3) continue;
    const at = phraseAt(words, p);
    if (at < 0) continue;
    const n = p.split(' ').length;
    if (n === 1 && WEAK.has(p)) continue;
    // What is left names a brand or a place ("shell", "roma"); filler words are dropped.
    const rest = [...words.slice(0, at), ...words.slice(at + n)].filter((w) => w.length > 1 && !WEAK.has(w)).join(' ').trim();
    return { id, rest, along, partial: false };
  }
  // 2. The start of a long word while typing ("tankst", "pharmac"): only when it fits one kind.
  if (words.length === 1 && f.length >= 6) {
    const ids = new Set(PHRASES.filter(({ p, n }) => n === 1 && p.startsWith(f) && !WEAK.has(p)).map((x) => x.id));
    if (ids.size === 1) return { id: [...ids][0], rest: '', along, partial: true };
  }
  return null;
}

// Index of the word where phrase p starts in words (plurals and short endings allowed), or -1.
function phraseAt(words, p) {
  const pw = p.split(' ');
  outer: for (let i = 0; i + pw.length <= words.length; i++) {
    for (let j = 0; j < pw.length; j++) {
      const w = words[i + j], q = pw[j];
      if (w === q) continue;
      // plural or inflected ending on the last word: "pharmacies", "supermarkets", "tankstellen", "farmacias"
      if (j === pw.length - 1 && q.length >= 4) {
        const stem = q.endsWith('y') ? q.slice(0, -1) : q;
        if (w.startsWith(stem) && /^(s|es|en|n|e|er|ern|ies)$/.test(w.slice(stem.length))) continue;
      }
      continue outer;
    }
    return i;
  }
  return -1;
}

// Does a set of OSM tags satisfy one condition?
function holds(tags, [key, values]) {
  const v = tags[key];
  if (values === '*') return v != null && v !== '' && v !== 'no';
  if (values.startsWith('!')) return v == null || !values.slice(1).split('|').includes(v);
  if (values.startsWith('~')) return v != null && new RegExp(values.slice(1), 'i').test(v);
  return v != null && values.split('|').includes(v);
}

// The kind of place for a set of OSM tags, or null. The most specific kind wins: a pizzeria is
// 'pizza' (two conditions) before it is 'restaurant' (one).
const SPECIFIC_FIRST = [...CATEGORIES].sort((a, b) => Math.max(...b.q.map((x) => x.length)) - Math.max(...a.q.map((x) => x.length)));
export function classify(tags) {
  if (!tags) return null;
  for (const c of SPECIFIC_FIRST) if (c.q.some((alt) => alt.every((cond) => holds(tags, cond)))) return c.id;
  return null;
}
export const matches = (id, tags) => { const c = BY_ID.get(id); return !!(c && tags && c.q.some((alt) => alt.every((cond) => holds(tags, cond)))); };

const esc = (s) => s.replace(/[\\"]/g, '\\$&');
// Overpass QL filter for one condition, e.g. ["amenity"~"^(fuel)$"].
function qlCondition([key, values]) {
  const k = `"${esc(key)}"`;
  if (values === '*') return `[${k}]`;
  if (values.startsWith('!')) return `[${k}!~"^(${esc(values.slice(1))})$"]`;
  if (values.startsWith('~')) return `[${k}~"${esc(values.slice(1))}",i]`;
  return `[${k}~"^(${esc(values)})$"]`;
}

// Overpass QL statements selecting the kind of place inside `area` (a bbox like "(s,w,n,e)").
export function overpassSelectors(id, area) {
  const c = BY_ID.get(id);
  if (!c) return [];
  return c.q.map((alt) => `nwr${alt.map(qlCondition).join('')}${area};`);
}

// Every catalogued kind plus any other named shop, amenity, tourism or leisure place: what an
// offline area keeps, so searching by name and by kind both work there without a connection.
export function overpassAllSelectors(area) {
  const out = new Set();
  for (const c of CATEGORIES) for (const s of overpassSelectors(c.id, area)) out.add(s);
  for (const key of ['amenity', 'shop', 'tourism', 'leisure', 'craft', 'office', 'healthcare', 'historic']) out.add(`nwr["${key}"]["name"]${area};`);
  return [...out];
}
