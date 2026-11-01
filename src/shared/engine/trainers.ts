import type { AttributeKey, Gender, NewPlayer, Ratings } from '../types'
import { ARCHETYPES, archetype, type ArchetypeKey } from './generate'
import { clampRating } from './ratings'
import { seeded } from './rng'
import type { RNG } from './simulate'

/**
 * The league's stock roster: one player for every trainer sprite on Pokémon Showdown
 * (play.pokemonshowdown.com/sprites/trainers) whose file name has no hyphen. Hyphenated files
 * are alternate outfits and generations of a trainer already here ("cynthia-gen4",
 * "red-masters"), so leaving them out is what keeps each character to a single player. A few
 * un-hyphenated files are duplicates too and are left out by hand — see EXCLUDED.
 *
 * Every rating is seeded from the sprite key, so the same trainer always arrives with the same
 * ratings, on every machine, however many times the roster is added.
 */

/** How good a trainer starts out. Stars are the league's all-stars — about 4% of the roster. */
export type TrainerTier = 'star' | 'notable' | 'named' | 'class'

export interface TrainerEntry {
  /** The sprite's file name, without ".png". */
  sprite: string
  name: string
  gender: Gender
  tier: TrainerTier
  /** A specialty that suits the character. Left out, one is drawn at random. */
  archetype?: ArchetypeKey
}

export const SPRITE_BASE_URL = 'https://play.pokemonshowdown.com/sprites/trainers/'

export function spriteUrl(sprite: string): string {
  return `${SPRITE_BASE_URL}${sprite}.png`
}

/**
 * Un-hyphenated sprites that would still dupe a character, or that aren't one:
 * numbered alternates, alter egos of trainers already on the roster, and the "?" placeholder.
 */
export const EXCLUDED = [
  'aetherfoundation2', // alternate of aetherfoundation
  'laventon2',
  'toddsnap2',
  'touristf2',
  'brycenman', // Brycen's movie persona
  'theroyal', // Kukui, masked
  'unknown', // placeholder silhouette
  'unknownf'
]

const TIER: Record<string, TrainerTier> = { S: 'star', A: 'notable', B: 'named', C: 'class' }

const ARCH: Record<string, ArchetypeKey> = {
  sl: 'slugger',
  co: 'contact',
  sp: 'speedster',
  de: 'defender',
  ac: 'ace',
  ba: 'balanced'
}

/*
 * sprite | display name | gender | tier (S star, A notable, B named, C trainer class) | specialty
 * Specialty codes: sl slugger, co contact, sp speedster, de defender, ac ace, ba balanced.
 */
