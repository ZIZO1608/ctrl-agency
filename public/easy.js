/* The passwords people try first, also with numbers or signs added around them. Used by the server and by the strength hint on the screen. */
const EASY = new Set("password passw0rd qwerty qwertyuiop azerty admin administrator welcome letmein iloveyou monkey dragon football sunshine princess master login user test guest abc abcd abcdef abcdefgh asdf asdfgh asdfghjkl zxcvbnm ctrl control kiwi aleppo halab syria damascus instagram whatsapp facebook samsung iphone photoshop marketing agency habibi allah bismillah mohammad mohammed muhammad ahmad".split(" "));
export function easy(p, username = "") {
  const strip = (s) => s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""), l = p.toLowerCase(), base = strip(l), name = username.toLowerCase(), kinds = new Set(l).size;
  if ((!base && (kinds < 5 || "01234567890123456789".includes(l) || "98765432109876543210".includes(l))) || EASY.has(base) || kinds < 4) return "easy";
  return name && (l === name || (base && base === strip(name))) ? "name" : "";
}
