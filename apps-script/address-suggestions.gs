/**
 * towJobs - address suggestions, free, with the Google Maps service built into Apps Script.
 * Deploy as a web app: Execute as "Me", Who has access "Anyone".
 * Call: <web app URL>?q=<text typed so far>   ->   {ok, q, results:[{address, partial, types}]} (up to 5)
 */
function doGet(e) {
  var q = String((e && e.parameter && e.parameter.q) || '').trim().slice(0, 120);
  var out;
  try {
    out = { ok: true, q: q, results: q.length < 2 ? [] : suggest(q) };
  } catch (err) {
    out = { ok: false, q: q, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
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
