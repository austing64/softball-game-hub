import type { TeamElement } from '../types'
import { hashKey } from './trainers'

/**
 * Team identity: every team flies a Pokémon and plays as one of the eighteen Pokémon types —
 * its element. The element colours the team's badge and drives every particle effect the
 * autoplay broadcast throws for that team.
 *
 * Images come from Pokémon Showdown's sprite server, the same host the trainer portraits use,
 * so the renderer's Content-Security-Policy already allows them.
 */

export const ELEMENTS: readonly TeamElement[] = [
  'normal',
  'fire',
  'water',
  'grass',
  'electric',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy'
]

export interface ElementInfo {
  label: string
  /** The type's canonical colour, used for badges and as the team colour. */
  color: string
  /** A second tone for gradients and particle palettes. */
  accent: string
}

export const ELEMENT_INFO: Record<TeamElement, ElementInfo> = {
  normal: { label: 'Normal', color: '#A8A77A', accent: '#E8E4D0' },
  fire: { label: 'Fire', color: '#EE8130', accent: '#FFD23F' },
  water: { label: 'Water', color: '#6390F0', accent: '#A8E0FF' },
  grass: { label: 'Grass', color: '#7AC74C', accent: '#C8F08F' },
  electric: { label: 'Electric', color: '#F7D02C', accent: '#FFFBE0' },
  ice: { label: 'Ice', color: '#96D9D6', accent: '#F0FFFF' },
  fighting: { label: 'Fighting', color: '#C22E28', accent: '#FF8A65' },
  poison: { label: 'Poison', color: '#A33EA1', accent: '#E58CF0' },
  ground: { label: 'Ground', color: '#E2BF65', accent: '#8D6E3F' },
  flying: { label: 'Flying', color: '#A98FF3', accent: '#E3DAFF' },
  psychic: { label: 'Psychic', color: '#F95587', accent: '#FFC1D9' },
  bug: { label: 'Bug', color: '#A6B91A', accent: '#E1F07A' },
  rock: { label: 'Rock', color: '#B6A136', accent: '#6E5F25' },
  ghost: { label: 'Ghost', color: '#735797', accent: '#C9B6F2' },
  dragon: { label: 'Dragon', color: '#6F35FC', accent: '#3FD8E0' },
  dark: { label: 'Dark', color: '#705746', accent: '#2B211B' },
  steel: { label: 'Steel', color: '#B7B7CE', accent: '#F4F4FF' },
  fairy: { label: 'Fairy', color: '#D685AD', accent: '#FFE3F1' }
}

export function isElement(value: unknown): value is TeamElement {
  return typeof value === 'string' && (ELEMENTS as readonly string[]).includes(value)
}

export function elementColor(element: TeamElement | null | undefined): string {
  return ELEMENT_INFO[element ?? 'normal']?.color ?? ELEMENT_INFO.normal.color
}

export interface PokemonEntry {
  /** Showdown sprite id: lowercase, letters and digits only. */
  id: string
  name: string
  types: [TeamElement] | [TeamElement, TeamElement]
}

/*
 * showdown sprite id | display name | type 1 | type 2 (optional)
 * Every species in the National Dex (1–1025), in Dex order, each followed by its Alolan, Galarian,
 * Hisuian and Paldean forms. Generated from Pokémon Showdown's pokedex.json; a form's id is the
 * sprite name Showdown serves it under (e.g. ninetales-alola).
 */
