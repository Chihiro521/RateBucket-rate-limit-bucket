import type { CompanionState, Reward } from "../../storage/companion";
import type { ResolvedLanguage } from "../../utils/i18n";
import type { Action } from "./motion";
import type { Story } from "./stories";

type Pair = readonly [string, string];
const words = {
  name: ["小千寻", "Chihiro"],
  room: ["陪伴手账", "Companion journal"],
  back: ["返回设置", "Back to settings"],
  visit: ["和她玩", "Play"],
  motion: ["人物动画", "Character animation"],
  speech: ["主动台词", "Proactive messages"],
  quiet: ["安静", "Quiet"],
  normal: ["日常", "Daily"],
  lively: ["活泼", "Lively"],
  quietHint: ["静静陪着你，重要的额度变化才开口。", "Quiet company, with essential quota updates."],
  normalHint: ["翻翻书，哼哼歌，偶尔和你搭话。", "Reading, humming and an occasional hello."],
  livelyHint: ["追蝴蝶、踢踢腿，打字时也会来找你。", "Chasing butterflies and chatting as you type."],
  petLabel: ["轻触小千寻 · 摸摸头", "Pat Chihiro"],
  gestures: ["动作与表情", "Actions & expressions"],
  iconic: ["颜文字", "Kaomoji"],
  surprise: ["亲密互动", "Special moments"],
  replay: ["再玩一次", "Replay"],
  done: ["这次先到这里", "Finish"],
  saveFailed: ["暂时无法保存，互动仍可继续。", "Progress unavailable. You can still play."],
  rules: ["七站共享 · 每天首开面板和首次互动各得 1 点", "Shared across 7 sites. +1 daily for opening the panel and +1 for interacting."],
  all: ["全部互动已解锁", "All moments unlocked"],
  tip: ["试试摸头、戳脸颊、兔兔和小鞋子。", "Try the hat, cheeks, bunny and shoes."],
  kaomojiTip: ["左脸变小猫，右脸眨眼吐舌。", "Tap the left cheek for cat eyes or the right for a wink."],
  fiveInvite: ["隔空击掌，来吗？点一下我！", "High five? Tap me!"],
  hideInvite: ["咦，兔兔又躲哪儿去了？点我一起找找。", "Where did Bunny go? Tap me to help look."],
  letterInvite: ["偷偷给你写了张纸条，点我收下吧。", "I wrote you a little note. Tap me to read it."],
  petInvite: ["帽子可以先摘掉，想让你摸摸头。", "I can take my hat off. A little pat?"],
  hugInvite: ["兔兔和我都想要个抱抱，点我一下嘛。", "Bunny and I could use a hug. Tap me?"],
  greet: ["今天也一起加油呀！", "We’ve got this!"],
  rest: ["喝口水，松松肩膀吧。", "A sip of water and a shoulder stretch?"],
  evening: ["夜深啦，兔兔已经打瞌睡了。", "It’s late. Bunny is nodding off."],
  read: ["我帮你守着这一页。", "I’ll keep your place."],
  five: ["隔空击掌", "High five"],
  hide: ["兔兔捉迷藏", "Find Bunny"],
  letter: ["偷偷递纸条", "A little note"],
  pet: ["主动求摸头", "A pat, please"],
  hug: ["主动求抱抱", "A bunny hug"],
  fiveAsk: ["碰一下我的手心！", "Tap my palm!"],
  hideAsk: ["兔兔藏在哪儿？点点它的耳朵。", "Where’s Bunny? Tap an ear."],
  letterAsk: ["这张小纸条，给你的。", "A little note for you."],
  petAsk: ["帽子摘好啦，摸摸头嘛。", "My hat’s off. A little pat?"],
  hugAsk: ["伸出手，一起抱抱兔兔吧。", "Let’s give Bunny a hug."],
  fiveYes: ["啪！配合得真好！", "High five! Great timing!"],
  hideYes: ["找到啦！快回包里来。", "Found you! Back in the bag."],
  letterYes: ["替你收好啦。", "I’ll keep it safe for you."],
  petYes: ["嘿嘿，再待一会儿吧。", "Hehe. Stay a little longer?"],
  hugYes: ["唔，好暖和呀。", "So cozy!"],
  respond: ["回应她", "Respond"],
  unfold: ["展开纸条", "Open the note"],
  fold: ["收好纸条", "Fold the note"],
  finished: ["下次再一起玩吧。", "Let’s play again soon."],
  patSay: ["嘿嘿，帽子要歪啦。", "Hehe, my hat’s slipping!"],
  winkSay: ["刚才那颗星星，看见了吗？", "Did you catch that star?"],
  bunnySay: ["兔兔也来打招呼啦。", "Bunny says hello!"],
  puffSay: ["脸颊都要鼓起来了！", "Puffy cheeks!"],
  smileSay: ["好痒呀！", "That tickles!"],
  shoeSay: ["一、二，跟上节拍！", "One, two, tap along!"],
  hatSay: ["这次我护住啦。", "Got my hat this time!"]
} as const satisfies Record<string, Pair>;

