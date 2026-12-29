// A light profanity check for public text (reviews). It catches the obvious
// words, including simple disguises like "f*ck" or "sh1t"; anything subtler is
// left to reporting. Matches whole words only, so "Scunthorpe" or "class" pass.

const WORDS = [
  "fuck", "fucks", "fucker", "fuckers", "fucking", "fucked", "motherfucker", "motherfuckers",
  "shit", "shits", "shitty", "bullshit",
  "bitch", "bitches", "bastard", "bastards", "asshole", "assholes", "arsehole", "arseholes", "dickhead", "dickheads",
  "cunt", "cunts", "twat", "twats", "wanker", "wankers", "prick", "pricks", "slut", "sluts", "whore", "whores",
  "retard", "retards", "retarded",
];

// Common letter swaps people use to slip past filters.
const LOOKALIKES: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

function normalise(text: string) {
  return text
    .toLowerCase()
    // "!" is an "i" only before a letter: "sh!t", but not "shit!"
    .replace(/[013457@$]|!(?=\p{L})/gu, (char) => LOOKALIKES[char] ?? char)
    // "f*ck", "f.u.c.k", "f-u-c-k" → "fuck" (only between letters)
    .replace(/(?<=\p{L})[*._-](?=\p{L})/gu, "")
    // "shiiiit" → "shit"
    .replace(/(\p{L})\1{2,}/gu, "$1");
}

const PATTERN = new RegExp(`(?<![\\p{L}])(${WORDS.join("|")})(?![\\p{L}])`, "u");
// Disguised with a wildcard: "f*ck", "sh*t"
const MASKED = /(?<![\p{L}])(f[*#]+ck|sh[*#]+t|b[*#]+tch|c[*#]+nt)(?![\p{L}])/iu;

export function hasProfanity(text: string) {
  return MASKED.test(text) || PATTERN.test(normalise(text));
}