const TABLE = `
bulbasaur|Bulbasaur|grass|poison
ivysaur|Ivysaur|grass|poison
venusaur|Venusaur|grass|poison
charmander|Charmander|fire
charmeleon|Charmeleon|fire
charizard|Charizard|fire|flying
squirtle|Squirtle|water
wartortle|Wartortle|water
blastoise|Blastoise|water
caterpie|Caterpie|bug
metapod|Metapod|bug
butterfree|Butterfree|bug|flying
weedle|Weedle|bug|poison
kakuna|Kakuna|bug|poison
beedrill|Beedrill|bug|poison
pidgey|Pidgey|normal|flying
pidgeotto|Pidgeotto|normal|flying
pidgeot|Pidgeot|normal|flying
rattata|Rattata|normal
rattata-alola|Alolan Rattata|dark|normal
raticate|Raticate|normal
raticate-alola|Alolan Raticate|dark|normal
spearow|Spearow|normal|flying
fearow|Fearow|normal|flying
ekans|Ekans|poison
arbok|Arbok|poison
pikachu|Pikachu|electric
pikachu-alola|Alolan Pikachu|electric
raichu|Raichu|electric
raichu-alola|Alolan Raichu|electric|psychic
sandshrew|Sandshrew|ground
sandshrew-alola|Alolan Sandshrew|ice|steel
sandslash|Sandslash|ground
sandslash-alola|Alolan Sandslash|ice|steel
nidoranf|Nidoran ♀|poison
nidorina|Nidorina|poison
nidoqueen|Nidoqueen|poison|ground
nidoranm|Nidoran ♂|poison
nidorino|Nidorino|poison
nidoking|Nidoking|poison|ground
clefairy|Clefairy|fairy
clefable|Clefable|fairy
vulpix|Vulpix|fire
vulpix-alola|Alolan Vulpix|ice
ninetales|Ninetales|fire
ninetales-alola|Alolan Ninetales|ice|fairy
jigglypuff|Jigglypuff|normal|fairy
wigglytuff|Wigglytuff|normal|fairy
zubat|Zubat|poison|flying
golbat|Golbat|poison|flying
oddish|Oddish|grass|poison
gloom|Gloom|grass|poison
vileplume|Vileplume|grass|poison
paras|Paras|bug|grass
parasect|Parasect|bug|grass
venonat|Venonat|bug|poison
venomoth|Venomoth|bug|poison
diglett|Diglett|ground
diglett-alola|Alolan Diglett|ground|steel
dugtrio|Dugtrio|ground
dugtrio-alola|Alolan Dugtrio|ground|steel
meowth|Meowth|normal
meowth-alola|Alolan Meowth|dark
meowth-galar|Galarian Meowth|steel
persian|Persian|normal
persian-alola|Alolan Persian|dark
psyduck|Psyduck|water
golduck|Golduck|water
mankey|Mankey|fighting
primeape|Primeape|fighting
growlithe|Growlithe|fire
growlithe-hisui|Hisuian Growlithe|fire|rock
arcanine|Arcanine|fire
arcanine-hisui|Hisuian Arcanine|fire|rock
poliwag|Poliwag|water
poliwhirl|Poliwhirl|water
poliwrath|Poliwrath|water|fighting
abra|Abra|psychic
kadabra|Kadabra|psychic
alakazam|Alakazam|psychic
machop|Machop|fighting
machoke|Machoke|fighting
machamp|Machamp|fighting
bellsprout|Bellsprout|grass|poison
weepinbell|Weepinbell|grass|poison
victreebel|Victreebel|grass|poison
tentacool|Tentacool|water|poison
tentacruel|Tentacruel|water|poison
geodude|Geodude|rock|ground
geodude-alola|Alolan Geodude|rock|electric
graveler|Graveler|rock|ground
graveler-alola|Alolan Graveler|rock|electric
golem|Golem|rock|ground
golem-alola|Alolan Golem|rock|electric
ponyta|Ponyta|fire
ponyta-galar|Galarian Ponyta|psychic
rapidash|Rapidash|fire
rapidash-galar|Galarian Rapidash|psychic|fairy
slowpoke|Slowpoke|water|psychic
slowpoke-galar|Galarian Slowpoke|psychic
slowbro|Slowbro|water|psychic
slowbro-galar|Galarian Slowbro|poison|psychic
magnemite|Magnemite|electric|steel
magneton|Magneton|electric|steel
farfetchd|Farfetch’d|normal|flying
farfetchd-galar|Galarian Farfetch’d|fighting
doduo|Doduo|normal|flying
dodrio|Dodrio|normal|flying
seel|Seel|water
dewgong|Dewgong|water|ice
grimer|Grimer|poison
grimer-alola|Alolan Grimer|poison|dark
muk|Muk|poison
muk-alola|Alolan Muk|poison|dark
shellder|Shellder|water
cloyster|Cloyster|water|ice
gastly|Gastly|ghost|poison
haunter|Haunter|ghost|poison
gengar|Gengar|ghost|poison
onix|Onix|rock|ground
drowzee|Drowzee|psychic
hypno|Hypno|psychic
krabby|Krabby|water
kingler|Kingler|water
voltorb|Voltorb|electric
voltorb-hisui|Hisuian Voltorb|electric|grass
electrode|Electrode|electric
electrode-hisui|Hisuian Electrode|electric|grass
exeggcute|Exeggcute|grass|psychic
exeggutor|Exeggutor|grass|psychic
exeggutor-alola|Alolan Exeggutor|grass|dragon
cubone|Cubone|ground
marowak|Marowak|ground
marowak-alola|Alolan Marowak|fire|ghost
hitmonlee|Hitmonlee|fighting
hitmonchan|Hitmonchan|fighting
lickitung|Lickitung|normal
koffing|Koffing|poison
weezing|Weezing|poison
weezing-galar|Galarian Weezing|poison|fairy
rhyhorn|Rhyhorn|ground|rock
rhydon|Rhydon|ground|rock
chansey|Chansey|normal
tangela|Tangela|grass
kangaskhan|Kangaskhan|normal
horsea|Horsea|water
seadra|Seadra|water
goldeen|Goldeen|water
seaking|Seaking|water
staryu|Staryu|water
starmie|Starmie|water|psychic
mrmime|Mr. Mime|psychic|fairy
mrmime-galar|Galarian Mr. Mime|ice|psychic
scyther|Scyther|bug|flying
jynx|Jynx|ice|psychic
electabuzz|Electabuzz|electric
magmar|Magmar|fire
pinsir|Pinsir|bug
tauros|Tauros|normal
tauros-paldeacombat|Paldean Tauros (Combat)|fighting
tauros-paldeablaze|Paldean Tauros (Blaze)|fighting|fire
tauros-paldeaaqua|Paldean Tauros (Aqua)|fighting|water
magikarp|Magikarp|water
gyarados|Gyarados|water|flying
lapras|Lapras|water|ice
ditto|Ditto|normal
eevee|Eevee|normal
vaporeon|Vaporeon|water
jolteon|Jolteon|electric
flareon|Flareon|fire
porygon|Porygon|normal
omanyte|Omanyte|rock|water
omastar|Omastar|rock|water
kabuto|Kabuto|rock|water
kabutops|Kabutops|rock|water
aerodactyl|Aerodactyl|rock|flying
snorlax|Snorlax|normal
articuno|Articuno|ice|flying
articuno-galar|Galarian Articuno|psychic|flying
zapdos|Zapdos|electric|flying
zapdos-galar|Galarian Zapdos|fighting|flying
moltres|Moltres|fire|flying
moltres-galar|Galarian Moltres|dark|flying
dratini|Dratini|dragon
dragonair|Dragonair|dragon
dragonite|Dragonite|dragon|flying
mewtwo|Mewtwo|psychic
mew|Mew|psychic
chikorita|Chikorita|grass
bayleef|Bayleef|grass
meganium|Meganium|grass
cyndaquil|Cyndaquil|fire
quilava|Quilava|fire
typhlosion|Typhlosion|fire
typhlosion-hisui|Hisuian Typhlosion|fire|ghost
totodile|Totodile|water
croconaw|Croconaw|water
feraligatr|Feraligatr|water
sentret|Sentret|normal
furret|Furret|normal
hoothoot|Hoothoot|normal|flying
noctowl|Noctowl|normal|flying
ledyba|Ledyba|bug|flying
ledian|Ledian|bug|flying
spinarak|Spinarak|bug|poison
ariados|Ariados|bug|poison
crobat|Crobat|poison|flying
chinchou|Chinchou|water|electric
lanturn|Lanturn|water|electric
pichu|Pichu|electric
cleffa|Cleffa|fairy
igglybuff|Igglybuff|normal|fairy
togepi|Togepi|fairy
togetic|Togetic|fairy|flying
natu|Natu|psychic|flying
xatu|Xatu|psychic|flying
mareep|Mareep|electric
flaaffy|Flaaffy|electric
ampharos|Ampharos|electric
bellossom|Bellossom|grass
marill|Marill|water|fairy
azumarill|Azumarill|water|fairy
sudowoodo|Sudowoodo|rock
politoed|Politoed|water
hoppip|Hoppip|grass|flying
skiploom|Skiploom|grass|flying
jumpluff|Jumpluff|grass|flying
aipom|Aipom|normal
sunkern|Sunkern|grass
sunflora|Sunflora|grass
yanma|Yanma|bug|flying
wooper|Wooper|water|ground
wooper-paldea|Paldean Wooper|poison|ground
quagsire|Quagsire|water|ground
espeon|Espeon|psychic
umbreon|Umbreon|dark
murkrow|Murkrow|dark|flying
slowking|Slowking|water|psychic
slowking-galar|Galarian Slowking|poison|psychic
misdreavus|Misdreavus|ghost
unown|Unown|psychic
wobbuffet|Wobbuffet|psychic
girafarig|Girafarig|normal|psychic
pineco|Pineco|bug
forretress|Forretress|bug|steel
dunsparce|Dunsparce|normal
gligar|Gligar|ground|flying
steelix|Steelix|steel|ground
snubbull|Snubbull|fairy
granbull|Granbull|fairy
qwilfish|Qwilfish|water|poison
qwilfish-hisui|Hisuian Qwilfish|dark|poison
scizor|Scizor|bug|steel
shuckle|Shuckle|bug|rock
heracross|Heracross|bug|fighting
sneasel|Sneasel|dark|ice
sneasel-hisui|Hisuian Sneasel|fighting|poison
teddiursa|Teddiursa|normal
ursaring|Ursaring|normal
slugma|Slugma|fire
magcargo|Magcargo|fire|rock
swinub|Swinub|ice|ground
piloswine|Piloswine|ice|ground
corsola|Corsola|water|rock
corsola-galar|Galarian Corsola|ghost
remoraid|Remoraid|water
octillery|Octillery|water
delibird|Delibird|ice|flying
mantine|Mantine|water|flying
skarmory|Skarmory|steel|flying
houndour|Houndour|dark|fire
houndoom|Houndoom|dark|fire
kingdra|Kingdra|water|dragon
phanpy|Phanpy|ground
donphan|Donphan|ground
porygon2|Porygon2|normal
stantler|Stantler|normal
smeargle|Smeargle|normal
tyrogue|Tyrogue|fighting
hitmontop|Hitmontop|fighting
smoochum|Smoochum|ice|psychic
elekid|Elekid|electric
magby|Magby|fire
miltank|Miltank|normal
blissey|Blissey|normal
raikou|Raikou|electric
entei|Entei|fire
suicune|Suicune|water
larvitar|Larvitar|rock|ground
pupitar|Pupitar|rock|ground
tyranitar|Tyranitar|rock|dark
lugia|Lugia|psychic|flying
hooh|Ho-Oh|fire|flying
celebi|Celebi|psychic|grass
treecko|Treecko|grass
grovyle|Grovyle|grass
sceptile|Sceptile|grass
torchic|Torchic|fire
combusken|Combusken|fire|fighting
blaziken|Blaziken|fire|fighting
mudkip|Mudkip|water
marshtomp|Marshtomp|water|ground
swampert|Swampert|water|ground
poochyena|Poochyena|dark
mightyena|Mightyena|dark
zigzagoon|Zigzagoon|normal
zigzagoon-galar|Galarian Zigzagoon|dark|normal
linoone|Linoone|normal
linoone-galar|Galarian Linoone|dark|normal
wurmple|Wurmple|bug
silcoon|Silcoon|bug
beautifly|Beautifly|bug|flying
cascoon|Cascoon|bug
dustox|Dustox|bug|poison
lotad|Lotad|water|grass
lombre|Lombre|water|grass
ludicolo|Ludicolo|water|grass
seedot|Seedot|grass
nuzleaf|Nuzleaf|grass|dark
shiftry|Shiftry|grass|dark
taillow|Taillow|normal|flying
swellow|Swellow|normal|flying
wingull|Wingull|water|flying
pelipper|Pelipper|water|flying
ralts|Ralts|psychic|fairy
kirlia|Kirlia|psychic|fairy
gardevoir|Gardevoir|psychic|fairy
surskit|Surskit|bug|water
masquerain|Masquerain|bug|flying
shroomish|Shroomish|grass
breloom|Breloom|grass|fighting
slakoth|Slakoth|normal
vigoroth|Vigoroth|normal
slaking|Slaking|normal
nincada|Nincada|bug|ground
ninjask|Ninjask|bug|flying
shedinja|Shedinja|bug|ghost
whismur|Whismur|normal
loudred|Loudred|normal
exploud|Exploud|normal
makuhita|Makuhita|fighting
hariyama|Hariyama|fighting
azurill|Azurill|normal|fairy
nosepass|Nosepass|rock
skitty|Skitty|normal
delcatty|Delcatty|normal
sableye|Sableye|dark|ghost
mawile|Mawile|steel|fairy
aron|Aron|steel|rock
lairon|Lairon|steel|rock
aggron|Aggron|steel|rock
meditite|Meditite|fighting|psychic
medicham|Medicham|fighting|psychic
electrike|Electrike|electric
manectric|Manectric|electric
plusle|Plusle|electric
minun|Minun|electric
volbeat|Volbeat|bug
illumise|Illumise|bug
roselia|Roselia|grass|poison
gulpin|Gulpin|poison
swalot|Swalot|poison
carvanha|Carvanha|water|dark
sharpedo|Sharpedo|water|dark
wailmer|Wailmer|water
wailord|Wailord|water
numel|Numel|fire|ground
camerupt|Camerupt|fire|ground
torkoal|Torkoal|fire
spoink|Spoink|psychic
grumpig|Grumpig|psychic
spinda|Spinda|normal
trapinch|Trapinch|ground
vibrava|Vibrava|ground|dragon
flygon|Flygon|ground|dragon
cacnea|Cacnea|grass
cacturne|Cacturne|grass|dark
swablu|Swablu|normal|flying
altaria|Altaria|dragon|flying
zangoose|Zangoose|normal
seviper|Seviper|poison
lunatone|Lunatone|rock|psychic
solrock|Solrock|rock|psychic
barboach|Barboach|water|ground
whiscash|Whiscash|water|ground
corphish|Corphish|water
crawdaunt|Crawdaunt|water|dark
baltoy|Baltoy|ground|psychic
claydol|Claydol|ground|psychic
lileep|Lileep|rock|grass
cradily|Cradily|rock|grass
anorith|Anorith|rock|bug
armaldo|Armaldo|rock|bug
feebas|Feebas|water
milotic|Milotic|water
castform|Castform|normal
kecleon|Kecleon|normal
shuppet|Shuppet|ghost
banette|Banette|ghost
duskull|Duskull|ghost
dusclops|Dusclops|ghost
tropius|Tropius|grass|flying
chimecho|Chimecho|psychic
absol|Absol|dark
wynaut|Wynaut|psychic
snorunt|Snorunt|ice
glalie|Glalie|ice
spheal|Spheal|ice|water
sealeo|Sealeo|ice|water
walrein|Walrein|ice|water
clamperl|Clamperl|water
huntail|Huntail|water
gorebyss|Gorebyss|water
relicanth|Relicanth|water|rock
luvdisc|Luvdisc|water
bagon|Bagon|dragon
shelgon|Shelgon|dragon
salamence|Salamence|dragon|flying
beldum|Beldum|steel|psychic
metang|Metang|steel|psychic
metagross|Metagross|steel|psychic
regirock|Regirock|rock
regice|Regice|ice
registeel|Registeel|steel
latias|Latias|dragon|psychic
latios|Latios|dragon|psychic
kyogre|Kyogre|water
groudon|Groudon|ground
rayquaza|Rayquaza|dragon|flying
jirachi|Jirachi|steel|psychic
deoxys|Deoxys|psychic
turtwig|Turtwig|grass
grotle|Grotle|grass
torterra|Torterra|grass|ground
chimchar|Chimchar|fire
monferno|Monferno|fire|fighting
infernape|Infernape|fire|fighting
piplup|Piplup|water
prinplup|Prinplup|water
empoleon|Empoleon|water|steel
starly|Starly|normal|flying
staravia|Staravia|normal|flying
staraptor|Staraptor|normal|flying
bidoof|Bidoof|normal
bibarel|Bibarel|normal|water
kricketot|Kricketot|bug
kricketune|Kricketune|bug
shinx|Shinx|electric
luxio|Luxio|electric
luxray|Luxray|electric
budew|Budew|grass|poison
roserade|Roserade|grass|poison
cranidos|Cranidos|rock
rampardos|Rampardos|rock
shieldon|Shieldon|rock|steel
bastiodon|Bastiodon|rock|steel
burmy|Burmy|bug
wormadam|Wormadam|bug|grass
mothim|Mothim|bug|flying
combee|Combee|bug|flying
vespiquen|Vespiquen|bug|flying
pachirisu|Pachirisu|electric
buizel|Buizel|water
floatzel|Floatzel|water
cherubi|Cherubi|grass
cherrim|Cherrim|grass
shellos|Shellos|water
gastrodon|Gastrodon|water|ground
ambipom|Ambipom|normal
drifloon|Drifloon|ghost|flying
drifblim|Drifblim|ghost|flying
buneary|Buneary|normal
lopunny|Lopunny|normal
mismagius|Mismagius|ghost
honchkrow|Honchkrow|dark|flying
glameow|Glameow|normal
purugly|Purugly|normal
chingling|Chingling|psychic
stunky|Stunky|poison|dark
skuntank|Skuntank|poison|dark
bronzor|Bronzor|steel|psychic
bronzong|Bronzong|steel|psychic
bonsly|Bonsly|rock
mimejr|Mime Jr.|psychic|fairy
happiny|Happiny|normal
chatot|Chatot|normal|flying
spiritomb|Spiritomb|ghost|dark
gible|Gible|dragon|ground
gabite|Gabite|dragon|ground
garchomp|Garchomp|dragon|ground
munchlax|Munchlax|normal
riolu|Riolu|fighting
lucario|Lucario|fighting|steel
hippopotas|Hippopotas|ground
hippowdon|Hippowdon|ground
skorupi|Skorupi|poison|bug
drapion|Drapion|poison|dark
croagunk|Croagunk|poison|fighting
toxicroak|Toxicroak|poison|fighting
carnivine|Carnivine|grass
finneon|Finneon|water
lumineon|Lumineon|water
mantyke|Mantyke|water|flying
snover|Snover|grass|ice
abomasnow|Abomasnow|grass|ice
weavile|Weavile|dark|ice
magnezone|Magnezone|electric|steel
lickilicky|Lickilicky|normal
rhyperior|Rhyperior|ground|rock
tangrowth|Tangrowth|grass
electivire|Electivire|electric
magmortar|Magmortar|fire
togekiss|Togekiss|fairy|flying
yanmega|Yanmega|bug|flying
leafeon|Leafeon|grass
glaceon|Glaceon|ice
gliscor|Gliscor|ground|flying
mamoswine|Mamoswine|ice|ground
porygonz|Porygon-Z|normal
gallade|Gallade|psychic|fighting
probopass|Probopass|rock|steel
dusknoir|Dusknoir|ghost
froslass|Froslass|ice|ghost
rotom|Rotom|electric|ghost
uxie|Uxie|psychic
mesprit|Mesprit|psychic
azelf|Azelf|psychic
dialga|Dialga|steel|dragon
palkia|Palkia|water|dragon
heatran|Heatran|fire|steel
regigigas|Regigigas|normal
giratina|Giratina|ghost|dragon
cresselia|Cresselia|psychic
phione|Phione|water
manaphy|Manaphy|water
darkrai|Darkrai|dark
shaymin|Shaymin|grass
arceus|Arceus|normal
victini|Victini|psychic|fire
snivy|Snivy|grass
servine|Servine|grass
serperior|Serperior|grass
tepig|Tepig|fire
pignite|Pignite|fire|fighting
emboar|Emboar|fire|fighting
oshawott|Oshawott|water
dewott|Dewott|water
samurott|Samurott|water
samurott-hisui|Hisuian Samurott|water|dark
patrat|Patrat|normal
watchog|Watchog|normal
lillipup|Lillipup|normal
herdier|Herdier|normal
stoutland|Stoutland|normal
purrloin|Purrloin|dark
liepard|Liepard|dark
pansage|Pansage|grass
simisage|Simisage|grass
pansear|Pansear|fire
simisear|Simisear|fire
panpour|Panpour|water
simipour|Simipour|water
munna|Munna|psychic
musharna|Musharna|psychic
pidove|Pidove|normal|flying
tranquill|Tranquill|normal|flying
unfezant|Unfezant|normal|flying
blitzle|Blitzle|electric
zebstrika|Zebstrika|electric
roggenrola|Roggenrola|rock
boldore|Boldore|rock
gigalith|Gigalith|rock
woobat|Woobat|psychic|flying
swoobat|Swoobat|psychic|flying
drilbur|Drilbur|ground
excadrill|Excadrill|ground|steel
audino|Audino|normal
timburr|Timburr|fighting
gurdurr|Gurdurr|fighting
conkeldurr|Conkeldurr|fighting
tympole|Tympole|water
palpitoad|Palpitoad|water|ground
seismitoad|Seismitoad|water|ground
throh|Throh|fighting
sawk|Sawk|fighting
sewaddle|Sewaddle|bug|grass
swadloon|Swadloon|bug|grass
leavanny|Leavanny|bug|grass
venipede|Venipede|bug|poison
whirlipede|Whirlipede|bug|poison
scolipede|Scolipede|bug|poison
cottonee|Cottonee|grass|fairy
whimsicott|Whimsicott|grass|fairy
petilil|Petilil|grass
lilligant|Lilligant|grass
lilligant-hisui|Hisuian Lilligant|grass|fighting
basculin|Basculin|water
sandile|Sandile|ground|dark
krokorok|Krokorok|ground|dark
krookodile|Krookodile|ground|dark
darumaka|Darumaka|fire
darumaka-galar|Galarian Darumaka|ice
darmanitan|Darmanitan|fire
darmanitan-galar|Galarian Darmanitan|ice
maractus|Maractus|grass
dwebble|Dwebble|bug|rock
crustle|Crustle|bug|rock
scraggy|Scraggy|dark|fighting
scrafty|Scrafty|dark|fighting
sigilyph|Sigilyph|psychic|flying
yamask|Yamask|ghost
yamask-galar|Galarian Yamask|ground|ghost
cofagrigus|Cofagrigus|ghost
tirtouga|Tirtouga|water|rock
carracosta|Carracosta|water|rock
archen|Archen|rock|flying
archeops|Archeops|rock|flying
trubbish|Trubbish|poison
garbodor|Garbodor|poison
zorua|Zorua|dark
zorua-hisui|Hisuian Zorua|normal|ghost
zoroark|Zoroark|dark
zoroark-hisui|Hisuian Zoroark|normal|ghost
minccino|Minccino|normal
cinccino|Cinccino|normal
gothita|Gothita|psychic
gothorita|Gothorita|psychic
gothitelle|Gothitelle|psychic
solosis|Solosis|psychic
duosion|Duosion|psychic
reuniclus|Reuniclus|psychic
ducklett|Ducklett|water|flying
swanna|Swanna|water|flying
vanillite|Vanillite|ice
vanillish|Vanillish|ice
vanilluxe|Vanilluxe|ice
deerling|Deerling|normal|grass
sawsbuck|Sawsbuck|normal|grass
emolga|Emolga|electric|flying
karrablast|Karrablast|bug
escavalier|Escavalier|bug|steel
foongus|Foongus|grass|poison
amoonguss|Amoonguss|grass|poison
frillish|Frillish|water|ghost
jellicent|Jellicent|water|ghost
alomomola|Alomomola|water
joltik|Joltik|bug|electric
galvantula|Galvantula|bug|electric
ferroseed|Ferroseed|grass|steel
ferrothorn|Ferrothorn|grass|steel
klink|Klink|steel
klang|Klang|steel
klinklang|Klinklang|steel
tynamo|Tynamo|electric
eelektrik|Eelektrik|electric
eelektross|Eelektross|electric
elgyem|Elgyem|psychic
beheeyem|Beheeyem|psychic
litwick|Litwick|ghost|fire
lampent|Lampent|ghost|fire
chandelure|Chandelure|ghost|fire
axew|Axew|dragon
fraxure|Fraxure|dragon
haxorus|Haxorus|dragon
cubchoo|Cubchoo|ice
beartic|Beartic|ice
cryogonal|Cryogonal|ice
shelmet|Shelmet|bug
accelgor|Accelgor|bug
stunfisk|Stunfisk|ground|electric
stunfisk-galar|Galarian Stunfisk|ground|steel
mienfoo|Mienfoo|fighting
mienshao|Mienshao|fighting
druddigon|Druddigon|dragon
golett|Golett|ground|ghost
golurk|Golurk|ground|ghost
pawniard|Pawniard|dark|steel
bisharp|Bisharp|dark|steel
bouffalant|Bouffalant|normal
rufflet|Rufflet|normal|flying
braviary|Braviary|normal|flying
braviary-hisui|Hisuian Braviary|psychic|flying
vullaby|Vullaby|dark|flying
mandibuzz|Mandibuzz|dark|flying
heatmor|Heatmor|fire
durant|Durant|bug|steel
deino|Deino|dark|dragon
zweilous|Zweilous|dark|dragon
hydreigon|Hydreigon|dark|dragon
larvesta|Larvesta|bug|fire
volcarona|Volcarona|bug|fire
cobalion|Cobalion|steel|fighting
terrakion|Terrakion|rock|fighting
virizion|Virizion|grass|fighting
tornadus|Tornadus|flying
thundurus|Thundurus|electric|flying
reshiram|Reshiram|dragon|fire
zekrom|Zekrom|dragon|electric
landorus|Landorus|ground|flying
kyurem|Kyurem|dragon|ice
keldeo|Keldeo|water|fighting
meloetta|Meloetta|normal|psychic
genesect|Genesect|bug|steel
chespin|Chespin|grass
quilladin|Quilladin|grass
chesnaught|Chesnaught|grass|fighting
fennekin|Fennekin|fire
braixen|Braixen|fire
delphox|Delphox|fire|psychic
froakie|Froakie|water
frogadier|Frogadier|water
greninja|Greninja|water|dark
bunnelby|Bunnelby|normal
diggersby|Diggersby|normal|ground
fletchling|Fletchling|normal|flying
fletchinder|Fletchinder|fire|flying
talonflame|Talonflame|fire|flying
scatterbug|Scatterbug|bug
spewpa|Spewpa|bug
vivillon|Vivillon|bug|flying
litleo|Litleo|fire|normal
pyroar|Pyroar|fire|normal
flabebe|Flabébé|fairy
floette|Floette|fairy
florges|Florges|fairy
skiddo|Skiddo|grass
gogoat|Gogoat|grass
pancham|Pancham|fighting
pangoro|Pangoro|fighting|dark
furfrou|Furfrou|normal
espurr|Espurr|psychic
meowstic|Meowstic|psychic
honedge|Honedge|steel|ghost
doublade|Doublade|steel|ghost
aegislash|Aegislash|steel|ghost
spritzee|Spritzee|fairy
aromatisse|Aromatisse|fairy
swirlix|Swirlix|fairy
slurpuff|Slurpuff|fairy
inkay|Inkay|dark|psychic
malamar|Malamar|dark|psychic
binacle|Binacle|rock|water
barbaracle|Barbaracle|rock|water
skrelp|Skrelp|poison|water
dragalge|Dragalge|poison|dragon
clauncher|Clauncher|water
clawitzer|Clawitzer|water
helioptile|Helioptile|electric|normal
heliolisk|Heliolisk|electric|normal
tyrunt|Tyrunt|rock|dragon
tyrantrum|Tyrantrum|rock|dragon
amaura|Amaura|rock|ice
aurorus|Aurorus|rock|ice
sylveon|Sylveon|fairy
hawlucha|Hawlucha|fighting|flying
dedenne|Dedenne|electric|fairy
carbink|Carbink|rock|fairy
goomy|Goomy|dragon
sliggoo|Sliggoo|dragon
sliggoo-hisui|Hisuian Sliggoo|steel|dragon
goodra|Goodra|dragon
goodra-hisui|Hisuian Goodra|steel|dragon
klefki|Klefki|steel|fairy
phantump|Phantump|ghost|grass
trevenant|Trevenant|ghost|grass
pumpkaboo|Pumpkaboo|ghost|grass
gourgeist|Gourgeist|ghost|grass
bergmite|Bergmite|ice
avalugg|Avalugg|ice
avalugg-hisui|Hisuian Avalugg|ice|rock
noibat|Noibat|flying|dragon
noivern|Noivern|flying|dragon
xerneas|Xerneas|fairy
yveltal|Yveltal|dark|flying
zygarde|Zygarde|dragon|ground
diancie|Diancie|rock|fairy
hoopa|Hoopa|psychic|ghost
volcanion|Volcanion|fire|water
rowlet|Rowlet|grass|flying
dartrix|Dartrix|grass|flying
decidueye|Decidueye|grass|ghost
decidueye-hisui|Hisuian Decidueye|grass|fighting
litten|Litten|fire
torracat|Torracat|fire
incineroar|Incineroar|fire|dark
popplio|Popplio|water
brionne|Brionne|water
primarina|Primarina|water|fairy
pikipek|Pikipek|normal|flying
trumbeak|Trumbeak|normal|flying
toucannon|Toucannon|normal|flying
yungoos|Yungoos|normal
gumshoos|Gumshoos|normal
grubbin|Grubbin|bug
charjabug|Charjabug|bug|electric
vikavolt|Vikavolt|bug|electric
crabrawler|Crabrawler|fighting
crabominable|Crabominable|fighting|ice
oricorio|Oricorio|fire|flying
cutiefly|Cutiefly|bug|fairy
ribombee|Ribombee|bug|fairy
rockruff|Rockruff|rock
lycanroc|Lycanroc|rock
wishiwashi|Wishiwashi|water
mareanie|Mareanie|poison|water
toxapex|Toxapex|poison|water
mudbray|Mudbray|ground
mudsdale|Mudsdale|ground
dewpider|Dewpider|water|bug
araquanid|Araquanid|water|bug
fomantis|Fomantis|grass
lurantis|Lurantis|grass
morelull|Morelull|grass|fairy
shiinotic|Shiinotic|grass|fairy
salandit|Salandit|poison|fire
salazzle|Salazzle|poison|fire
stufful|Stufful|normal|fighting
bewear|Bewear|normal|fighting
bounsweet|Bounsweet|grass
steenee|Steenee|grass
tsareena|Tsareena|grass
comfey|Comfey|fairy
oranguru|Oranguru|normal|psychic
passimian|Passimian|fighting
wimpod|Wimpod|bug|water
golisopod|Golisopod|bug|water
sandygast|Sandygast|ghost|ground
palossand|Palossand|ghost|ground
pyukumuku|Pyukumuku|water
typenull|Type: Null|normal
silvally|Silvally|normal
minior|Minior|rock|flying
komala|Komala|normal
turtonator|Turtonator|fire|dragon
togedemaru|Togedemaru|electric|steel
mimikyu|Mimikyu|ghost|fairy
bruxish|Bruxish|water|psychic
drampa|Drampa|normal|dragon
dhelmise|Dhelmise|ghost|grass
jangmoo|Jangmo-o|dragon
hakamoo|Hakamo-o|dragon|fighting
kommoo|Kommo-o|dragon|fighting
tapukoko|Tapu Koko|electric|fairy
tapulele|Tapu Lele|psychic|fairy
tapubulu|Tapu Bulu|grass|fairy
tapufini|Tapu Fini|water|fairy
cosmog|Cosmog|psychic
cosmoem|Cosmoem|psychic
solgaleo|Solgaleo|psychic|steel
lunala|Lunala|psychic|ghost
nihilego|Nihilego|rock|poison
buzzwole|Buzzwole|bug|fighting
pheromosa|Pheromosa|bug|fighting
xurkitree|Xurkitree|electric
celesteela|Celesteela|steel|flying
kartana|Kartana|grass|steel
guzzlord|Guzzlord|dark|dragon
necrozma|Necrozma|psychic
magearna|Magearna|steel|fairy
marshadow|Marshadow|fighting|ghost
poipole|Poipole|poison
naganadel|Naganadel|poison|dragon
stakataka|Stakataka|rock|steel
blacephalon|Blacephalon|fire|ghost
zeraora|Zeraora|electric
meltan|Meltan|steel
melmetal|Melmetal|steel
grookey|Grookey|grass
thwackey|Thwackey|grass
rillaboom|Rillaboom|grass
scorbunny|Scorbunny|fire
raboot|Raboot|fire
cinderace|Cinderace|fire
sobble|Sobble|water
drizzile|Drizzile|water
inteleon|Inteleon|water
skwovet|Skwovet|normal
greedent|Greedent|normal
rookidee|Rookidee|flying
corvisquire|Corvisquire|flying
corviknight|Corviknight|flying|steel
blipbug|Blipbug|bug
dottler|Dottler|bug|psychic
orbeetle|Orbeetle|bug|psychic
nickit|Nickit|dark
thievul|Thievul|dark
gossifleur|Gossifleur|grass
eldegoss|Eldegoss|grass
wooloo|Wooloo|normal
dubwool|Dubwool|normal
chewtle|Chewtle|water
drednaw|Drednaw|water|rock
yamper|Yamper|electric
boltund|Boltund|electric
rolycoly|Rolycoly|rock
carkol|Carkol|rock|fire
coalossal|Coalossal|rock|fire
applin|Applin|grass|dragon
flapple|Flapple|grass|dragon
appletun|Appletun|grass|dragon
silicobra|Silicobra|ground
sandaconda|Sandaconda|ground
cramorant|Cramorant|flying|water
arrokuda|Arrokuda|water
barraskewda|Barraskewda|water
toxel|Toxel|electric|poison
toxtricity|Toxtricity|electric|poison
sizzlipede|Sizzlipede|fire|bug
centiskorch|Centiskorch|fire|bug
clobbopus|Clobbopus|fighting
grapploct|Grapploct|fighting
sinistea|Sinistea|ghost
polteageist|Polteageist|ghost
hatenna|Hatenna|psychic
hattrem|Hattrem|psychic
hatterene|Hatterene|psychic|fairy
impidimp|Impidimp|dark|fairy
morgrem|Morgrem|dark|fairy
grimmsnarl|Grimmsnarl|dark|fairy
obstagoon|Obstagoon|dark|normal
perrserker|Perrserker|steel
cursola|Cursola|ghost
sirfetchd|Sirfetch’d|fighting
mrrime|Mr. Rime|ice|psychic
runerigus|Runerigus|ground|ghost
milcery|Milcery|fairy
alcremie|Alcremie|fairy
falinks|Falinks|fighting
pincurchin|Pincurchin|electric
snom|Snom|ice|bug
frosmoth|Frosmoth|ice|bug
stonjourner|Stonjourner|rock
eiscue|Eiscue|ice
indeedee|Indeedee|psychic|normal
morpeko|Morpeko|electric|dark
cufant|Cufant|steel
copperajah|Copperajah|steel
dracozolt|Dracozolt|electric|dragon
arctozolt|Arctozolt|electric|ice
dracovish|Dracovish|water|dragon
arctovish|Arctovish|water|ice
duraludon|Duraludon|steel|dragon
dreepy|Dreepy|dragon|ghost
drakloak|Drakloak|dragon|ghost
dragapult|Dragapult|dragon|ghost
zacian|Zacian|fairy
zamazenta|Zamazenta|fighting
eternatus|Eternatus|poison|dragon
kubfu|Kubfu|fighting
urshifu|Urshifu|fighting|dark
zarude|Zarude|dark|grass
regieleki|Regieleki|electric
regidrago|Regidrago|dragon
glastrier|Glastrier|ice
spectrier|Spectrier|ghost
calyrex|Calyrex|psychic|grass
wyrdeer|Wyrdeer|normal|psychic
kleavor|Kleavor|bug|rock
ursaluna|Ursaluna|ground|normal
basculegion|Basculegion|water|ghost
sneasler|Sneasler|fighting|poison
overqwil|Overqwil|dark|poison
enamorus|Enamorus|fairy|flying
sprigatito|Sprigatito|grass
floragato|Floragato|grass
meowscarada|Meowscarada|grass|dark
fuecoco|Fuecoco|fire
crocalor|Crocalor|fire
skeledirge|Skeledirge|fire|ghost
quaxly|Quaxly|water
quaxwell|Quaxwell|water
quaquaval|Quaquaval|water|fighting
lechonk|Lechonk|normal
oinkologne|Oinkologne|normal
tarountula|Tarountula|bug
spidops|Spidops|bug
nymble|Nymble|bug
lokix|Lokix|bug|dark
pawmi|Pawmi|electric
pawmo|Pawmo|electric|fighting
pawmot|Pawmot|electric|fighting
tandemaus|Tandemaus|normal
maushold|Maushold|normal
fidough|Fidough|fairy
dachsbun|Dachsbun|fairy
smoliv|Smoliv|grass|normal
dolliv|Dolliv|grass|normal
arboliva|Arboliva|grass|normal
squawkabilly|Squawkabilly|normal|flying
nacli|Nacli|rock
naclstack|Naclstack|rock
garganacl|Garganacl|rock
charcadet|Charcadet|fire
armarouge|Armarouge|fire|psychic
ceruledge|Ceruledge|fire|ghost
tadbulb|Tadbulb|electric
bellibolt|Bellibolt|electric
wattrel|Wattrel|electric|flying
kilowattrel|Kilowattrel|electric|flying
maschiff|Maschiff|dark
mabosstiff|Mabosstiff|dark
shroodle|Shroodle|poison|normal
grafaiai|Grafaiai|poison|normal
bramblin|Bramblin|grass|ghost
brambleghast|Brambleghast|grass|ghost
toedscool|Toedscool|ground|grass
toedscruel|Toedscruel|ground|grass
klawf|Klawf|rock
capsakid|Capsakid|grass
scovillain|Scovillain|grass|fire
rellor|Rellor|bug
rabsca|Rabsca|bug|psychic
flittle|Flittle|psychic
espathra|Espathra|psychic
tinkatink|Tinkatink|fairy|steel
tinkatuff|Tinkatuff|fairy|steel
tinkaton|Tinkaton|fairy|steel
wiglett|Wiglett|water
wugtrio|Wugtrio|water
bombirdier|Bombirdier|flying|dark
finizen|Finizen|water
palafin|Palafin|water
varoom|Varoom|steel|poison
revavroom|Revavroom|steel|poison
cyclizar|Cyclizar|dragon|normal
orthworm|Orthworm|steel
glimmet|Glimmet|rock|poison
glimmora|Glimmora|rock|poison
greavard|Greavard|ghost
houndstone|Houndstone|ghost
flamigo|Flamigo|flying|fighting
cetoddle|Cetoddle|ice
cetitan|Cetitan|ice
veluza|Veluza|water|psychic
dondozo|Dondozo|water
tatsugiri|Tatsugiri|dragon|water
annihilape|Annihilape|fighting|ghost
clodsire|Clodsire|poison|ground
farigiraf|Farigiraf|normal|psychic
dudunsparce|Dudunsparce|normal
kingambit|Kingambit|dark|steel
greattusk|Great Tusk|ground|fighting
screamtail|Scream Tail|fairy|psychic
brutebonnet|Brute Bonnet|grass|dark
fluttermane|Flutter Mane|ghost|fairy
slitherwing|Slither Wing|bug|fighting
sandyshocks|Sandy Shocks|electric|ground
irontreads|Iron Treads|ground|steel
ironbundle|Iron Bundle|ice|water
ironhands|Iron Hands|fighting|electric
ironjugulis|Iron Jugulis|dark|flying
ironmoth|Iron Moth|fire|poison
ironthorns|Iron Thorns|rock|electric
frigibax|Frigibax|dragon|ice
arctibax|Arctibax|dragon|ice
baxcalibur|Baxcalibur|dragon|ice
gimmighoul|Gimmighoul|ghost
gholdengo|Gholdengo|steel|ghost
wochien|Wo-Chien|dark|grass
chienpao|Chien-Pao|dark|ice
tinglu|Ting-Lu|dark|ground
chiyu|Chi-Yu|dark|fire
roaringmoon|Roaring Moon|dragon|dark
ironvaliant|Iron Valiant|fairy|fighting
koraidon|Koraidon|fighting|dragon
miraidon|Miraidon|electric|dragon
walkingwake|Walking Wake|water|dragon
ironleaves|Iron Leaves|grass|psychic
dipplin|Dipplin|grass|dragon
poltchageist|Poltchageist|grass|ghost
sinistcha|Sinistcha|grass|ghost
okidogi|Okidogi|poison|fighting
munkidori|Munkidori|poison|psychic
fezandipiti|Fezandipiti|poison|fairy
ogerpon|Ogerpon|grass
archaludon|Archaludon|steel|dragon
hydrapple|Hydrapple|grass|dragon
gougingfire|Gouging Fire|fire|dragon
ragingbolt|Raging Bolt|electric|dragon
ironboulder|Iron Boulder|rock|psychic
ironcrown|Iron Crown|steel|psychic
terapagos|Terapagos|normal
pecharunt|Pecharunt|poison|ghost
`

