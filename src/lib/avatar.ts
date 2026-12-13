const KNOWN: Record<string, string> = {
  apple: "🍎", banana: "🍌", cherry: "🍒", grape: "🍇", grapes: "🍇", lemon: "🍋",
  mango: "🥭", orange: "🍊", peach: "🍑", pear: "🍐", pineapple: "🍍", plum: "🍑",
  strawberry: "🍓", watermelon: "🍉", kiwi: "🥝", coconut: "🥥", melon: "🍈", lime: "🍋",
  tomato: "🍅", carrot: "🥕", corn: "🌽", potato: "🥔", avocado: "🥑", pumpkin: "🎃",
  cat: "🐱", dog: "🐶", lion: "🦁", tiger: "🐯", bear: "🐻", panda: "🐼", fox: "🦊",
  wolf: "🐺", rabbit: "🐰", bunny: "🐰", mouse: "🐭", monkey: "🐵", cow: "🐮", pig: "🐷",
  frog: "🐸", chicken: "🐔", penguin: "🐧", bird: "🐦", owl: "🦉", duck: "🦆", eagle: "🦅",
  horse: "🐴", unicorn: "🦄", zebra: "🦓", giraffe: "🦒", elephant: "🐘", hippo: "🦛",
  rhino: "🦏", kangaroo: "🦘", koala: "🐨", camel: "🐫", sheep: "🐑", goat: "🐐",
  deer: "🦌", turtle: "🐢", snake: "🐍", lizard: "🦎", crocodile: "🐊", whale: "🐳",
  dolphin: "🐬", fish: "🐟", shark: "🦈", octopus: "🐙", crab: "🦀", butterfly: "🦋",
  bee: "🐝", ladybug: "🐞", ant: "🐜", spider: "🕷️", snail: "🐌", squirrel: "🐿️",
  hedgehog: "🦔", bat: "🦇", parrot: "🦜", flamingo: "🦩", swan: "🦢", peacock: "🦚",
  dragon: "🐲", dinosaur: "🦖", star: "⭐", sun: "☀️", moon: "🌙", flower: "🌸",
};

const FALLBACK = [
  "🍓", "🦊", "🍋", "🐼", "🍑", "🦁", "🥝", "🐸", "🍇", "🐧", "🥕", "🦉", "🍉", "🐙", "🍍",
  "🐢", "🍒", "🦋", "🥑", "🐬",
];

export function avatarFor(name: string): string {
  const key = name.trim().toLowerCase();
  if (KNOWN[key]) return KNOWN[key];
  // Strip a trailing "s" (e.g. "Cats") before giving up.
  if (key.endsWith("s") && KNOWN[key.slice(0, -1)]) return KNOWN[key.slice(0, -1)];
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

/** Soft, warm seat colours (hue values used with HSL in CSS). */
export const SEAT_HUES = [18, 42, 98, 160, 200, 250, 295, 330, 8, 72];
