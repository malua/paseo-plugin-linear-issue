/** Emoji by the names Linear stores reactions under, with the aliases other apps use for them. */
const EMOJI: Record<string, string> = {
  thumbsup: "👍",
  "+1": "👍",
  thumbsdown: "👎",
  "-1": "👎",
  heart: "❤️",
  tada: "🎉",
  pray: "🙏",
  eyes: "👀",
  rocket: "🚀",
  fire: "🔥",
  joy: "😂",
  rolling_on_the_floor_laughing: "🤣",
  rofl: "🤣",
  smile: "😄",
  smiley: "😃",
  grinning: "😀",
  grin: "😁",
  laughing: "😆",
  satisfied: "😆",
  sweat_smile: "😅",
  blush: "😊",
  wink: "😉",
  thinking_face: "🤔",
  thinking: "🤔",
  face_with_peeking_eye: "🫣",
  clap: "👏",
  raised_hands: "🙌",
  ok_hand: "👌",
  handshake: "🤝",
  white_check_mark: "✅",
  heavy_check_mark: "✔️",
  x: "❌",
  warning: "⚠️",
  question: "❓",
  exclamation: "❗",
  heavy_exclamation_mark: "❗",
  heavy_plus_sign: "➕",
  100: "💯",
  muscle: "💪",
  wave: "👋",
  slightly_smiling_face: "🙂",
  upside_down_face: "🙃",
  cry: "😢",
  sob: "😭",
  scream: "😱",
  open_mouth: "😮",
  confused: "😕",
  sunglasses: "😎",
  star: "⭐",
  sparkles: "✨",
  bulb: "💡",
  bug: "🐛",
  zap: "⚡",
  point_up: "☝️",
  saluting_face: "🫡",
  melting_face: "🫠",
  heart_eyes: "😍",
  hugging_face: "🤗",
  hugs: "🤗",
  partying_face: "🥳",
  see_no_evil: "🙈",
  facepalm: "🤦",
  face_palm: "🤦",
  shrug: "🤷",
  skull: "💀",
  rotating_light: "🚨",
};

/** The emoji to react with, the usual ones first. */
export const PICKER = [
  ..."👍 👎 ❤️ 🎉 🚀 👀 😄 😕 🙏 👏 🙌 💯 🔥 ✅ ❌ 👌".split(" "),
  ..."💪 🤝 👋 🫡 ☝️ 😂 🤣 😅 😊 😉 🙂 🙃 😍 🤗 🥳 😎".split(" "),
  ..."🤔 🫣 🫠 😮 😱 😢 😭 🙈 🤦 🤷 💀 ✨ ⭐ ⚡ 💡 🐛".split(" "),
  ..."⚠️ 🚨 ❓ ❗ ➕".split(" "),
];

/**
 * A reaction's emoji, or its `:name:` when it isn't one of the common ones or is the workspace's
 * own. An emoji given as itself stays as it is.
 */
export function emoji(name: string | null): string {
  if (!name) return "";
  if (Object.hasOwn(EMOJI, name)) return EMOJI[name];
  return /^[\x20-\x7e]+$/.test(name) ? `:${name}:` : name;
}