const TABLE = `
aaron|Aaron|M|A
aarune|Aarune|M|B
acerola|Acerola|F|A
acetrainer|Ace Trainer|M|C
acetrainercouple|Ace Trainer Couple|X|C
acetrainerf|Ace Trainer ♀|F|C
acetrainersnow|Snow Ace Trainer|M|C
acetrainersnowf|Snow Ace Trainer ♀|F|C
adaman|Adaman|M|A
aetheremployee|Aether Employee|M|C
aetheremployeef|Aether Employee ♀|F|C
aetherfoundation|Aether Foundation Staff|M|C
aetherfoundationf|Aether Foundation Staff ♀|F|C
akari|Akari|F|A
alain|Alain|M|A|sl
alder|Alder|M|S|sl
allister|Allister|M|A
amarys|Amarys|F|A
anabel|Anabel|F|A|ac
ansha|Ansha|F|B
anthe|Anthe|F|B
anthea|Anthea|F|B
anvin|Anvin|M|B
aquagrunt|Aqua Grunt|M|C
aquagruntf|Aqua Grunt ♀|F|C
aquasuit|Aqua Suit Diver|F|C
archer|Archer|M|A
arezu|Arezu|F|B
argenta|Argenta|F|B
ariana|Ariana|F|A
arlo|Arlo|M|B
aromalady|Aroma Lady|F|C
artist|Artist|M|C
ash|Ash|M|S|sp
atticus|Atticus|M|B
avery|Avery|M|B
az|AZ|M|A|sl
backers|Backer|M|C
backersf|Backer ♀|F|C
backpacker|Backpacker|M|C
backpackerf|Backpacker ♀|F|C
baker|Baker|F|C
ballguy|Ball Guy|M|B
baoba|Baoba|M|B
barry|Barry|M|A|sp
battlegirl|Battle Girl|F|C|sl
bea|Bea|F|A|sl
beauty|Beauty|F|C
becca|Becca|F|B
bede|Bede|M|A
bellelba|Bellelba|M|B
bellepa|Bellepa|F|B
bellhop|Bellhop|M|C
bellis|Bellis|F|B
benga|Benga|M|A
beni|Beni|M|B
bertha|Bertha|F|A|de
bianca|Bianca|F|A
biker|Biker|M|C|sl
bill|Bill|M|B
birch|Birch|M|B
birdkeeper|Bird Keeper|M|C
blackbelt|Black Belt|M|C|sl
blaine|Blaine|M|A|ac
blanche|Blanche|X|A
blue|Blue|M|S|sl
boarder|Boarder|M|C|sp
brandon|Brandon|M|A
brassius|Brassius|M|A
brawly|Brawly|M|A|sl
brendan|Brendan|M|A
briar|Briar|F|A
brigette|Brigette|F|B
brock|Brock|M|A|de
bruno|Bruno|M|A|sl
brycen|Brycen|M|A
bryony|Bryony|F|B
buck|Buck|M|A
bugcatcher|Bug Catcher|M|C
bugsy|Bugsy|M|A|co
burgh|Burgh|M|A
burglar|Burglar|M|C|sp
burnet|Burnet|F|B
butler|Butler|M|C
byron|Byron|M|A|sl
cabbie|Cabbie|M|C
cafemaster|Café Master|M|C
caitlin|Caitlin|F|A|ac
calaba|Calaba|F|B
calem|Calem|M|A
cameraman|Cameraman|M|C
camper|Camper|M|C
canari|Canari|F|B
candela|Candela|F|A
candice|Candice|F|A
caraliss|Caraliss|F|B
caretaker|Caretaker|F|C
carmine|Carmine|F|A
cedricjuniper|Cedric Juniper|M|B
celio|Celio|M|B
charm|Charm|F|B
charon|Charon|M|A
chase|Chase|M|A
chef|Chef|M|C
cheren|Cheren|M|A|co
cheryl|Cheryl|F|B
chili|Chili|M|A
choy|Choy|M|B
christoph|Christoph|M|B
chuck|Chuck|M|A|sl
cilan|Cilan|M|A
clair|Clair|F|A
clay|Clay|M|A|sl
clemont|Clemont|M|A
clerk|Clerk|M|C
clerkf|Clerk ♀|F|C
cliff|Cliff|M|B
clover|Clover|F|B
clown|Clown|M|C
cogita|Cogita|F|A
coin|Coin|X|B
collector|Collector|M|C
colress|Colress|M|A
colza|Colza|F|B
concordia|Concordia|F|B
cook|Cook|M|C
corbeau|Corbeau|M|A
courier|Courier|F|C|sp
courtney|Courtney|F|A
cowgirl|Cowgirl|F|C
crasherwake|Crasher Wake|M|A|sl
cress|Cress|M|A
crispin|Crispin|M|A
curtis|Curtis|M|B
cyclist|Cyclist|M|C|sp
cyclistf|Cyclist ♀|F|C|sp
cyllene|Cyllene|F|B
cynthia|Cynthia|F|S|ac
cyrano|Cyrano|M|B
cyrus|Cyrus|M|S|ba
dagero|Dagero|M|B
dahlia|Dahlia|F|A
daisy|Daisy|F|B
dana|Dana|F|B
dancer|Dancer|M|C|sp
darach|Darach|M|B
dawn|Dawn|F|A
delinquent|Delinquent|F|C
dendra|Dendra|F|A|sl
depotagent|Depot Agent|M|C
dexio|Dexio|M|B
diamondclanmember|Diamond Clan Member|M|C
diantha|Diantha|F|S|ac
doctor|Doctor|M|C
doubleteam|Double Team|X|C
dragontamer|Dragon Tamer|M|C
drasna|Drasna|F|A
drayden|Drayden|M|A
drayton|Drayton|M|A
dulse|Dulse|M|B
elaine|Elaine|F|A
elesa|Elesa|F|A|sp
elio|Elio|M|A
elm|Elm|M|B
emma|Emma|F|B
emmet|Emmet|M|A
eri|Eri|F|A|sl
erika|Erika|F|A
essentia|Essentia|F|B|sp
ethan|Ethan|M|A
eusine|Eusine|M|B
evelyn|Evelyn|F|B
faba|Faba|M|B
fairytalegirl|Fairy Tale Girl|F|C
falkner|Falkner|M|A
fantina|Fantina|F|A
fennel|Fennel|F|B
firebreather|Firebreather|M|C
firefighter|Firefighter|M|C|sl
fisherman|Fisherman|M|C
flannery|Flannery|F|A
flaregrunt|Flare Grunt|M|C
flaregruntf|Flare Grunt ♀|F|C
flint|Flint|M|A
freediver|Freediver|M|C
gaeric|Gaeric|M|A
galacticgrunt|Galactic Grunt|M|C
galacticgruntf|Galactic Grunt ♀|F|C
gambler|Gambler|M|C
garcon|Garçon|M|C
gardener|Gardener|F|C
gardenia|Gardenia|F|A
geeta|Geeta|F|S|ba
gentleman|Gentleman|M|C
ghetsis|Ghetsis|M|A
giacomo|Giacomo|M|A
ginter|Ginter|M|B
giovanni|Giovanni|M|S|sl
glacia|Glacia|F|A|ac
gladion|Gladion|M|S|sp
gloria|Gloria|F|A
golfer|Golfer|M|C|co
gordie|Gordie|M|A
grace|Grace|F|B
grant|Grant|M|A|de
green|Green|F|A
greta|Greta|F|A
grimsley|Grimsley|M|A
grisham|Grisham|M|B
grusha|Grusha|M|A
guitarist|Guitarist|M|C
gurkinn|Gurkinn|M|B
guzma|Guzma|M|A|sl
gwynn|Gwynn|F|B
hala|Hala|M|A|sl
hapu|Hapu|F|A
harlequin|Harlequin|M|C
harmony|Harmony|F|B
hassel|Hassel|M|A
hau|Hau|M|A
hayley|Hayley|F|B
heath|Heath|M|B
hiker|Hiker|M|C|sl
hilbert|Hilbert|M|A
hilda|Hilda|F|A
hooligans|Hooligans|M|C
hoopster|Hoopster|M|C|sp
hop|Hop|M|A
hugh|Hugh|M|A
hyde|Hyde|F|B
idol|Idol|F|C
ilima|Ilima|M|A|co
infielder|Infielder|M|C|de
ingo|Ingo|M|A
interviewers|Interviewers|X|C
iono|Iono|F|A
irida|Irida|F|A
iris|Iris|F|S|sp
iscan|Iscan|M|B
ivor|Ivor|M|B
jacinthe|Jacinthe|F|B
jacq|Jacq|M|B
jamie|Jamie|F|B
janine|Janine|F|A|sp
janitor|Janitor|M|C
jasmine|Jasmine|F|A|de
jogger|Jogger|M|C|sp
johanna|Johanna|F|B
juan|Juan|M|A
juggler|Juggler|M|C
juniper|Juniper|F|B
jupiter|Jupiter|F|A
kabu|Kabu|M|A|ac
kahili|Kahili|F|A|co
kamado|Kamado|M|A
karen|Karen|F|S|ac
katy|Katy|F|A
kiawe|Kiawe|M|A
kieran|Kieran|M|S|ba
kimonogirl|Kimono Girl|F|C
klara|Klara|F|A
kofu|Kofu|M|A
koga|Koga|M|A|sp
korrina|Korrina|F|A|sp
kris|Kris|F|A
kukui|Kukui|M|S|de
kurt|Kurt|M|B
lacey|Lacey|F|A
lady|Lady|F|C
lana|Lana|F|A
lance|Lance|M|S|ba
lanette|Lanette|F|B
larry|Larry|M|A
lass|Lass|F|C
laventon|Laventon|M|B
leaguestaff|League Staff|M|C
leaguestafff|League Staff ♀|F|C
lebanne|Lebanne|F|B
lenora|Lenora|F|A
leon|Leon|M|S|sl
li|Li|F|B
lian|Lian|M|B
lida|Lida|F|B
liko|Liko|F|A
lillie|Lillie|F|A
linebacker|Linebacker|M|C|sl
lisia|Lisia|F|B
liza|Liza|F|A
ltsurge|Lt. Surge|M|A|sl
lucas|Lucas|M|A
lucian|Lucian|M|A|co
lucy|Lucy|F|A
lusamine|Lusamine|F|A
lyra|Lyra|F|A
lysandre|Lysandre|M|A
mable|Mable|F|B
madame|Madame|F|C
magmagrunt|Magma Grunt|M|C
magmagruntf|Magma Grunt ♀|F|C
magmasuit|Magma Suit Diver|M|C
magnolia|Magnolia|F|B
magnus|Magnus|M|B
mai|Mai|F|B
maid|Maid|F|C
mallow|Mallow|F|A
malva|Malva|F|A
marley|Marley|F|B
marlon|Marlon|M|A
marnie|Marnie|F|A
mars|Mars|F|A
marshal|Marshal|M|A|sl
mateo|Mateo|M|B
matt|Matt|M|A
may|May|F|A
maylene|Maylene|F|A|sl
medium|Medium|F|C
mela|Mela|F|A
melli|Melli|M|B
melony|Melony|F|A
milo|Milo|M|A
mina|Mina|F|A
mira|Mira|F|B
miriam|Miriam|F|B
mirror|Mirror|X|B
misty|Misty|F|A
mohn|Mohn|M|B
molayne|Molayne|M|A
morgan|Morgan|M|B
morty|Morty|M|A
mrbriney|Mr. Briney|M|B
mrstone|Mr. Stone|M|B
musician|Musician|M|C
mustard|Mustard|M|A|sl
n|N|M|S|co
nancy|Nancy|F|B
nanu|Nanu|M|A
nate|Nate|M|A
naveen|Naveen|M|B
neroli|Neroli|F|B
nessa|Nessa|F|A
ninjaboy|Ninja Boy|M|C|sp
nita|Nita|F|B
noland|Noland|M|A
norman|Norman|M|A
nurse|Nurse|F|C
nurseryaide|Nursery Aide|F|C
oak|Oak|M|B
officeworker|Office Worker|M|C
officeworkerf|Office Worker ♀|F|C
ogreclan|Ogre Clan Member|M|C
oleana|Oleana|F|A
olivia|Olivia|F|A
olympia|Olympia|F|A
opal|Opal|F|A
ortega|Ortega|M|A
owner|Owner|M|C
palina|Palina|F|B
palmer|Palmer|M|A
parasollady|Parasol Lady|F|C
paxton|Paxton|M|B
pearlclanmember|Pearl Clan Member|M|C
penny|Penny|F|A
peonia|Peonia|F|B
peony|Peony|M|A|sl
perrin|Perrin|F|B
pesselle|Pesselle|F|B
petrel|Petrel|M|A
phil|Phil|M|B
phillipe|Phillipe|M|B
phyco|Phyco|M|B
picnicker|Picnicker|F|C
piers|Piers|M|A
pilot|Pilot|M|C
plasmagrunt|Plasma Grunt|M|C
plasmagruntf|Plasma Grunt ♀|F|C
plumeria|Plumeria|F|A
pokefan|Poké Fan|M|C
pokefanf|Poké Fan ♀|F|C
pokekid|Poké Kid|F|C
pokemaniac|Poké Maniac|M|C
pokemonbreeder|Pokémon Breeder|M|C
pokemonbreederf|Pokémon Breeder ♀|F|C
pokemoncenterlady|Pokémon Center Lady|F|C
pokemonranger|Pokémon Ranger|M|C
pokemonrangerf|Pokémon Ranger ♀|F|C
policeman|Policeman|M|C
poppy|Poppy|F|A
postman|Postman|M|C
preschooler|Preschooler|M|C
preschoolerf|Preschooler ♀|F|C
preschoolers|Preschoolers|X|C
proton|Proton|M|A
pryce|Pryce|M|A|ac
psychic|Psychic|M|C
psychicf|Psychic ♀|F|C
punkgirl|Punk Girl|F|C
punkguy|Punk Guy|M|C
raifort|Raifort|F|B
raihan|Raihan|M|S|sl
railstaff|Rail Staff|M|C
rainbowrocketgrunt|Rainbow Rocket Grunt|M|C
rainbowrocketgruntf|Rainbow Rocket Grunt ♀|F|C
ramos|Ramos|M|A
rancher|Rancher|M|C
red|Red|M|S|ac
rei|Rei|M|A
reporter|Reporter|F|C
rhi|Rhi|F|B
richboy|Rich Boy|M|C
rika|Rika|F|A
riley|Riley|M|A
risingstar|Rising Star|M|C
risingstarf|Rising Star ♀|F|C
rita|Rita|F|B
river|River|F|B
roark|Roark|M|A|sl
rocketgrunt|Rocket Grunt|M|C
rocketgruntf|Rocket Grunt ♀|F|C
rollerskater|Roller Skater|M|C|sp
rollerskaterf|Roller Skater ♀|F|C|sp
rood|Rood|M|B
rosa|Rosa|F|A
rose|Rose|M|A
roughneck|Roughneck|M|C|sl
rowan|Rowan|M|B
roxanne|Roxanne|F|A|co
roxie|Roxie|F|A
roy|Roy|M|A
ruffian|Ruffian|M|C
ruinmaniac|Ruin Maniac|M|C
rye|Rye|M|B
ryme|Ryme|F|A
ryuki|Ryuki|M|A
sabi|Sabi|F|B
sabrina|Sabrina|F|A|ac
sada|Sada|F|A
sage|Sage|M|C
saguaro|Saguaro|M|A
sailor|Sailor|M|C|sl
salvatore|Salvatore|M|A
samsonoak|Samson Oak|M|B
sanqua|Sanqua|F|B
saturn|Saturn|M|A
sbcmember|SBC Member|M|C
schoolboy|School Boy|M|C
schoolgirl|School Girl|F|C
schoolkid|School Kid|M|C
schoolkidf|School Kid ♀|F|C
scientist|Scientist|M|C
scientistf|Scientist ♀|F|C
scott|Scott|M|B
scubadiver|Scuba Diver|M|C
securitycorps|Security Corps|M|C
securitycorpsf|Security Corps ♀|F|C
selene|Selene|F|A
serena|Serena|F|A
shadowtriad|Shadow Triad|M|B|sp
shauna|Shauna|F|B
shauntal|Shauntal|F|A
shelly|Shelly|F|A
shielbert|Shielbert|M|B
sidney|Sidney|M|A
siebold|Siebold|M|A
sierra|Sierra|F|B
sightseer|Sightseer|M|C
sightseerf|Sightseer ♀|F|C
silver|Silver|M|S|sp
sina|Sina|F|B
sisandbro|Sis and Bro|X|C
skier|Skier|M|C|sp
skierf|Skier ♀|F|C|sp
skullgrunt|Skull Grunt|M|C
skullgruntf|Skull Grunt ♀|F|C
skyla|Skyla|F|A
skytrainer|Sky Trainer|M|C
skytrainerf|Sky Trainer ♀|F|C
smasher|Smasher|F|C|co
soliera|Soliera|F|B
sonia|Sonia|F|B
sophocles|Sophocles|M|A
sordward|Sordward|M|B
spark|Spark|M|A|sp
spenser|Spenser|M|A
steven|Steven|M|S|de
streetthug|Street Thug|M|C
striker|Striker|M|C|sp
supernerd|Super Nerd|M|C
surfer|Surfer|M|C
swimmer|Swimmer|M|C|sp
swimmerf|Swimmer ♀|F|C|sp
sycamore|Sycamore|M|B
tabitha|Tabitha|M|A
taohua|Taohua|F|B
tarragon|Tarragon|M|B
tate|Tate|M|A
taunie|Taunie|F|A
teacher|Teacher|F|C
teammates|Teammates|X|C
teamrocket|Team Rocket|X|B
thorton|Thorton|M|A
tierno|Tierno|M|B
toddsnap|Todd Snap|M|B
tourist|Tourist|M|C
touristf|Tourist ♀|F|C
trace|Trace|M|A
trevor|Trevor|M|B
trialguide|Trial Guide|M|C
trialguidef|Trial Guide ♀|F|C
tuber|Tuber|M|C
tuberf|Tuber ♀|F|C
tucker|Tucker|M|A
tuli|Tuli|F|B
tulip|Tulip|F|A
turo|Turo|M|A
twins|Twins|F|C
tyme|Tyme|F|A
ultraforestkartenvoy|Ultra Forest Kartenvoy|M|C
urbain|Urbain|M|B
valerie|Valerie|F|A
vessa|Vessa|F|B
veteran|Veteran|M|C
veteranf|Veteran ♀|F|C
victor|Victor|M|A
vince|Vince|M|B
viola|Viola|F|A
volkner|Volkner|M|A
volo|Volo|M|S|ac
waiter|Waiter|M|C
waitress|Waitress|F|C
wallace|Wallace|M|S|de
wally|Wally|M|A
wattson|Wattson|M|A
whitney|Whitney|F|A|sl
wicke|Wicke|F|B
wikstrom|Wikstrom|M|A|de
will|Will|M|A
willem|Willem|M|B
willow|Willow|M|A
winona|Winona|F|A
worker|Worker|M|C
workerice|Ice Worker|M|C
wulfric|Wulfric|M|A|sl
xerosic|Xerosic|M|B
yancy|Yancy|F|B
yellgrunt|Yell Grunt|M|C
yellgruntf|Yell Grunt ♀|F|C
yellow|Yellow|F|A
youngathlete|Young Athlete|M|C|sp
youngathletef|Young Athlete ♀|F|C|sp
youngcouple|Young Couple|X|C
youngn|Young'n|M|C
youngster|Youngster|M|C
zinnia|Zinnia|F|A
zinzolin|Zinzolin|M|B
zisu|Zisu|F|A
zossie|Zossie|F|B
`

