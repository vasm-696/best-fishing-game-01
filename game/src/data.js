// Stillwater Ledger — data tables: spots, species, baits, gear, quests.
// Everything the simulation needs to know about the lake lives here so the
// engine in main.js stays about behaviour, not balance numbers.

export const RARITY = [
  { name: 'Common',    color: '#b8c4c9', stars: 1 },
  { name: 'Uncommon',  color: '#7fd08a', stars: 2 },
  { name: 'Rare',      color: '#5db4e8', stars: 3 },
  { name: 'Epic',      color: '#c792ea', stars: 4 },
  { name: 'Legendary', color: '#ffc857', stars: 5 },
];

// time: preferred phase 0 dawn, 1 day, 2 dusk, 3 night, -1 any.
// bait: preferred bait index, -1 any. fight: stamina/pull profile 0..1.
export const SPECIES = [
  // Willow Pond
  { id:'minnow',   name:'Pond Minnow',      spot:0, rarity:0, kg:[0.05,0.3],  price:3,   body:'#9fb6ad', fin:'#6e8a7f', time:-1, bait:0, fight:0.08, blurb:'A silver flicker. Every legend starts somewhere.' },
  { id:'perch',    name:'Striped Perch',    spot:0, rarity:0, kg:[0.2,0.9],   price:7,   body:'#7fae6d', fin:'#47663c', time:1,  bait:0, fight:0.18, blurb:'Bold stripes, bolder appetite.' },
  { id:'sunfish',  name:'Ember Sunfish',    spot:0, rarity:1, kg:[0.15,0.6],  price:14,  body:'#e8945a', fin:'#b35c2e', time:0,  bait:1, fight:0.22, blurb:'It carries a little sunset on its flank.' },
  { id:'catfish',  name:'Mud Catfish',      spot:0, rarity:1, kg:[0.8,3.2],   price:22,  body:'#6b7c8c', fin:'#45525f', time:3,  bait:0, fight:0.38, blurb:'Whiskers first, questions later.' },
  { id:'koi',      name:'Paper Koi',        spot:0, rarity:3, kg:[0.6,2.0],   price:120, body:'#f2ede2', fin:'#d9553f', time:2,  bait:2, fight:0.45, blurb:'White as a letter nobody sent.' },
  // Heron River
  { id:'dace',     name:'River Dace',       spot:1, rarity:0, kg:[0.1,0.5],   price:6,   body:'#a8bfc4', fin:'#718e94', time:-1, bait:0, fight:0.15, blurb:'Quick as the current that raised it.' },
  { id:'trout',    name:'Speckled Trout',   spot:1, rarity:1, kg:[0.4,1.8],   price:26,  body:'#8fae7a', fin:'#c46a4a', time:0,  bait:1, fight:0.42, blurb:'A constellation you can hold.' },
  { id:'grayling', name:'Sail Grayling',    spot:1, rarity:2, kg:[0.5,1.6],   price:55,  body:'#7d9bbd', fin:'#4a6d94', time:1,  bait:2, fight:0.5,  blurb:'Its dorsal fin is a flag for clean water.' },
  { id:'pike',     name:'Reed Pike',        spot:1, rarity:2, kg:[1.5,6.0],   price:80,  body:'#5f7d4f', fin:'#3c5231', time:2,  bait:3, fight:0.68, blurb:'An ambush with teeth.' },
  // Mirror Lake
  { id:'bream',    name:'Copper Bream',     spot:2, rarity:0, kg:[0.3,1.4],   price:12,  body:'#c29a5e', fin:'#8a6a3c', time:-1, bait:0, fight:0.25, blurb:'Deep-bodied and unhurried.' },
  { id:'bass',     name:'Largemouth Bass',  spot:2, rarity:1, kg:[0.8,4.0],   price:38,  body:'#6d9159', fin:'#425c34', time:2,  bait:3, fight:0.58, blurb:'It jumps like it means it.' },
  { id:'zander',   name:'Glass Zander',     spot:2, rarity:2, kg:[1.0,5.0],   price:95,  body:'#93a8a0', fin:'#5c7268', time:3,  bait:3, fight:0.66, blurb:'Eyes like frosted windows.' },
  { id:'sturgeon', name:'Old Sturgeon',     spot:2, rarity:3, kg:[6,28],      price:260, body:'#7a7f85', fin:'#4c5054', time:3,  bait:0, fight:0.9,  blurb:'Older than the dock. Older than the town.' },
  // Saltmarsh Coast
  { id:'mullet',   name:'Silver Mullet',    spot:3, rarity:0, kg:[0.4,2.0],   price:18,  body:'#b9c6cc', fin:'#7e939c', time:-1, bait:0, fight:0.35, blurb:'Leaps for reasons of its own.' },
  { id:'seabass',  name:'Marsh Sea Bass',   spot:3, rarity:1, kg:[0.8,4.5],   price:60,  body:'#8ba3ad', fin:'#546e7a', time:0,  bait:3, fight:0.62, blurb:'A prize the gulls gossip about.' },
  { id:'ray',      name:'Spotted Ray',      spot:3, rarity:2, kg:[2,12],      price:150, body:'#8d8577', fin:'#5d574b', time:2,  bait:0, fight:0.78, blurb:'A kite that chose the sea.' },
  { id:'tarpon',   name:'Mirror Tarpon',    spot:3, rarity:3, kg:[8,40],      price:340, body:'#c7d3d8', fin:'#8fa5ad', time:0,  bait:3, fight:0.95, blurb:'Armour made of moonlight.' },
  // The Deep Shelf
  { id:'lantern',  name:'Lanternfish',      spot:4, rarity:1, kg:[0.1,0.4],   price:45,  body:'#4a5f7d', fin:'#2e3e55', time:3,  bait:2, fight:0.3,  blurb:'It brings its own light to the dark.' },
  { id:'opah',     name:'Ember Opah',       spot:4, rarity:2, kg:[10,45],     price:320, body:'#c96f4a', fin:'#8f4526', time:-1, bait:3, fight:0.88, blurb:'Warm-blooded, round as a harvest moon.' },
  { id:'oarfish',   name:'Ribbon Oarfish',   spot:4, rarity:4, kg:[20,90],     price:900, body:'#d8dee2', fin:'#c9453f', time:3,  bait:2, fight:1.0,  blurb:'The sea serpent, politely misidentified.' },
  { id:'levi',     name:'The Ledger Leviathan', spot:4, rarity:4, kg:[60,220], price:2500, body:'#3d5a66', fin:'#ffc857', time:3, bait:2, fight:1.0, blurb:'Every page of the ledger was leading here.' },
];

