/**
 * towJobs - address suggestions and driving distance, free, with the Google Maps service built into Apps Script.
 * Deploy as a web app: Execute as "Me", Who has access "Anyone".
 * 1. Suggestions: <web app URL>?q=<text typed so far>
 *      -> {ok, q, results:[{address, partial, types}]} (up to 5)
 * 2. Distance:    <web app URL>?action=km&from=<address>&to=<address>
 *      -> {ok, km, minutes, routes:[{km, minutes, name}], from, to, partial}
 *      (km / minutes: Google's first choice; routes: all the roads it offers; from / to: the addresses as Google understood them)
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  if (p.action === 'km') {
    try {
      out = distance(clean(p.from), clean(p.to));
    } catch (err) {
      out = { ok: false, error: String((err && err.message) || err) };
    }
  } else {
    var q = clean(p.q);
    try {
      out = { ok: true, q: q, results: q.length < 2 ? [] : suggest(q) };
    } catch (err) {
      out = { ok: false, q: q, error: String((err && err.message) || err) };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function clean(s) {
  return String(s || '').trim().slice(0, 120);
}

function suggest(q) {
  var cache = CacheService.getScriptCache();
  var key = 'a1:' + Utilities.base64EncodeWebSafe(q, Utilities.Charset.UTF_8);
  var useCache = key.length <= 250; // the cache does not accept longer keys
  var hit = useCache && cache.get(key);
  if (hit) return JSON.parse(hit);

  // Region only prefers Israel; it does not shut out Karnei Shomron the way a country filter could.
  var r = Maps.newGeocoder().setLanguage('he').setRegion('il').setBounds(29.4, 34.2, 33.4, 35.9).geocode(q);
  if (r.status !== 'OK' && r.status !== 'ZERO_RESULTS') throw new Error(r.status);
  var list = (r.results || []).slice(0, 5).map(function (x) {
    return { address: x.formatted_address, partial: !!x.partial_match, types: x.types };
  });
  if (useCache) cache.put(key, JSON.stringify(list), 21600);
  return list;
}

function distance(from, to) {
  if (!from || !to) throw new Error('MISSING_ADDRESS');
  var cache = CacheService.getScriptCache();
  var key = 'k2:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, from + '\n' + to, Utilities.Charset.UTF_8));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var r = Maps.newDirectionFinder().setOrigin(from).setDestination(to)
    .setMode(Maps.DirectionFinder.Mode.DRIVING).setLanguage('he').setRegion('il')
    .setAlternatives(true).getDirections();
  var found = (r.routes || []).filter(function (x) { return x.legs && x.legs[0]; });
  var leg = found[0] && found[0].legs[0];
  if (!leg) throw new Error(r.status && r.status !== 'OK' ? r.status : 'ZERO_RESULTS');
  var routes = found.map(function (x) {
    return {
      km: Math.round(x.legs[0].distance.value / 100) / 10,
      minutes: Math.round(x.legs[0].duration.value / 60),
      name: x.summary || ''
    };
  });
  var out = {
    ok: true,
    km: routes[0].km,
    minutes: routes[0].minutes,
    routes: routes,
    from: leg.start_address,
    to: leg.end_address,
    partial: (r.geocoded_waypoints || []).some(function (w) { return !!w.partial_match; })
  };
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}
