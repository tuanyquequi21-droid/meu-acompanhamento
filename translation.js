const CACHE_KEY = "ma-translation-cache-v1";
const USAGE_KEY = "ma-translation-usage-v1";
const DAILY_BUDGET = 4500;
const ENDPOINT = "https://api.mymemory.translated.net/get";
let cache = null;
let queue = Promise.resolve();
let lastRequestAt = 0;

function readCache() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); }
  catch (_) { cache = {}; }
  return cache;
}
function writeCache() {
  try {
    const entries = Object.entries(readCache());
    if (entries.length > 1400) {
      cache = Object.fromEntries(entries.slice(-1000));
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch (error) {
    console.warn("Não foi possível salvar o cache de traduções.", error);
  }
}
function normalize(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}
function detectSource(value) {
  const s = normalize(value).toLocaleLowerCase();
  if (!s || /\b(você|não|mantenha|posição|joelho|cotovelo|quadril|costas|peito|braços|pernas|séries|repetições|equipamento|alongamento|agachamento|supino|remada|cadeira|máquina)\b/.test(s)) return "pt";
  if (/[ñ¿¡]/i.test(s) || /\b(el|los|las|una|uno|para|con|desde|mantén|mantenga|realiza|coloca|durante|espalda|rodillas|hombros|cadera|piernas|glúteos|sentadilla|zancada|elevación|extensión|flexión|jalón|remo|plancha|puente|pecho|mancuerna|mancuernas|barra|polea|máquina|tumbado|sentado|gemelos)\b/.test(s)) return "es";
  if (/\b(the|and|with|your|keep|hold|lower|raise|return|position|feet|shoulder|width|back|chest|arms|legs|dumbbell|barbell|cable|machine|bench|lying|seated|standing|grip|pull|push)\b/.test(s)) return "en";
  if (/\b(le|la|les|des|avec|pour|vous|maintenez|puis|position)\b/.test(s)) return "fr";
  if (/\b(der|die|das|und|mit|für|halte|beuge|strecke)\b/.test(s)) return "de";
  if (/\b(il|lo|gli|con|per|della|posizione|mantieni)\b/.test(s)) return "it";
  if (/^[A-Z][a-z]+(?: [A-Z][a-z]+){0,3}$/.test(normalize(value))) {
    const words = s.split(" ");
    if (words.some(w => ["squat","deadlift","press","curl","row","pulldown","fly","raise","extension","kickback","thrust","plank","crunch","lunge","calf","chest","back","shoulders","arms","legs","glutes","quads","hamstrings","cable","machine","dumbbell","barbell","bench","seated","standing"].includes(w))) return "en";
  }
  return "unknown";
}
function usageToday() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const saved = JSON.parse(localStorage.getItem(USAGE_KEY) || "{}");
    return saved.date === today ? Number(saved.chars) || 0 : 0;
  } catch (_) { return 0; }
}
function addUsage(chars) {
  const today = new Date().toISOString().slice(0, 10);
  try { localStorage.setItem(USAGE_KEY, JSON.stringify({ date: today, chars: usageToday() + chars })); } catch (_) {}
}
function splitText(text, maxBytes = 440) {
  const parts = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const next = current ? current + " " + word : word;
    if (new TextEncoder().encode(next).length > maxBytes && current) {
      parts.push(current);
      current = word;
    } else current = next;
  }
  if (current) parts.push(current);
  return parts;
}
function requestTranslation(text, source) {
  const run = async () => {
    const delay = Math.max(0, 350 - (Date.now() - lastRequestAt));
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    lastRequestAt = Date.now();
    const chars = text.length;
    if (usageToday() + chars > DAILY_BUDGET) throw new Error("Limite diário gratuito de tradução atingido.");
    const params = new URLSearchParams({ q: text, langpair: source + "|pt-BR", mt: "1" });
    const response = await fetch(ENDPOINT + "?" + params.toString(), { signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("Serviço de tradução indisponível (" + response.status + ").");
    const data = await response.json();
    if (data.quotaFinished || Number(data.responseStatus) !== 200) throw new Error(data.responseDetails || "Cota de tradução indisponível.");
    const translated = normalize(data.responseData?.translatedText);
    if (!translated || /MYMEMORY WARNING/i.test(translated)) throw new Error("A tradução não retornou um texto válido.");
    addUsage(chars);
    return translated;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}
export async function translateText(value, forcedSource) {
  const original = normalize(value);
  if (!original) return original;
  const source = forcedSource || detectSource(original);
  if (source === "pt" || source === "unknown") return original;
  const key = source + "|pt-BR|" + original;
  const store = readCache();
  if (store[key]?.text) return store[key].text;
  try {
    const chunks = splitText(original);
    const translated = [];
    for (const chunk of chunks) translated.push(await requestTranslation(chunk, source));
    const result = translated.join(" ");
    store[key] = { text: result, savedAt: Date.now() };
    writeCache();
    return result;
  } catch (error) {
    console.warn("Tradução não aplicada; mantendo o conteúdo original.", error);
    return original;
  }
}
export async function translateList(values, forcedSource) {
  return Promise.all((values || []).map(value => translateText(value, forcedSource)));
}
export async function translateExercise(exercise) {
  if (!exercise) return exercise;
  const [name, muscle_group, equipment] = await Promise.all([
    translateText(exercise.name),
    translateText(exercise.muscle_group),
    translateText(exercise.equipment)
  ]);
  return { ...exercise, name, muscle_group, equipment };
}
export function getTranslationCacheStats() {
  return { cached: Object.keys(readCache()).length, charsUsedToday: usageToday(), dailyBudget: DAILY_BUDGET };
}