export const SPOTS = [
  { name:'Willow Pond',    unlock:0,    sky:['#f7c98b','#fdeed3'], hill:'#7d9b76', hill2:'#5c7f5e', water:['#5fa8a0','#2f6f6e'], dock:'#8a6a4a', desc:'Calm water, forgiving fish.' },
  { name:'Heron River',    unlock:150,  sky:['#a8d4f0','#e8f6fd'], hill:'#6d9470', hill2:'#4c7355', water:['#5b9ec4','#2c6488'], dock:'#7d5f42', desc:'Current, trout, and sudden pike.' },
  { name:'Mirror Lake',    unlock:500,  sky:['#f2a56b','#fde3c8'], hill:'#7a7f9b', hill2:'#565d7d', water:['#6d8fc0','#35507e'], dock:'#6e563e', desc:'Big water. Bigger shadows.' },
  { name:'Saltmarsh Coast',unlock:1400, sky:['#f7d08a','#fff3d6'], hill:'#9aa06d', hill2:'#767c4f', water:['#4fb3a9','#1f6f74'], dock:'#8a6a4a', desc:'Tide pools and silver leapers.' },
  { name:'The Deep Shelf', unlock:3500, sky:['#2c3e63','#7d6a9b'], hill:'#33415e', hill2:'#232f47', water:['#2c5a7d','#12283f'], dock:'#5d4a36', desc:'Where the lanternfish keep watch.' },
];

export const BAITS = [
  { name:'Worm',        desc:'Honest. Everything nibbles.' },
  { name:'Cricket',     desc:'Surface feeders love it.' },
  { name:'Glow Grub',   desc:'Rare fish notice the light.' },
  { name:'Silver Spoon',desc:'Predators strike on flash.' },
];

// Gear tracks: each tier list is [name, cost, effect value].
export const GEAR = [
  { key:'rod',  label:'Rod',  tiers:[['Bamboo Pole',0,0],['Cork Grip Rod',120,1],['Carbon Rod',450,2],['Tournament Rod',1300,3],['Masterwork Rod',3200,4]],
    desc:'Longer casts, wider sweet spot.' },
  { key:'reel', label:'Reel', tiers:[['Wooden Reel',0,0],['Brass Reel',150,1],['Ball-Bearing Reel',550,2],['Dragmaster Reel',1500,3],['Whisper Reel',3600,4]],
    desc:'Reels faster, drains stamina quicker.' },
  { key:'line', label:'Line', tiers:[['Twine',0,0],['Nylon Line',100,1],['Braided Line',400,2],['Fluoro Leader',1100,3],['Titanium Thread',2800,4]],
    desc:'Forgives tension spikes before snapping.' },
  { key:'luck', label:'Charm',tiers:[['Pebble',0,0],['Lucky Hook',200,1],['Heron Feather',700,2],['Moonstone Charm',1800,3],['Leviathan Scale',4200,4]],
    desc:'Rarer fish, faster bites.' },
];

export const QUESTS = [
  { id:'q1', text:'Catch 5 fish today',        goal:5,   reward:40,  kind:'catch' },
  { id:'q2', text:'Earn 150 coins today',      goal:150, reward:60,  kind:'earn' },
  { id:'q3', text:'Land a Rare-or-better fish',goal:1,   reward:120, kind:'rare' },
  { id:'q4', text:'Catch 12 fish today',       goal:12,  reward:150, kind:'catch' },
  { id:'q5', text:'Earn 600 coins today',      goal:600, reward:250, kind:'earn' },
];

export const WEATHERS = [
  { name:'Clear',  bite:1.0,  icon:'☀' },
  { name:'Breeze', bite:1.1,  icon:'≋' },
  { name:'Overcast',bite:1.2, icon:'☁' },
  { name:'Rain',   bite:1.45, icon:'☂' },
];

export function phaseOf(hour) {
  if (hour < 8) return 0;        // dawn
  if (hour < 17) return 1;       // day
  if (hour < 20) return 2;       // dusk
  return 3;                      // night
}
export const PHASE_NAMES = ['Dawn', 'Day', 'Dusk', 'Night'];