export const POKEMON: PokemonEntry[] = TABLE.trim()
  .split('\n')
  .map((line) => {
    const [id, name, t1, t2] = line.split('|').map((s) => s.trim())
    const types = (t2 ? [t1, t2] : [t1]) as PokemonEntry['types']
    return { id, name, types }
  })

const BY_ID = new Map(POKEMON.map((p) => [p.id, p]))

export function findPokemon(id: string | null | undefined): PokemonEntry | undefined {
  return id ? BY_ID.get(id) : undefined
}

/** Display name for a Pokémon id — falls back to the id itself for anything off the list. */
export function pokemonName(id: string | null | undefined): string {
  if (!id) return ''
  return BY_ID.get(id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1)
}

const SPRITES = 'https://play.pokemonshowdown.com/sprites'

/** 'home' is a clean 3D render; 'ani' is the animated battle sprite. */
export function pokemonImageUrl(id: string, variant: 'home' | 'ani' = 'home'): string {
  return variant === 'ani' ? `${SPRITES}/ani/${id}.gif` : `${SPRITES}/home-centered/${id}.png`
}

export function typeIconUrl(element: TeamElement): string {
  return `${SPRITES}/types/${ELEMENT_INFO[element].label}.png`
}

/**
 * A deterministic Pokémon for a team that predates team identities, keyed on its name so the
 * same team always lands on the same Pokémon. Its element is the Pokémon's primary type.
 */
export function defaultTeamIdentity(name: string): { pokemon: string; element: TeamElement } {
  const p = POKEMON[hashKey(name.trim().toLowerCase()) % POKEMON.length]
  return { pokemon: p.id, element: p.types[0] }
}
