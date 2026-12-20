// Lightweight offline Japanese Kana (Hiragana/Katakana) & Korean Hangul romanizer.
// Keeps bundle size near zero while supporting instant offline reading aids in LyricsView.

const HIRAGANA_DIGRAPHS: Record<string, string> = {
  きゃ: "kya", きゅ: "kyu", きょ: "kyo",
  しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  じゃ: "ja",  じゅ: "ju",  じょ: "jo",
  びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
};

const HIRAGANA_MONO: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "wo", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
  ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa", ゔ: "vu",
};

const HANGUL_CHO = [
  "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s",
  "ss", "", "j", "jj", "ch", "k", "t", "p", "h",
];
const HANGUL_JUNG = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa",
  "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i",
];
const HANGUL_JONG = [
  "", "k", "k", "k", "n", "n", "n", "t", "l", "l",
  "l", "l", "l", "l", "l", "l", "m", "p", "p", "t",
  "t", "ng", "t", "t", "k", "t", "p", "t",
];

function katakanaToHiragana(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x30a1 && code <= 0x30f6) {
    return String.fromCharCode(code - 0x60);
  }
  return ch;
}

export function hasPhoneticScript(text: string): boolean {
  return /[\u3040-\u30ff\uac00-\ud7af]/.test(text);
}

export function romanizeLine(input: string): string | null {
  if (!input || !hasPhoneticScript(input)) return null;
  let out = "";
  let i = 0;
  let doubleNext = false;

  while (i < input.length) {
    const raw = input[i];
    const code = raw.charCodeAt(0);

    // Korean Hangul syllable block decomposition
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      const jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      const prevHangul =
        i > 0 &&
        input.charCodeAt(i - 1) >= 0xac00 &&
        input.charCodeAt(i - 1) <= 0xd7a3;
      const syll = `${HANGUL_CHO[cho]}${HANGUL_JUNG[jung]}${HANGUL_JONG[jong]}`;
      out += prevHangul ? syll : syll;
      i += 1;
      continue;
    }

    const hira = katakanaToHiragana(raw);
    if (hira === "っ") {
      doubleNext = true;
      i += 1;
      continue;
    }
    if (raw === "ー" && out.length > 0) {
      const last = out[out.length - 1];
      if ("aeiou".includes(last)) {
        out += last;
      }
      i += 1;
      continue;
    }

    let token = "";
    if (i + 1 < input.length) {
      const nextHira = katakanaToHiragana(input[i + 1]);
      const pair = hira + nextHira;
      if (HIRAGANA_DIGRAPHS[pair]) {
        token = HIRAGANA_DIGRAPHS[pair];
        i += 2;
      }
    }
    if (!token && HIRAGANA_MONO[hira]) {
      token = HIRAGANA_MONO[hira];
      i += 1;
    }

    if (token) {
      if (doubleNext && token[0] && !"aeiou".includes(token[0])) {
        out += token[0];
      }
      doubleNext = false;
      out += token;
      continue;
    }

    doubleNext = false;
    out += raw;
    i += 1;
  }

  const normalized = out.replace(/\s+/g, " ").trim();
  return normalized === input.trim() ? null : normalized;
}