export const TRAINERS: TrainerEntry[] = TABLE.trim()
  .split('\n')
  .map((line) => {
    const [sprite, name, gender, tier, arch] = line.trim().split('|')
    return {
      sprite,
      name,
      gender: gender as Gender,
      tier: TIER[tier],
      ...(arch ? { archetype: ARCH[arch] } : {})
    }
  })

/**
 * Where each tier's ratings are rolled, before the specialty bends them. Everyone below the
 * stars rolls twice and keeps the average, so most of the league sits near the middle of its
 * band and only a few reach the edges — a spread, rather than a flat smear.
 *
 * The bands are what make the stars stars: they roll above where anyone else can reach.
 */
export const TIER_BANDS: Record<TrainerTier, { lo: number; hi: number; bell: boolean }> = {
  star: { lo: 11, hi: 14, bell: false },
  notable: { lo: 6, hi: 12, bell: true },
  named: { lo: 4, hi: 11, bell: true },
  class: { lo: 3, hi: 11, bell: true }
}

/** Changing this re-rolls every trainer in the league. */
const LEAGUE_SALT = 0x5eed_ba11

/** FNV-1a: a small, stable string hash, so a sprite key becomes the same seed everywhere. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function intBetween(rng: RNG, lo: number, hi: number): number {
  return Math.floor(rng() * (hi - lo + 1)) + lo
}

/** A trainer as a player record, ready to insert. Deterministic: same trainer, same ratings. */
export function trainerPlayer(t: TrainerEntry): NewPlayer {
  const rng = seeded((hashKey(t.sprite) ^ LEAGUE_SALT) >>> 0)
  const kind = t.archetype ?? ARCHETYPES[Math.floor(rng() * ARCHETYPES.length)].key
  const { bias } = archetype(kind)
  const band = TIER_BANDS[t.tier]

  const roll = (key: AttributeKey): number => {
    const base = band.bell
      ? Math.round((intBetween(rng, band.lo, band.hi) + intBetween(rng, band.lo, band.hi)) / 2)
      : intBetween(rng, band.lo, band.hi)
    return clampRating(base + (bias[key] ?? 0))
  }

  const ratings: Ratings = {
    contact: roll('contact'),
    power: roll('power'),
    eye: roll('eye'),
    speed: roll('speed'),
    fielding: roll('fielding'),
    arm: roll('arm'),
    control: roll('control'),
    velocity: roll('velocity')
  }

  return { name: t.name, gender: t.gender, sprite: t.sprite, ...ratings }
}

export function trainerPlayers(): NewPlayer[] {
  return TRAINERS.map(trainerPlayer)
}
