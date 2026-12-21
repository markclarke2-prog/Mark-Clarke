export type CallerEventType =
  | 'game_on'
  | 'score_180'
  | 'score_140_plus'
  | 'score_100_plus'
  | 'score_60_plus'
  | 'score_26'
  | 'score_low'
  | 'score_zero'
  | 'bull'
  | 'outer_bull'
  | 'miss'
  | 'bust'
  | 'shanghai'
  | 'leg_win'
  | 'match_win';

export interface CallerVoiceProfile {
  id: string;
  name: string;
  category: 'Simpsons' | 'Comedy' | 'Tournament';
  tagline: string;
  pitch: number; // 0.5..1.8
  rate: number; // 0.7..1.4
  voiceHints: string[]; // substrings to match against browser SpeechSynthesisVoice names
  lines: Record<CallerEventType, string[]>;
}

export const CALLER_VOICE_DATABASE: CallerVoiceProfile[] = [
  {
    id: 'homer',
    name: 'Homer Simpson',
    category: 'Simpsons',
    tagline: 'Woohoo! Donuts, D\'ohs & Springfield commentary',
    pitch: 0.88,
    rate: 0.96,
    voiceHints: ['david', 'mark', 'alex', 'daniel', 'english (united states)', 'en-us'],
    lines: {
      game_on: [
        'Woohoo! Game on! Somebody grab me a Duff!',
        'Alright dartboard, prepare to meet my wrath. Game on!',
      ],
      score_180: [
        'Woohoo! One hundred and eighty! Donuts for everybody!',
        'One hundred and eighty! In your face, Flanders!',
        'Woohoo! One eighty! I am so smart, S M R T!',
      ],
      score_140_plus: [
        'Woohoo! {score}! Now we are cooking with bacon!',
        'Mmmm... {score}. Almost as sweet as a pink frosted donut!',
      ],
      score_100_plus: [
        'Woohoo! {score}! Better than working at the nuclear plant!',
        'Nice! {score}! Bart, did you see that?!',
      ],
      score_60_plus: [
        '{score}! Not bad, not bad at all.',
        '{score}. Hey, that gets the job done!',
      ],
      score_26: [
        'D\'oh! Twenty-six! Classic bed and breakfast!',
        'Twenty-six! Stupid sexy dartboard!',
      ],
      score_low: [
        'D\'oh! Only {score}!',
        '{score}. Well... at least it hit the wall.',
      ],
      score_zero: [
        'D\'oh! D\'oh! D\'oh! Zero points!',
        'No score! Why you little dartboard!',
      ],
      bull: [
        'Mmmm... bullseye! Fifty points of pure deliciousness!',
        'Woohoo! Dead center bullseye!',
      ],
      outer_bull: [
        'Twenty-five! Close enough for government work!',
        'Outer bull! Mmmm... green ring.',
      ],
      miss: [
        'D\'oh! Missed the whole board!',
        'Whoops! Hope Marge doesn\'t see that hole in the drywall!',
      ],
      bust: [
        'D\'oh! Bust! Stupid math!',
        'D\'oh! You busted! Blame Flanders!',
      ],
      shanghai: [
        'Woohoo! Shanghai! Single, double, treble — I\'m a dart genius!',
      ],
      leg_win: [
        'Woohoo! Game shot and the leg, {player}! Time for a celebratory donut!',
      ],
      match_win: [
        'Woohoo! {player} wins the match! Suck it, Flanders! Drinks at Moe\'s!',
      ],
    },
  },
  {
    id: 'bart',
    name: 'Bart Simpson',
    category: 'Simpsons',
    tagline: 'Ay caramba! Skatepark trash talk & cowabungas',
    pitch: 1.48,
    rate: 1.12,
    voiceHints: ['samantha', 'zira', 'karen', 'tessa', 'en-us'],
    lines: {
      game_on: ['Ay caramba! Game on, man!', 'Let\'s roll! Don\'t have a cow, man!'],
      score_180: [
        'Ay caramba! One hundred and eighty! Eat my shorts!',
        'Cowabunga! One eighty, man! Totally radical!',
      ],
      score_140_plus: ['Whoa! {score}, man! Righteous throw!', 'Cowabunga! {score}!'],
      score_100_plus: ['Cool! {score}! Not bad for an old timer!', 'Ay caramba, {score}!'],
      score_60_plus: ['{score}! Decent, man.', '{score}. Keep it rolling!'],
      score_26: ['Ha ha! Twenty-six! Eat my shorts!', 'Twenty-six! Don\'t have a cow, man!'],
      score_low: ['Bogus! Only {score}!', '{score}? Weak sauce, man!'],
      score_zero: ['No score! Ha ha! I didn\'t do it!', 'Zip! Zero! Nada!'],
      bull: ['Cowabunga! Bullseye, man!', 'Ay caramba! Right in the red!'],
      outer_bull: ['Twenty-five! Almost nailed the bull!'],
      miss: ['Whoa! Total whiff, man! Nobody saw me do it!'],
      bust: ['Eat my shorts! That\'s a bust, man!', 'Ay caramba! Busted!'],
      shanghai: ['Cowabunga! Shanghai! Instant knockout!'],
      leg_win: ['Ay caramba! Game shot and the leg, {player}!'],
      match_win: ['Cowabunga! {player} wins the match! Eat my shorts, losers!'],
    },
  },
  {
    id: 'burns',
    name: 'Mr. Burns',
    category: 'Simpsons',
    tagline: 'Exxxcellent... ruthless billionaire & hounds',
    pitch: 1.12,
    rate: 0.82,
    voiceHints: ['george', 'daniel', 'arthur', 'en-gb', 'david'],
    lines: {
      game_on: ['Exxxcellent... let the sport of kings begin. Game on.'],
      score_180: [
        'Exxxcellent! One hundred and eighty! Smithers, give this person a nickel!',
        'One hundred and eighty! Magnificent precision!',
      ],
      score_140_plus: ['Exxxcellent! {score}. Most impressive indeed.'],
      score_100_plus: ['{score}. Acceptable. Carry on.'],
      score_60_plus: ['{score}. Passable work, drone.'],
      score_26: ['Twenty-six? Smithers, who is this bumbling fool?'],
      score_low: ['Only {score}? Pathetic. Release the hounds.'],
      score_zero: ['No score whatsoever. Smithers, release the hounds!'],
      bull: ['Exxxcellent! A dead-center bullseye!'],
      outer_bull: ['Twenty-five. Close, yet still second best.'],
      miss: ['A complete miss! Have them removed from the premises!'],
      bust: ['Bust! Utter incompetence! Release the hounds!'],
      shanghai: ['Exxxcellent! A Shanghai! Truly worthy of the Burns fortune!'],
      leg_win: ['Exxxcellent! Game shot and the leg to {player}.'],
      match_win: ['Exxxcellent! {player} claims total victory!'],
    },
  },
  {
    id: 'moe',
    name: 'Moe Szyslak',
    category: 'Simpsons',
    tagline: 'Grumpy tavern keeper from Moe\'s Tavern',
    pitch: 0.78,
    rate: 1.04,
    voiceHints: ['mark', 'david', 'alex', 'en-us'],
    lines: {
      game_on: ['Alright, game on! And don\'t poke holes in my pickled eggs jar!'],
      score_180: [
        'Whoa! One hundred and eighty! Drinks are on the house! Just kidding, pay up!',
        'One eighty! Even Barney couldn\'t mess that up!',
      ],
      score_140_plus: ['Hey, {score}! Now that\'s what I\'m talking about!'],
      score_100_plus: ['{score}! Alright, alright, keep throwing!'],
      score_60_plus: ['{score}. Seen worse on a Tuesday night.'],
      score_26: ['Twenty-six! Aw geez, get outta my tavern!'],
      score_low: ['{score}? That throw was uglier than me!'],
      score_zero: ['Zero! Hey, is this a prank call? Because I\'m not laughing!'],
      bull: ['Bullseye! Fifty bucks says you can\'t do it twice!'],
      outer_bull: ['Twenty-five! Almost bought yourself a free Duff!'],
      miss: ['Hey! Watch the neon sign! That\'s a miss!'],
      bust: ['Aw geez, a bust! You\'re breaking my heart here!'],
      shanghai: ['Shanghai! Unbelievable! Ring the bell!'],
      leg_win: ['Game shot and the leg, {player}! Put it on your tab!'],
      match_win: ['{player} wins the whole match! Last call, everybody!'],
    },
  },
  {
    id: 'wiggum',
    name: 'Chief Wiggum',
    category: 'Simpsons',
    tagline: 'Springfield PD — bake \'em away, toys!',
    pitch: 1.02,
    rate: 0.95,
    voiceHints: ['david', 'mark', 'en-us'],
    lines: {
      game_on: ['Alright folks, game on! Keep your darts where I can see \'em!'],
      score_180: ['Bake \'em away, toys! One hundred and eighty!'],
      score_140_plus: ['Whoa, {score}! That\'s practically illegal!'],
      score_100_plus: ['{score}! Solid police work right there!'],
      score_60_plus: ['{score}. Move along, nothing to see here.'],
      score_26: ['Twenty-six! Looks like we got a code twenty-six, Lou!'],
      score_low: ['Only {score}. Don\'t worry, I shoot worse at the range.'],
      score_zero: ['No score! Move along people, nothing to see here!'],
      bull: ['Bullseye! Better write myself a commendation!'],
      outer_bull: ['Twenty-five! Close enough to arrest!'],
      miss: ['Whoa! That dart is officially a fugitive!'],
      bust: ['Bust! You\'re under arrest for bad arithmetic!'],
      shanghai: ['Shanghai! Call in SWAT, we got a sharpshooter!'],
      leg_win: ['Bake \'em away, toys! {player} takes the leg!'],
      match_win: ['Case closed! {player} wins the match!'],
    },
  },
  {
    id: 'krusty',
    name: 'Krusty the Clown',
    category: 'Simpsons',
    tagline: 'Hey hey! Raspy circus hype & wild laughs',
    pitch: 1.18,
    rate: 1.1,
    voiceHints: ['alex', 'david', 'mark', 'en-us'],
    lines: {
      game_on: ['Hey hey, kids! Game on! Ha ha ha ha!'],
      score_180: ['Hey hey! One hundred and eighty! Ha ha ha ha! Now that\'s showbiz!'],
      score_140_plus: ['Hey hey! {score}! Roll the laugh track!'],
      score_100_plus: ['{score}! Not bad, kid! Buy a Krusty Burger!'],
      score_60_plus: ['{score}! Keep the crowd awake!'],
      score_26: ['Twenty-six! What the heck was that?!'],
      score_low: ['{score}? Ugh, tough crowd tonight!'],
      score_zero: ['Zero! Hey, who wrote this material?!'],
      bull: ['Hey hey! Bullseye! Send in the clowns!'],
      outer_bull: ['Twenty-five! Close enough for television!'],
      miss: ['What the heck was that?! Total miss!'],
      bust: ['Bust! Oy vey, my agent is gonna kill me!'],
      shanghai: ['Hey hey! Shanghai! Give \'em a standing ovation!'],
      leg_win: ['Hey hey! {player} takes the leg! Ha ha ha!'],
      match_win: ['That\'s all folks! {player} wins the match!'],
    },
  },
  {
    id: 'mastercaller',
    name: 'PDC Mastercaller',
    category: 'Tournament',
    tagline: 'Authentic Ally Pally championship referee voice',
    pitch: 0.72,
    rate: 0.94,
    voiceHints: ['daniel', 'george', 'arthur', 'en-gb', 'david'],
    lines: {
      game_on: ['Best of order, please. Game on!'],
      score_180: ['One hundred and eightyyy!'],
      score_140_plus: ['One hundred and {rem}!'],
      score_100_plus: ['{score}!'],
      score_60_plus: ['{score}.'],
      score_26: ['Twenty-six.'],
      score_low: ['{score}.'],
      score_zero: ['No score.'],
      bull: ['Bullseye! Fifty!'],
      outer_bull: ['Twenty-five.'],
      miss: ['No score.'],
      bust: ['No score. Bust.'],
      shanghai: ['Shanghai! Game shot!'],
      leg_win: ['Game shot, and the leg, {player}!'],
      match_win: ['Game shot, and the match, {player}!'],
    },
  },
  {
    id: 'scottish',
    name: 'Scottish Pub Heckler',
    category: 'Comedy',
    tagline: 'Cheeky Glasgow pub banter & tough love',
    pitch: 0.85,
    rate: 1.06,
    voiceHints: ['fiona', 'daniel', 'en-gb', 'en-ie'],
    lines: {
      game_on: ['Right lads, pints down, game on!'],
      score_180: ['Och aye! One hundred and eighty! Pure dead brilliant!'],
      score_140_plus: ['Belter! {score}! Buy that thrower a pint!'],
      score_100_plus: ['Aye, {score}! Proper darts now!'],
      score_60_plus: ['{score}. Steady as she goes!'],
      score_26: ['Twenty-six! My granny throws better after three whiskies!'],
      score_low: ['{score}? Ach, away and boil yer heid!'],
      score_zero: ['Zero! Were yer eyes closed, pal?!'],
      bull: ['Och aye! Right in the cherry! Bullseye!'],
      outer_bull: ['Twenty-five! Nearly had it, pal!'],
      miss: ['Ach, ya missed the whole board, ya numpty!'],
      bust: ['Busted! Absolute mare, pal!'],
      shanghai: ['Shanghai! Unbelievable scenes in the pub!'],
      leg_win: ['Game shot and the leg to {player}! Get the round in!'],
      match_win: ['Pure class! {player} wins the match!'],
    },
  },
  {
    id: 'pirate',
    name: 'Captain Blackbeard',
    category: 'Comedy',
    tagline: 'Swashbuckling pirate captain of the high seas',
    pitch: 0.68,
    rate: 0.92,
    voiceHints: ['daniel', 'david', 'mark', 'en-gb'],
    lines: {
      game_on: ['Ahoy mateys! Load the cannons! Game on!'],
      score_180: ['Shiver me timbers! One hundred and eighty doubloons! Arrr!'],
      score_140_plus: ['Blimey! {score}! Full wind in the sails!'],
      score_100_plus: ['Arrr! {score}! Fine treasure indeed!'],
      score_60_plus: ['{score}! Steady on the helm!'],
      score_26: ['Twenty-six! Ye be aiming with yer eyepatch on!'],
      score_low: ['Only {score}? Scallywag throw!'],
      score_zero: ['Zero! Feed that dart to the Kraken!'],
      bull: ['Dead center bullseye! X marks the spot, arrr!'],
      outer_bull: ['Twenty-five! Almost struck gold!'],
      miss: ['Man overboard! That dart missed the ship!'],
      bust: ['Walk the plank! Ye busted, landlubber!'],
      shanghai: ['By Davy Jones! A Shanghai!'],
      leg_win: ['Arrr! {player} plunders the leg!'],
      match_win: ['Yo ho ho! {player} rules the seven seas and wins the match!'],
    },
  },
  {
    id: 'trailer',
    name: 'Movie Trailer Guy',
    category: 'Comedy',
    tagline: 'Ultra-deep epic cinema narrator for every throw',
    pitch: 0.56,
    rate: 0.84,
    voiceHints: ['david', 'daniel', 'george', 'en-us'],
    lines: {
      game_on: ['In a world of tungsten and sisal... one match will decide it all. Game on.'],
      score_180: ['One man. Three darts. ONE HUNDRED AND EIGHTY. Coming this summer.'],
      score_140_plus: ['Against all odds... {score}.'],
      score_100_plus: ['The legend grows... {score}.'],
      score_60_plus: ['{score}. The tension rises.'],
      score_26: ['Twenty-six. Even heroes stumble in the dark.'],
      score_low: ['{score}. Everything is on the line.'],
      score_zero: ['Silence. Darkness. Zero points.'],
      bull: ['When destiny calls... bullseye.'],
      outer_bull: ['Twenty-five. Inches from immortality.'],
      miss: ['He reached for glory... and found the surround.'],
      bust: ['One dart too far. Busted.'],
      shanghai: ['The prophecy is fulfilled. Shanghai.'],
      leg_win: ['Chapter complete. {player} claims the leg.'],
      match_win: ['And in the end... only {player} remained standing.'],
    },
  },
  {
    id: 'butler',
    name: 'Posh British Butler',
    category: 'Comedy',
    tagline: 'Polite understatement & aristocratic disapproval',
    pitch: 0.94,
    rate: 0.92,
    voiceHints: ['daniel', 'george', 'arthur', 'en-gb'],
    lines: {
      game_on: ['Very good, sir. Shall we commence? Game on.'],
      score_180: ['Oh, splendidly thrown! One hundred and eighty, sir!'],
      score_140_plus: ['Most distinguished indeed. {score}.'],
      score_100_plus: ['Quite admirable. {score}.'],
      score_60_plus: ['A respectable {score}.'],
      score_26: ['Twenty-six. Perhaps a spot of tea before the next visit?'],
      score_low: ['A modest {score}. Never mind, chin up.'],
      score_zero: ['I am terribly sorry, that appears to be no score at all.'],
      bull: ['Magnificent. Dead center bullseye.'],
      outer_bull: ['Twenty-five. Very tidy indeed.'],
      miss: ['Oh dear. I shall fetch the plaster for the wall.'],
      bust: ['Terribly sorry, sir. I am afraid that is a bust.'],
      shanghai: ['Extraordinary! A Shanghai! Shall I chill the champagne?'],
      leg_win: ['Bravo! Game shot and the leg to {player}.'],
      match_win: ['Heartiest congratulations, {player}. A most refined victory.'],
    },
  },
];

export function getCallerProfile(id: string): CallerVoiceProfile {
  return CALLER_VOICE_DATABASE.find((c) => c.id === id) ?? CALLER_VOICE_DATABASE[0];
}

export function pickCallerLine(
  profile: CallerVoiceProfile,
  event: CallerEventType,
  vars: { score?: number; player?: string } = {}
): string {
  const pool = profile.lines[event];
  if (!pool || pool.length === 0) return vars.score !== undefined ? String(vars.score) : '';
  const template = pool[Math.floor(Math.random() * pool.length)];
  const score = vars.score ?? 0;
  return template
    .replace(/\{score\}/g, String(score))
    .replace(/\{rem\}/g, String(Math.max(0, score - 100)))
    .replace(/\{player\}/g, vars.player ?? 'Player');
}