export const actionNames = {
  butterfly: ["追蝴蝶", "Butterfly"], pat: ["摸摸头", "Head pat"], bunny: ["戳兔兔", "Bunny"],
  read: ["翻翻书", "Turn a page"], hat: ["护帽子", "Hold hat"], wave: ["招招手", "Wave"],
  blink: ["眨眨眼", "Blink"], swing: ["晃晃腿", "Swing legs"], watch: ["看读数", "Look over"],
  sneeze: ["打喷嚏", "Sneeze"], sleep: ["打瞌睡", "Nod off"], stretch: ["伸懒腰", "Stretch"],
  worry: ["有点担心", "Worried"], empty: ["小乌云", "Rain cloud"], cheer: ["开心庆祝", "Celebrate"],
  stargaze: ["星星眼", "Starry eyes"], puff: ["鼓鼓脸", "Puffy cheeks"], giggle: ["笑出声", "Giggle"],
  curious: ["歪头听", "Listen"], shy: ["害羞点头", "Shy nod"], peek: ["捧书偷瞄", "Peek over book"],
  hum: ["和兔兔哼歌", "Hum with Bunny"], greet: ["眨眼招手", "Wink & wave"],
  kitty: ["猫里猫气", "Cat eyes"], raspberry: ["调皮", "Teasing"], dizzy: ["混乱", "Dizzy"],
  excited: ["迫不及待", "Excited"], seethe: ["强压怒火", "Fuming"], puzzled: ["疑惑不解", "Puzzled"],
  bawl: ["大哭", "Cry"], siesta: ["休憩", "Nap"]
} as const satisfies Record<Action, Pair>;

export type Word = keyof typeof words;
export const phrase = (lang: ResolvedLanguage, key: Word): string => words[key][lang === "zh-CN" ? 0 : 1];

export function progressText(lang: ResolvedLanguage, state: CompanionState): string {
  return lang === "zh-CN" ? `陪伴 ${state.days} 天 · 好感 ${state.points}` :
    `${state.days} ${state.days === 1 ? "day" : "days"} · ${state.points} bond`;
}

export function unlockText(lang: ResolvedLanguage, id: Reward): string {
  return (lang === "zh-CN" ? "新互动 · " : "New · ") + phrase(lang, id);
}

const notes: Pair[] = [
  ["忙完这一小段，就和我一起伸个懒腰吧。", "When you finish this bit, let’s stretch together."],
  ["兔兔留了半块饼干，说是特意给你的。", "Bunny saved half a biscuit just for you."],
  ["今天的风很轻，正好翻到喜欢的那一页。", "A soft breeze turned the book to my favourite page."],
  ["我在这一页夹了朵小花。下次再一起看呀。", "I pressed a flower here. Let’s find it next time."],
  ["我数了三颗星星，最亮的那颗归你。", "I counted three stars. The brightest one is yours."]
];

export function storyText(lang: ResolvedLanguage, story: Story): string {
  if (story.cancelled) return phrase(lang, "finished");
  if (story.response !== null) return phrase(lang, `${story.id}Yes`);
  if (story.opened) return "“" + notes[(story.message ?? 0) % notes.length][lang === "zh-CN" ? 0 : 1] + "”";
  return phrase(lang, `${story.id}Ask`);
}
