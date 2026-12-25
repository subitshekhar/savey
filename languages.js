// Fixed summary lines, so the page works before Mayura is connected.
// Have a native speaker check each one before launch.
export const LANGS = [
  ['en', 'English', 'English', 'Latin', 'You can spend {s} today.', '{g} was missing from your log.'],
  ['hi', 'हिन्दी', 'Hindi', 'Devanagari', 'आज आप {s} खर्च कर सकते हैं।', '{g} के खर्च आपकी सूची में नहीं थे।'],
  ['bn', 'বাংলা', 'Bengali', 'Bangla', 'আজ আপনি {s} খরচ করতে পারেন।', '{g} খরচ আপনার তালিকায় ছিল না।'],
  ['mr', 'मराठी', 'Marathi', 'Devanagari', 'आज तुम्ही {s} खर्च करू शकता.', '{g} चा खर्च तुमच्या यादीत नव्हता.'],
  ['te', 'తెలుగు', 'Telugu', 'Telugu', 'ఈ రోజు మీరు {s} ఖర్చు చేయవచ్చు.', '{g} ఖర్చు మీ జాబితాలో లేదు.'],
  ['ta', 'தமிழ்', 'Tamil', 'Tamil', 'இன்று நீங்கள் {s} செலவு செய்யலாம்.', '{g} செலவு உங்கள் பட்டியலில் இல்லை.'],
  ['gu', 'ગુજરાતી', 'Gujarati', 'Gujarati', 'આજે તમે {s} ખર્ચ કરી શકો છો.', '{g} નો ખર્ચ તમારી યાદીમાં નહોતો.'],
  ['kn', 'ಕನ್ನಡ', 'Kannada', 'Kannada', 'ಇಂದು ನೀವು {s} ಖರ್ಚು ಮಾಡಬಹುದು.', '{g} ಖರ್ಚು ನಿಮ್ಮ ಪಟ್ಟಿಯಲ್ಲಿ ಇರಲಿಲ್ಲ.'],
  ['ml', 'മലയാളം', 'Malayalam', 'Malayalam', 'ഇന്ന് നിങ്ങൾക്ക് {s} ചെലവാക്കാം.', '{g} ചെലവ് നിങ്ങളുടെ പട്ടികയിൽ ഇല്ലായിരുന്നു.'],
  ['pa', 'ਪੰਜਾਬੀ', 'Punjabi', 'Gurmukhi', 'ਅੱਜ ਤੁਸੀਂ {s} ਖਰਚ ਕਰ ਸਕਦੇ ਹੋ।', '{g} ਦਾ ਖਰਚ ਤੁਹਾਡੀ ਸੂਚੀ ਵਿੱਚ ਨਹੀਂ ਸੀ।'],
  ['or', 'ଓଡ଼ିଆ', 'Odia', 'Odia', 'ଆଜି ଆପଣ {s} ଖର୍ଚ୍ଚ କରିପାରିବେ।', '{g} ଖର୍ଚ୍ଚ ଆପଣଙ୍କ ତାଲିକାରେ ନଥିଲା।']
].map(([code, name, english, script, spend, gap]) => ({ code, name, english, script, spend, gap, bcp: code === 'or' ? 'od-IN' : `${code}-IN` }));

const rs = n => '₹' + Math.round(n).toLocaleString('en-IN');
export function sentence(code, safe, gap) {
  const l = LANGS.find(x => x.code === code) || LANGS[0];
  return l.spend.replace('{s}', rs(safe)) + (gap > 0 ? ' ' + l.gap.replace('{g}', rs(gap)) : '');
}
const loaded = new Set(['Latin']);
export function loadFont(code) {
  const { script } = LANGS.find(x => x.code === code) || LANGS[0];
  if (!loaded.has(script)) {
    loaded.add(script);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=Anek+${script}:wght@400..700&display=swap` }));
  }
  return `'Anek ${script}', 'Anek Latin', system-ui, sans-serif`;
}
