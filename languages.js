// English and the 22 scheduled Indian languages. Shared by the app and the server.
export const LANGS = {
  en: 'English', hi: 'हिन्दी', as: 'অসমীয়া', bn: 'বাংলা', brx: 'बड़ो', doi: 'डोगरी', gu: 'ગુજરાતી', kn: 'ಕನ್ನಡ', ks: 'کٲشُر', kok: 'कोंकणी',
  mai: 'मैथिली', ml: 'മലയാളം', mni: 'ꯃꯤꯇꯩꯂꯣꯟ', mr: 'मराठी', ne: 'नेपाली', od: 'ଓଡ଼ିଆ', pa: 'ਪੰਜਾਬੀ', sa: 'संस्कृतम्', sat: 'ᱥᱟᱱᱛᱟᱲᱤ', sd: 'سنڌي',
  ta: 'தமிழ்', te: 'తెలుగు', ur: 'اردو'
};
export const isLang = code => Object.hasOwn(LANGS, code);
// Bulbul reads only these aloud
export const SPOKEN = ['en', 'hi', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te'];
export const bcp = code => `${code}-IN`;
export const dictateCode = code => (code === 'od' ? 'or-IN' : bcp(code));   // Dictate alone spells Odia this way
// Letters that are not Latin, so the English rules in the app can't read them
export const otherScript = text => /(?!\p{Script=Latin})\p{L}/u.test(text);
