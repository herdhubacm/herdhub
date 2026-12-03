/**
 * Sample listings (Job - Mock Listings). Labeled walkthrough data, not inventory: every row is
 * saved with is_sample = true under the one sample account, shows a "Sample listing" badge and
 * can't be contacted. Loaded and removed from the admin dashboard.
 *
 * Photos are free Pexels photos (pexels.com/license: free to use, no credit needed). Each id is
 * fetched from images.pexels.com when the samples are loaded and stored once under samples/.
 * Every photo was looked at by hand: no people's faces, no shop signs, no readable ear tags.
 * Farm and processor names are plainly generic so none can match a real business.
 */

// Where the samples sit: [city, state, lat, lng]
const PLACES = {
  amarillo: ['Amarillo', 'TX', 35.22, -101.83], sanangelo: ['San Angelo', 'TX', 31.46, -100.44],
  woodward: ['Woodward', 'OK', 36.43, -99.39], dodge: ['Dodge City', 'KS', 37.75, -100.02],
  valentine: ['Valentine', 'NE', 42.87, -100.55], belle: ['Belle Fourche', 'SD', 44.67, -103.85],
  miles: ['Miles City', 'MT', 46.41, -105.84], torrington: ['Torrington', 'WY', 42.06, -104.18],
  sterling: ['Sterling', 'CO', 40.63, -103.21], joplin: ['Joplin', 'MO', 37.08, -94.51],
  creston: ['Creston', 'IA', 41.06, -94.36], bowling: ['Bowling Green', 'KY', 36.99, -86.44],
  columbia: ['Columbia', 'TN', 35.61, -87.04], okeechobee: ['Okeechobee', 'FL', 27.24, -80.83],
  cullman: ['Cullman', 'AL', 34.17, -86.84], dickinson: ['Dickinson', 'ND', 46.88, -102.79],
  twinfalls: ['Twin Falls', 'ID', 42.56, -114.46], clovis: ['Clovis', 'NM', 34.40, -103.21],
  searcy: ['Searcy', 'AR', 35.25, -91.74], staunton: ['Staunton', 'VA', 38.15, -79.07],
  marshfield: ['Marshfield', 'WI', 44.67, -90.17], lancaster: ['Lancaster', 'PA', 40.04, -76.31],
};

// Pexels photo ids by what they show
const PH = {
  blackBull: '40764779', blackBullTree: '16368667', simBull: '31649657', herefordBull: '41386242',
  blackCow: '27207621', blackCow2: '10357322', blackPair2: '7164014', herefordCow: '28424335',
  redCow: '39547551', hornedHereford: '41386200', redCow2: '7797637', charCows: '8428967',
  blackPen: '13542232', blackPen2: '5024793', corralHeifers: '17424802', brownCalf: '6422352',
  pairRed: '12429216', pairNursing: '13873378', pairBlack: '12174838', pairsMixed: '27207625',
  pairWhite: '33950070', pairChar: '37156143', feedersRed: '9491812', feedersMixed: '13592975',
  bottleCalf: '7479044', hutchCalf: '3094019', charCalf: '36927802', penCalf: '30442995',
  holstein1: '30982514', holstein2: '12128120', holstein3: '5633476', holstein4: '38948683', jerseys: '8487946',
  brahmanCows: '37885219', redBrahman: '22661418', whiteBrahman: '30978251',
  tractorBarn: '5827529', tractorHay: '19724712', oldTractors: '15811708',
  stockTrailers: '30253481', stockTrailerHorses: '1069722', horseTrailer: '12589287',
  salePens: '3680389',
  hayStack: '38834299', hayRound: '30238684', hayField: '289334', hayRow: '33766367', hayField2: '9198225',
  collieWorking: '7210713', collie2: '32606303', redCollie: '34363734', collie3: '32635798',
  beefMarbled: '36319691', beefBoard: '15508161', beefSteaks: '27603410', beefPepper: '618773',
  cooler: '41288580',
};

// Short helpers so each row reads like a listing
const L = (category, place, title, description, f = {}) => ({ category, place, title, description, ...f });

const LISTINGS = [
  // ── Bulls (10) ─────────────────────────────────────
  L('bulls', 'valentine', '2-year-old Black Angus bull, semen tested', 'Fertility tested this fall and ready for turnout. Raised on grass with a little cake in winter. Calm, easy to handle, sound feet. Dam is still in the herd at 9 years old.', { breed: 'Black Angus', price: 6500, price_type: 'per_head', age_months: 24, sex: 'bull', weight_lbs: 1850, bull_type: 'calving_ease', tier: 'ribeye', photos: [PH.blackBull, PH.blackBullTree] }),
  L('bulls', 'belle', 'Yearling Angus bulls, low birth weight', 'Five yearling bulls out of a heifer-bull program. Fed a growing ration, not pushed. Will be fertility tested before delivery. EPDs on request.', { breed: 'Black Angus', price: 5200, price_type: 'per_head', quantity: 5, age_months: 14, sex: 'bull', weight_lbs: 1250, bull_type: 'calving_ease', photos: [PH.blackBullTree] }),
  L('bulls', 'dodge', 'Purebred Simmental herd sire', '4-year-old Simmental, proven on our cows for two seasons. Calves came easy and weaned heavy. Selling only because we are keeping his daughters.', { breed: 'Simmental', price: 7800, price_type: 'obo', age_months: 48, sex: 'bull', weight_lbs: 2300, bull_type: 'terminal', tier: 'sirloin', photos: [PH.simBull] }),
  L('bulls', 'miles', 'Horned Hereford bull, 3 years old', 'Good-footed Hereford bull with plenty of length. Docile. Has run on rough ground his whole life. Passed his breeding soundness exam in October.', { breed: 'Hereford', price: 5800, price_type: 'per_head', age_months: 36, sex: 'bull', weight_lbs: 2050, bull_type: 'maternal', photos: [PH.herefordBull] }),
  L('bulls', 'creston', 'Angus bull for terminal cross', 'Big-ended Angus bull bred for growth. Calves are meant for the sale barn, not to keep back. Not for heifers.', { breed: 'Black Angus', price: 6000, price_type: 'negotiable', age_months: 30, sex: 'bull', weight_lbs: 2100, bull_type: 'terminal', photos: [PH.blackBull] }),
  L('bulls', 'columbia', 'Angus bulls, coming 2s', 'Three Angus bulls coming two this spring. Moderate frame, good disposition, raised on fescue. Tested and ready.', { breed: 'Black Angus', price: 5500, price_type: 'per_head', quantity: 3, age_months: 22, sex: 'bull', weight_lbs: 1700, bull_type: 'balanced', photos: [PH.blackBullTree, PH.blackBull] }),
  L('bulls', 'torrington', 'Hereford yearling bull, polled', 'Polled Hereford yearling with good pigment. Out of a cow that has never missed. Will hold him until spring for the right buyer.', { breed: 'Polled Hereford', price: 4800, price_type: 'per_head', age_months: 13, sex: 'bull', weight_lbs: 1150, bull_type: 'maternal', photos: [PH.herefordBull] }),
  L('bulls', 'woodward', 'SimAngus bull, balanced traits', 'Half Simmental, half Angus. Calves finish well and his daughters make good mothers. Sound and fertile.', { breed: 'SimAngus', price: 6200, price_type: 'per_head', age_months: 26, sex: 'bull', weight_lbs: 1900, bull_type: 'balanced', tier: 'sirloin', photos: [PH.simBull, PH.blackBull] }),
  L('bulls', 'twinfalls', 'Angus bull, big growth', 'Big-bodied Angus bull for putting pounds on calves. Best on mature cows. Has been around horses and dogs, quiet in the pen.', { breed: 'Black Angus', price: 6800, price_type: 'per_head', age_months: 34, sex: 'bull', weight_lbs: 2250, bull_type: 'terminal', photos: [PH.blackBull] }),
  L('bulls', 'dickinson', 'Two Angus bulls, priced to sell', 'Pair of 5-year-old Angus bulls. Still sound, still working. We are switching to a different program. Take one or both.', { breed: 'Black Angus', price: 4200, price_type: 'per_head', quantity: 2, age_months: 60, sex: 'bull', weight_lbs: 2200, photos: [PH.blackBullTree] }),

  // ── Bulls for Rent (6) ─────────────────────────────
  L('bull_rental', 'sanangelo', 'Angus bull for lease, 2027 season', 'Calving-ease Angus bull available for the spring breeding season. Passed his breeding soundness exam. We deliver within 100 miles.', { breed: 'Black Angus', price: 1200, price_type: 'per_season', age_months: 30, sex: 'bull', bull_type: 'calving_ease', tier: 'ribeye', rent_term: 'season', rent_bse: 'passed', rent_cows: 25, rent_delivery: ['owner_delivers'], photos: [PH.blackBull] }),
  L('bull_rental', 'joplin', 'Hereford bull to lease by the month', 'Polled Hereford bull, easy keeper. Lease by the month for fall calvers. You haul.', { breed: 'Hereford', price: 250, price_type: 'per_month', age_months: 40, sex: 'bull', bull_type: 'maternal', rent_term: 'months', rent_bse: 'passed', rent_cows: 30, rent_delivery: ['lessee_hauls'], photos: [PH.herefordBull] }),
  L('bull_rental', 'bowling', 'SimAngus bull for lease, per cow', 'Balanced SimAngus bull. We charge by the cow he covers. Can deliver or you can pick up.', { breed: 'SimAngus', price: 45, price_type: 'per_cow', age_months: 36, sex: 'bull', bull_type: 'balanced', tier: 'sirloin', rent_term: 'season', rent_bse: 'passed', rent_cows: 35, rent_delivery: ['owner_delivers', 'lessee_hauls'], photos: [PH.simBull] }),
  L('bull_rental', 'cullman', 'Young Angus bull for a small herd', 'Coming 2-year-old Angus for a small herd of 15 to 20 cows. Gentle enough for a first-time lessee.', { breed: 'Black Angus', price: 900, price_type: 'per_season', age_months: 22, sex: 'bull', bull_type: 'calving_ease', rent_term: 'season', rent_bse: 'not_tested', rent_cows: 18, rent_delivery: ['lessee_hauls'], photos: [PH.blackBullTree] }),
  L('bull_rental', 'okeechobee', 'Brahman bull for lease, year-round', 'Red Brahman bull that handles heat and bugs. Lease for a year. Owner delivers in South Florida.', { breed: 'Brahman', price: 2400, price_type: 'fixed', age_months: 48, sex: 'bull', bull_type: 'maternal', rent_term: 'year', rent_bse: 'passed', rent_cows: 30, rent_delivery: ['owner_delivers'], photos: [PH.redBrahman] }),
  L('bull_rental', 'searcy', 'Simmental bull for lease, flexible terms', 'Terminal Simmental bull for growthy calves. Terms are flexible, call to work it out.', { breed: 'Simmental', price: 1000, price_type: 'per_season', age_months: 38, sex: 'bull', bull_type: 'terminal', rent_term: 'flexible', rent_bse: 'passed', rent_cows: 30, rent_delivery: ['owner_delivers', 'lessee_hauls'], photos: [PH.simBull] }),

  // ── Bucking Bulls (3) ──────────────────────────────
  L('bucking_bulls', 'amarillo', 'Brahman-cross bucking bull prospect', 'Coming 3-year-old with a dummy-bucking history. Turns back and stays honest. Video on request.', { breed: 'Brahman Cross', price: 7500, price_type: 'negotiable', age_months: 32, sex: 'bull', photos: [PH.redBrahman] }),
  L('bucking_bulls', 'clovis', 'Futurity-age bucking bull', 'Registered bucking bull, futurity age. Hauls well and stays sound. Papers in hand.', { breed: 'American Bucking Bull', price: 12000, price_type: 'obo', age_months: 26, sex: 'bull', tier: 'sirloin', photos: [PH.redBrahman] }),
  L('bucking_bulls', 'woodward', 'Retired bucking bull, breeding prospect', 'Retired from the arena after four seasons. Good blood for raising your own. Still has his manners.', { breed: 'Brahman Cross', price: 5000, price_type: 'per_head', age_months: 84, sex: 'bull', photos: [PH.blackBullTree] }),

  // ── Bred Heifers (8) ───────────────────────────────
  L('bred_heifers', 'valentine', '40 black bred heifers, AI bred', '40 head of black heifers AI bred to a calving-ease sire, cleaned up with an Angus bull. Preg checked and sorted to calve in a 45-day window starting Feb 20.', { breed: 'Black Angus', price: 3900, price_type: 'per_head', quantity: 40, weight_lbs: 1050, age_months: 22, sex: 'heifer', tier: 'ribeye', photos: [PH.blackPen, PH.blackCow] }),
  L('bred_heifers', 'belle', 'Red Angus bred heifers, March calvers', 'Home-raised Red Angus heifers. Bred to a low-birthweight Red Angus bull. Bangs vaccinated.', { breed: 'Red Angus', price: 3700, price_type: 'per_head', quantity: 22, weight_lbs: 1000, age_months: 22, sex: 'heifer', photos: [PH.redCow, PH.corralHeifers] }),
  L('bred_heifers', 'joplin', 'Black baldy bred heifers', 'Hereford-Angus cross heifers, bred Angus. Good uddered, gentle. Raised on fescue and hay.', { breed: 'Black Baldy', price: 3600, price_type: 'per_head', quantity: 18, weight_lbs: 975, age_months: 21, sex: 'heifer', photos: [PH.blackCow2] }),
  L('bred_heifers', 'sterling', 'Bred heifers by the load', 'A load of black heifers bred to calve in April. All shots current. Can sort into smaller groups.', { breed: 'Black Angus', price: 3850, price_type: 'per_head', quantity: 65, weight_lbs: 1025, age_months: 22, sex: 'heifer', tier: 'sirloin', photos: [PH.blackPen2] }),
  L('bred_heifers', 'columbia', 'Charolais-cross bred heifers', 'Smoky and white heifers bred to an Angus bull. Plenty of frame. Calving starts mid-March.', { breed: 'Charolais Cross', price: 3500, price_type: 'per_head', quantity: 12, weight_lbs: 1050, age_months: 23, sex: 'heifer', photos: [PH.charCows] }),
  L('bred_heifers', 'miles', 'Hereford bred heifers, ranch raised', 'Ranch-raised Hereford heifers bred to a polled Hereford bull. Used to big country and cold winters.', { breed: 'Hereford', price: 3650, price_type: 'per_head', quantity: 30, weight_lbs: 1000, age_months: 22, sex: 'heifer', photos: [PH.herefordCow] }),
  L('bred_heifers', 'creston', 'Small group of bred heifers', 'Eight black heifers for a small operation. Bred to a calving-ease Angus. Easy to handle.', { breed: 'Black Angus', price: 3800, price_type: 'per_head', quantity: 8, weight_lbs: 990, age_months: 22, sex: 'heifer', photos: [PH.blackCow] }),
  L('bred_heifers', 'staunton', 'Bred heifers, fall calvers', 'Black heifers bred for September calving. Raised on Shenandoah Valley grass.', { breed: 'Black Angus', price: 3700, price_type: 'per_head', quantity: 15, weight_lbs: 1000, age_months: 20, sex: 'heifer', photos: [PH.blackCow2, PH.blackPair2] }),

  // ── Bred Cows (6) ──────────────────────────────────
  L('bred_cows', 'woodward', 'Young bred cows, 3 to 5 years', 'Black and black baldy cows, 3 to 5 years old, bred back to Angus bulls. Calving in March and April.', { breed: 'Black Angus', price: 3400, price_type: 'per_head', quantity: 35, weight_lbs: 1250, age_months: 48, sex: 'cow', tier: 'sirloin', photos: [PH.blackPair2, PH.blackCow] }),
  L('bred_cows', 'dodge', 'Bred cows, solid-mouth', 'Solid-mouth cows bred Charolais. Raised a calf every year. Selling down because of grass.', { breed: 'Mixed', price: 2900, price_type: 'per_head', quantity: 25, weight_lbs: 1300, age_months: 84, sex: 'cow', photos: [PH.blackCow2] }),
  L('bred_cows', 'dickinson', 'Hereford bred cows', 'Hereford cows bred back to a Hereford bull. Good mothers, wean big calves.', { breed: 'Hereford', price: 3100, price_type: 'per_head', quantity: 20, weight_lbs: 1350, age_months: 72, sex: 'cow', photos: [PH.hornedHereford, PH.herefordCow] }),
  L('bred_cows', 'bowling', 'Bred cows, short-term keepers', 'Older bred cows, broken-mouth but in good flesh. Priced for someone who wants one more calf out of them.', { breed: 'Mixed', price: 1900, price_type: 'per_head', quantity: 14, weight_lbs: 1250, age_months: 120, sex: 'cow', photos: [PH.redCow2] }),
  L('bred_cows', 'cullman', 'Red Angus bred cows', 'Red Angus cows, 4 to 6 years, bred Red Angus. Easy calving, good dispositions.', { breed: 'Red Angus', price: 3300, price_type: 'per_head', quantity: 10, weight_lbs: 1200, age_months: 60, sex: 'cow', photos: [PH.redCow] }),
  L('bred_cows', 'okeechobee', 'Brangus bred cows', 'Brangus cows that handle Florida heat. Bred Brangus. Preg checked 5 to 6 months.', { breed: 'Brangus', price: 3000, price_type: 'per_head', quantity: 40, weight_lbs: 1150, age_months: 60, sex: 'cow', photos: [PH.brahmanCows] }),

  // ── Open Heifers (6) ───────────────────────────────
  L('open_heifers', 'valentine', 'Replacement heifers, ready to breed', 'Black heifers out of a cow herd we have built for 20 years. Pelvic measured and ready for breeding season.', { breed: 'Black Angus', price: 2600, price_type: 'per_head', quantity: 30, weight_lbs: 850, age_months: 13, sex: 'heifer', tier: 'ribeye', photos: [PH.blackPen] }),
  L('open_heifers', 'creston', 'Open heifers, red and black', 'Mixed red and black heifers off the cow. Weaned 60 days, bunk broke, all shots.', { breed: 'Angus Cross', price: 3.10, price_type: 'per_lb', quantity: 24, weight_lbs: 650, age_months: 9, sex: 'heifer', photos: [PH.corralHeifers] }),
  L('open_heifers', 'joplin', 'Charolais-cross heifers', 'White and smoky heifers, good for replacements or to feed. Weaned and vaccinated.', { breed: 'Charolais Cross', price: 2400, price_type: 'per_head', quantity: 16, weight_lbs: 700, age_months: 10, sex: 'heifer', photos: [PH.charCows] }),
  L('open_heifers', 'sanangelo', 'Hereford heifers, home raised', 'Horned Hereford heifers raised on native grass. Good for building a Hereford herd.', { breed: 'Hereford', price: 2300, price_type: 'per_head', quantity: 12, weight_lbs: 750, age_months: 12, sex: 'heifer', photos: [PH.hornedHereford] }),
  L('open_heifers', 'staunton', 'A few open heifers for a small herd', 'Five black heifers for someone getting started. Gentle and halter started.', { breed: 'Black Angus', price: 2500, price_type: 'per_head', quantity: 5, weight_lbs: 800, age_months: 12, sex: 'heifer', photos: [PH.blackCow] }),
  L('open_heifers', 'twinfalls', 'Yearling heifers by the pen', 'A pen of black yearling heifers, sorted for size. Price per hundredweight.', { breed: 'Black Angus', price: 310, price_type: 'per_cwt', quantity: 48, weight_lbs: 800, age_months: 14, sex: 'heifer', photos: [PH.blackPen2] }),

  // ── Open Cows (4) ──────────────────────────────────
  L('open_cows', 'dodge', 'Open cows, good flesh', 'Open cows that came up empty at preg check. Good flesh, good feet. Could go back to the bull or to town.', { breed: 'Mixed', price: 1.45, price_type: 'per_lb', quantity: 18, weight_lbs: 1300, age_months: 84, sex: 'cow', photos: [PH.blackCow2] }),
  L('open_cows', 'columbia', 'Young open cows to rebreed', 'Three young cows that lost calves this spring. Sound and ready to rebreed.', { breed: 'Black Angus', price: 2100, price_type: 'per_head', quantity: 3, weight_lbs: 1150, age_months: 42, sex: 'cow', photos: [PH.blackCow] }),
  L('open_cows', 'clovis', 'Open Hereford cows', 'Open Hereford cows, mixed ages. Sold as is.', { breed: 'Hereford', price: 1.40, price_type: 'per_lb', quantity: 9, weight_lbs: 1250, age_months: 96, sex: 'cow', photos: [PH.herefordCow] }),
  L('open_cows', 'searcy', 'Open red cows', 'Red cows, open, 5 to 8 years. Good dispositions.', { breed: 'Red Angus', price: 1900, price_type: 'per_head', quantity: 6, weight_lbs: 1200, age_months: 78, sex: 'cow', photos: [PH.redCow2] }),

  // ── Cow-Calf Pairs (8) ─────────────────────────────
  L('cow_calf_pairs', 'joplin', 'Black pairs, calves at side', 'Young black cows with March calves at side. Cows exposed back to Angus bulls. Calves are worked.', { breed: 'Black Angus', price: 4600, price_type: 'per_pair', quantity: 20, age_months: 60, sex: 'cow', tier: 'ribeye', photos: [PH.pairBlack, PH.pairsMixed] }),
  L('cow_calf_pairs', 'bowling', 'Red Angus pairs', 'Red Angus cows with heifer and bull calves at side. Calves 60 to 90 days old.', { breed: 'Red Angus', price: 4300, price_type: 'per_pair', quantity: 12, age_months: 54, sex: 'cow', photos: [PH.pairRed, PH.pairNursing] }),
  L('cow_calf_pairs', 'creston', 'Pairs, mixed colors', 'Mixed-color cows with calves at side. A solid set of commercial pairs.', { breed: 'Mixed', price: 3900, price_type: 'per_pair', quantity: 25, age_months: 72, sex: 'cow', photos: [PH.pairsMixed] }),
  L('cow_calf_pairs', 'sterling', 'Charolais pairs', 'White cows with Charolais-cross calves. Big-framed cows that milk.', { breed: 'Charolais', price: 4100, price_type: 'per_pair', quantity: 10, age_months: 66, sex: 'cow', photos: [PH.pairChar, PH.pairWhite] }),
  L('cow_calf_pairs', 'torrington', 'Young pairs, 3-year-olds', 'Second-calf cows with calves at side. Exposed back. Gentle set.', { breed: 'Black Angus', price: 4700, price_type: 'per_pair', quantity: 15, age_months: 36, sex: 'cow', tier: 'sirloin', photos: [PH.pairBlack] }),
  L('cow_calf_pairs', 'cullman', 'Small set of pairs', 'Six pairs for a small place. Cows are easy to work, calves are weaned-ready this fall.', { breed: 'Angus Cross', price: 4000, price_type: 'per_pair', quantity: 6, age_months: 60, sex: 'cow', photos: [PH.pairNursing] }),
  L('cow_calf_pairs', 'staunton', 'Fall pairs', 'Fall-calving cows with September calves. Bred back for next fall.', { breed: 'Black Angus', price: 4400, price_type: 'per_pair', quantity: 18, age_months: 66, sex: 'cow', photos: [PH.pairBlack, PH.blackPair2] }),
  L('cow_calf_pairs', 'miles', 'Hereford pairs', 'Hereford cows with Hereford calves. Range raised.', { breed: 'Hereford', price: 4200, price_type: 'per_pair', quantity: 22, age_months: 72, sex: 'cow', photos: [PH.hornedHereford] }),

  // ── Feeder & Stocker (10) ──────────────────────────
  L('feeder_stocker', 'woodward', '500-weight steers, weaned 45 days', 'A load of black steers weaned 45 days, bunk broke, two rounds of shots. Off native grass.', { breed: 'Black Angus', price: 395, price_type: 'per_cwt', quantity: 80, weight_lbs: 525, age_months: 8, sex: 'steer', tier: 'ribeye', photos: [PH.blackPen, PH.feedersMixed] }),
  L('feeder_stocker', 'dodge', 'Yearling steers off wheat', 'Yearling steers coming off wheat pasture. Ready for the feedyard.', { breed: 'Angus Cross', price: 345, price_type: 'per_cwt', quantity: 120, weight_lbs: 850, age_months: 14, sex: 'steer', tier: 'sirloin', photos: [PH.feedersMixed] }),
  L('feeder_stocker', 'columbia', 'Mixed steers and heifers', 'Mixed set of steers and heifers, 450 to 550 pounds. Fresh off the cow.', { breed: 'Mixed', price: 3.75, price_type: 'per_lb', quantity: 34, weight_lbs: 500, age_months: 7, sex: 'steer', photos: [PH.feedersRed] }),
  L('feeder_stocker', 'joplin', 'Stocker steers for grass', 'Light stocker steers for spring grass. Worked and ready to go out.', { breed: 'Mixed', price: 410, price_type: 'per_cwt', quantity: 60, weight_lbs: 425, age_months: 6, sex: 'steer', photos: [PH.blackPen2] }),
  L('feeder_stocker', 'valentine', 'Heavy feeder heifers', 'A load of black heifers, 750 to 800 pounds. Spayed.', { breed: 'Black Angus', price: 330, price_type: 'per_cwt', quantity: 70, weight_lbs: 775, age_months: 13, sex: 'heifer', photos: [PH.blackPen] }),
  L('feeder_stocker', 'amarillo', 'Feeder steers, video lot', 'Steers to be delivered in March. Weigh-up on the ranch scale with a 2 percent shrink.', { breed: 'Angus Cross', price: 350, price_type: 'per_cwt', quantity: 150, weight_lbs: 800, age_months: 12, sex: 'steer', photos: [PH.feedersMixed, PH.blackPen2] }),
  L('feeder_stocker', 'bowling', 'Red steers, preconditioned', 'Red and red baldy steers, preconditioned 60 days. Good health history.', { breed: 'Red Angus Cross', price: 3.60, price_type: 'per_lb', quantity: 40, weight_lbs: 600, age_months: 9, sex: 'steer', photos: [PH.feedersRed] }),
  L('feeder_stocker', 'searcy', 'Small lot of feeder calves', 'Twelve calves, mixed sex, about 450 pounds. Good for a small backgrounding pen.', { breed: 'Mixed', price: 3.80, price_type: 'per_lb', quantity: 12, weight_lbs: 450, age_months: 6, sex: 'calf', photos: [PH.brownCalf] }),
  L('feeder_stocker', 'sterling', 'Holstein steers', 'Holstein steers, 400 to 450 pounds. Started on feed.', { breed: 'Holstein', price: 280, price_type: 'per_cwt', quantity: 55, weight_lbs: 425, age_months: 5, sex: 'steer', photos: [PH.holstein3] }),
  L('feeder_stocker', 'cullman', 'Black steers, weaned', 'Weaned black steers off a single ranch. Knife cut, dehorned, shots current.', { breed: 'Black Angus', price: 3.85, price_type: 'per_lb', quantity: 22, weight_lbs: 550, age_months: 8, sex: 'steer', photos: [PH.blackPen2] }),

  // ── Fat Cattle (4) ─────────────────────────────────
  L('fat_cattle', 'creston', 'Finished steers, ready now', 'Choice-grading black steers, finished on corn. Ready to go.', { breed: 'Black Angus', price: 235, price_type: 'per_cwt', quantity: 40, weight_lbs: 1450, age_months: 18, sex: 'steer', photos: [PH.feedersMixed] }),
  L('fat_cattle', 'dodge', 'Fat heifers by the pen', 'A pen of finished heifers off feed 150 days.', { breed: 'Angus Cross', price: 232, price_type: 'per_cwt', quantity: 60, weight_lbs: 1300, age_months: 18, sex: 'heifer', photos: [PH.blackPen] }),
  L('fat_cattle', 'valentine', 'Grass-finished steers', 'Grass-finished steers for a freezer beef program or direct sale. Never on grain.', { breed: 'Red Angus', price: 2.10, price_type: 'per_lb', quantity: 8, weight_lbs: 1150, age_months: 24, sex: 'steer', photos: [PH.redCow2] }),
  L('fat_cattle', 'marshfield', 'Fed Holstein steers', 'Fed Holstein steers, ready for harvest.', { breed: 'Holstein', price: 205, price_type: 'per_cwt', quantity: 30, weight_lbs: 1400, age_months: 16, sex: 'steer', photos: [PH.holstein2] }),

  // ── Bottle Calves (4) ──────────────────────────────
  L('bottle_calves', 'marshfield', 'Holstein bull calves', 'Holstein bull calves, 1 to 2 weeks old, on the bottle. Got colostrum.', { breed: 'Holstein', price: 450, price_type: 'per_head', quantity: 6, age_months: 0, sex: 'calf', photos: [PH.hutchCalf] }),
  L('bottle_calves', 'lancaster', 'Beef-cross bottle calves', 'Angus-on-Holstein calves off a dairy. Drinking well.', { breed: 'Angus x Holstein', price: 650, price_type: 'per_head', quantity: 4, age_months: 0, sex: 'calf', photos: [PH.bottleCalf] }),
  L('bottle_calves', 'twinfalls', 'Jersey heifer calves', 'Jersey heifer calves for a family milk cow or a small dairy.', { breed: 'Jersey', price: 300, price_type: 'per_head', quantity: 3, age_months: 0, sex: 'calf', photos: [PH.penCalf] }),
  L('bottle_calves', 'creston', 'Orphan beef calf', 'One orphan Charolais-cross heifer calf, three weeks old, taking the bottle.', { breed: 'Charolais Cross', price: 500, price_type: 'fixed', quantity: 1, age_months: 1, sex: 'calf', photos: [PH.charCalf] }),

  // ── Showstock (4) ──────────────────────────────────
  L('showstock', 'creston', 'Club calf steer prospect', 'Black steer prospect with plenty of hair and bone. Halter broke.', { breed: 'Club Calf', price: 3500, price_type: 'negotiable', quantity: 1, weight_lbs: 650, age_months: 7, sex: 'steer', tier: 'sirloin', photos: [PH.blackCow2] }),
  L('showstock', 'sterling', 'Hereford show heifer', 'Registered Hereford heifer, shown twice this summer. Ready for the junior shows.', { breed: 'Hereford', price: 4000, price_type: 'obo', quantity: 1, weight_lbs: 900, age_months: 14, sex: 'heifer', photos: [PH.herefordCow] }),
  L('showstock', 'columbia', 'Angus heifer prospect', 'Registered Angus heifer prospect, tame and easy to work with.', { breed: 'Black Angus', price: 3200, price_type: 'per_head', quantity: 1, weight_lbs: 700, age_months: 9, sex: 'heifer', photos: [PH.blackCow] }),
  L('showstock', 'amarillo', 'Charolais show steer', 'Charolais steer that has been worked every day. Ready for county fair season.', { breed: 'Charolais', price: 2800, price_type: 'per_head', quantity: 1, weight_lbs: 800, age_months: 10, sex: 'steer', photos: [PH.charCalf] }),

  // ── Dairy (4) ──────────────────────────────────────
  L('dairy', 'marshfield', 'Springing Holstein heifers', 'Holstein heifers due in 30 to 60 days. Genomic tested.', { breed: 'Holstein', price: 3200, price_type: 'per_head', quantity: 15, weight_lbs: 1300, age_months: 24, sex: 'heifer', tier: 'sirloin', photos: [PH.holstein1, PH.holstein4] }),
  L('dairy', 'lancaster', 'Jersey cows in milk', 'Jersey cows in second and third lactation. Selling the whole string.', { breed: 'Jersey', price: 2600, price_type: 'per_head', quantity: 20, weight_lbs: 950, age_months: 54, sex: 'cow', photos: [PH.jerseys] }),
  L('dairy', 'twinfalls', 'Holstein cows, fresh', 'Fresh Holstein cows, milking well.', { breed: 'Holstein', price: 3000, price_type: 'per_head', quantity: 25, weight_lbs: 1450, age_months: 48, sex: 'cow', photos: [PH.holstein2] }),
  L('dairy', 'staunton', 'Family milk cow', 'Gentle Holstein cow, hand milked twice a day. Good for a family.', { breed: 'Holstein', price: 2200, price_type: 'fixed', quantity: 1, weight_lbs: 1350, age_months: 60, sex: 'cow', photos: [PH.holstein3] }),

  // ── Embryos (3) and Semen (3): photo is the sire ───
  L('embryos', 'valentine', 'Angus embryos, calving-ease mating', 'Frozen Angus embryos from a calving-ease mating. Grade 1. Pictured: the sire.', { breed: 'Black Angus', price: 650, price_type: 'each', quantity: 10, photos: [PH.blackBull] }),
  L('embryos', 'miles', 'Hereford embryos', 'Polled Hereford embryos, frozen. Pictured: the sire.', { breed: 'Hereford', price: 550, price_type: 'each', quantity: 8, photos: [PH.herefordBull] }),
  L('embryos', 'dodge', 'Simmental embryos', 'Purebred Simmental embryos out of a top cow. Pictured: the sire.', { breed: 'Simmental', price: 600, price_type: 'each', quantity: 6, photos: [PH.simBull] }),
  L('semen', 'belle', 'Angus semen, calving-ease bull', 'Semen straws from a calving-ease Angus bull. Stored in our tank. Pictured: the bull.', { breed: 'Black Angus', price: 30, price_type: 'each', quantity: 50, photos: [PH.blackBullTree] }),
  L('semen', 'torrington', 'Hereford semen straws', 'Polled Hereford semen, 40 straws. Pictured: the bull.', { breed: 'Hereford', price: 25, price_type: 'each', quantity: 40, photos: [PH.herefordBull] }),
  L('semen', 'woodward', 'Simmental semen', 'Simmental semen for terminal crosses. Pictured: the bull.', { breed: 'Simmental', price: 22, price_type: 'each', quantity: 60, photos: [PH.simBull] }),

  // ── Full Herd (3) ──────────────────────────────────
  L('full_herd', 'miles', 'Complete cow herd dispersal', '120 black and black baldy cows with bulls. Selling as one lot. Records available.', { breed: 'Black Angus', price: 3300, price_type: 'per_head', quantity: 120, sex: 'cow', tier: 'sirloin', photos: [PH.blackPen, PH.pairBlack] }),
  L('full_herd', 'searcy', 'Small herd, everything goes', '22 cows, 2 bulls and this year\'s calves. Retiring.', { breed: 'Mixed', price: 85000, price_type: 'fixed', quantity: 46, sex: 'cow', photos: [PH.pairsMixed] }),
  L('full_herd', 'okeechobee', 'Brangus herd for sale', 'Brangus cows with calves and two bulls. Selling together.', { breed: 'Brangus', price: 3000, price_type: 'per_head', quantity: 60, sex: 'cow', photos: [PH.brahmanCows] }),

  // ── Equipment (6) ──────────────────────────────────
  L('equipment', 'creston', 'Loader tractor with bale spear', 'Utility tractor with loader and bale spear. Runs good, used every day this winter.', { price: 38000, price_type: 'obo', quantity: 1, tier: 'sirloin', photos: [PH.tractorHay] }),
  L('equipment', 'staunton', 'Older tractor, barn kept', 'Older utility tractor, kept inside. Good for feeding hay.', { price: 9500, price_type: 'negotiable', quantity: 1, photos: [PH.tractorBarn] }),
  L('equipment', 'dickinson', 'Two antique tractors', 'Two antique tractors for parts or restoring. Sold together.', { price: 4000, price_type: 'fixed', quantity: 2, photos: [PH.oldTractors] }),
  L('equipment', 'valentine', 'Bale bed and loader tractor', 'Tractor and bale-hauling setup. Selling because we bought a bale bed for the pickup.', { price: 42000, price_type: 'obo', quantity: 1, photos: [PH.tractorHay] }),
  L('equipment', 'bowling', 'Feed wagon and tractor', 'Tractor with a feed wagon. Can sell separately.', { price: 21000, price_type: 'negotiable', quantity: 1, photos: [PH.tractorBarn] }),
  L('equipment', 'clovis', 'Tractor for parts', 'Non-running tractor. Good tires.', { price: 2500, price_type: 'fixed', quantity: 1, photos: [PH.oldTractors] }),

  // ── Trailers (5) ───────────────────────────────────
  L('trailers', 'amarillo', '24-foot gooseneck stock trailer', 'Aluminum gooseneck stock trailer, two compartments. New floor last year.', { price: 26000, price_type: 'obo', quantity: 1, tier: 'sirloin', photos: [PH.stockTrailerHorses] }),
  L('trailers', 'torrington', 'Two stock trailers', 'Two steel stock trailers. Take one or both.', { price: 9500, price_type: 'each', quantity: 2, photos: [PH.stockTrailers] }),
  L('trailers', 'staunton', '2-horse bumper-pull trailer', 'Small 2-horse trailer, good for hauling a calf or two.', { price: 5500, price_type: 'fixed', quantity: 1, photos: [PH.horseTrailer] }),
  L('trailers', 'sanangelo', '20-foot stock trailer', 'Steel bumper-pull stock trailer. Solid floor, good tires.', { price: 7800, price_type: 'negotiable', quantity: 1, photos: [PH.stockTrailers] }),
  L('trailers', 'miles', 'Gooseneck stock trailer, aluminum', '20-foot aluminum gooseneck. Used on the ranch, never on the road for hire.', { price: 21000, price_type: 'obo', quantity: 1, photos: [PH.stockTrailerHorses] }),

  // ── Chutes & Pens (4) ──────────────────────────────
  L('chutes_pens', 'dodge', 'Portable corral panels', 'Thirty 12-foot portable panels with a walk-through gate.', { price: 4500, price_type: 'fixed', quantity: 30, photos: [PH.salePens] }),
  L('chutes_pens', 'joplin', 'Working pens and alley', 'Complete set of working pens and an alley. You take down and haul.', { price: 6500, price_type: 'obo', quantity: 1, photos: [PH.corralHeifers] }),
  L('chutes_pens', 'woodward', 'Pipe pens, sale-barn style', 'Pipe pens taken out of an old sale barn. Plenty of gates.', { price: 8000, price_type: 'negotiable', quantity: 1, photos: [PH.salePens] }),
  L('chutes_pens', 'columbia', 'Corral with loading area', 'Corral panels and a loading area set up for a small herd.', { price: 3500, price_type: 'fixed', quantity: 1, photos: [PH.blackPen2] }),

  // ── Feed & Hay (6) ─────────────────────────────────
  L('feed_hay', 'valentine', 'Round bales, grass hay', 'Net-wrapped round bales of grass hay, about 1,300 pounds each. Stored outside.', { price: 85, price_type: 'each', quantity: 300, tier: 'sirloin', photos: [PH.hayRound, PH.hayStack] }),
  L('feed_hay', 'creston', 'Alfalfa mix round bales', 'Alfalfa-grass round bales, second cutting. Tested at 16 percent protein.', { price: 110, price_type: 'each', quantity: 150, photos: [PH.hayRow] }),
  L('feed_hay', 'bowling', 'Fescue hay', 'Fescue round bales, cut in June. Stored under a barn.', { price: 55, price_type: 'each', quantity: 200, photos: [PH.hayField2] }),
  L('feed_hay', 'dickinson', 'Straw bales', 'Wheat straw round bales for bedding.', { price: 40, price_type: 'each', quantity: 250, photos: [PH.hayField] }),
  L('feed_hay', 'twinfalls', 'Alfalfa hay by the ton', 'Dairy-quality alfalfa, sold by the ton. Delivery available.', { price: 240, price_type: 'fixed', quantity: 100, photos: [PH.hayStack] }),
  L('feed_hay', 'sanangelo', 'Coastal hay, square bales', 'Coastal bermuda small squares. Horse quality.', { price: 12, price_type: 'each', quantity: 800, photos: [PH.hayField2] }),

  // ── Working Dogs (4) ───────────────────────────────
  L('working_dogs', 'belle', 'Started Border Collie', 'Two-year-old Border Collie, started on cattle. Gathers and drives.', { breed: 'Border Collie', price: 2500, price_type: 'fixed', quantity: 1, tier: 'sirloin', photos: [PH.collieWorking] }),
  L('working_dogs', 'staunton', 'Border Collie pups', 'Border Collie pups out of working parents. Ready in January.', { breed: 'Border Collie', price: 600, price_type: 'each', quantity: 5, photos: [PH.collie2, PH.collie3] }),
  L('working_dogs', 'twinfalls', 'Red Border Collie, finished', 'Finished cow dog, works close and listens. Good with kids.', { breed: 'Border Collie', price: 4500, price_type: 'obo', quantity: 1, photos: [PH.redCollie] }),
  L('working_dogs', 'searcy', 'Young cow dog prospect', 'One-year-old prospect showing plenty of interest in cattle.', { breed: 'Border Collie', price: 1200, price_type: 'fixed', quantity: 1, photos: [PH.collie3] }),

  // ── Buy Beef / Farm to Table (6) ───────────────────
  L('farm_to_table', 'valentine', 'Grass-fed beef by the quarter, half or whole', 'Grass-fed and grass-finished beef. Reserve a quarter, half or whole. Processed at a USDA plant.', { farm_name: 'Sample Farm, Nebraska', price: 6.25, price_type: 'per_lb_hanging', farm_proteins: ['beef'], farm_product_forms: ['quarter_animal', 'half_animal', 'whole_animal'], farm_production_methods: ['grass_fed', 'no_hormones'], farm_processing: ['usda_inspected'], farm_delivery: ['farm_pickup'], farm_availability: 'pre_order', photos: [PH.beefMarbled, PH.beefBoard] }),
  L('farm_to_table', 'columbia', 'Freezer beef, grain-finished', 'Angus beef finished on grain. Halves and quarters. Pick up at the locker.', { farm_name: 'Sample Farm, Tennessee', price: 5.75, price_type: 'per_lb_hanging', farm_proteins: ['beef'], farm_product_forms: ['half_animal', 'quarter_animal'], farm_production_methods: ['grass_grain_finished'], farm_processing: ['custom_exempt'], farm_delivery: ['farm_pickup'], farm_availability: 'ready_now', photos: [PH.beefSteaks] }),
  L('farm_to_table', 'creston', 'Steaks and ground beef boxes', 'Custom boxes of steaks and ground beef. Local delivery.', { farm_name: 'Sample Farm, Iowa', price: 9.5, price_type: 'per_lb', farm_proteins: ['beef'], farm_product_forms: ['custom_cuts', 'bulk_ground'], farm_production_methods: ['pasture_raised'], farm_processing: ['usda_inspected'], farm_delivery: ['local_delivery', 'farm_pickup'], farm_availability: 'ready_now', photos: [PH.beefPepper, PH.beefBoard] }),
  L('farm_to_table', 'staunton', 'Wagyu-cross beef', 'Wagyu-cross beef, raised on grass and finished on grain.', { farm_name: 'Sample Farm, Virginia', price: 14, price_type: 'per_lb', farm_proteins: ['wagyu_beef'], farm_product_forms: ['specialty_cuts', 'custom_cuts'], farm_production_methods: ['grass_grain_finished', 'no_hormones'], farm_processing: ['usda_inspected'], farm_delivery: ['ships_regional'], farm_availability: 'seasonal', photos: [PH.beefMarbled] }),
  L('farm_to_table', 'amarillo', 'Bulk ground beef', 'Ground beef in 1-pound packs, by the 25-pound box.', { farm_name: 'Sample Farm, Texas', price: 7, price_type: 'per_lb', farm_proteins: ['beef'], farm_product_forms: ['bulk_ground'], farm_production_methods: ['grain_fed'], farm_processing: ['usda_inspected'], farm_delivery: ['farm_pickup', 'local_delivery'], farm_availability: 'ready_now', photos: [PH.beefSteaks] }),
  L('farm_to_table', 'bowling', 'Live steer to the locker', 'Buy a finished steer and we haul him to the locker. You pay processing.', { farm_name: 'Sample Farm, Kentucky', price: 2.4, price_type: 'per_lb', farm_proteins: ['beef'], farm_product_forms: ['live_to_locker', 'whole_animal'], farm_production_methods: ['grass_grain_finished'], farm_processing: ['custom_exempt', 'buyer_arranges'], farm_delivery: ['farm_pickup'], farm_availability: 'seasonal', photos: [PH.feedersRed] }),

  // ── Processors and Lockers (4) ─────────────────────
  L('processors', 'creston', 'Sample Locker, custom exempt', 'Custom-exempt beef and hog processing. Cut, wrap and freeze. Booking spring dates now.', { proc_inspection: ['custom_exempt'], proc_species: ['beef', 'hogs'], proc_services: ['slaughter', 'cut_wrap', 'vacuum_pack'], proc_lead_weeks: 8, proc_capacity: 12, proc_haul: true, photos: [PH.cooler] }),
  L('processors', 'columbia', 'Sample Processing, USDA inspected', 'USDA-inspected plant for beef, sheep and goats. Sausage and smoking.', { proc_inspection: ['usda'], proc_species: ['beef', 'sheep_goats'], proc_services: ['slaughter', 'cut_wrap', 'sausage', 'smoking_curing'], proc_lead_weeks: 16, proc_capacity: 30, proc_haul: false, photos: [PH.beefMarbled] }),
  L('processors', 'valentine', 'Sample Mobile Slaughter', 'Mobile slaughter on your place, then cut and wrap at our shop.', { proc_inspection: ['custom_exempt'], proc_species: ['beef', 'bison'], proc_services: ['mobile_slaughter', 'cut_wrap'], proc_lead_weeks: 4, proc_capacity: 6, proc_haul: false, photos: [PH.cooler] }),
  L('processors', 'twinfalls', 'Sample Meats, state inspected', 'State-inspected processing with dry aging. Beef and deer.', { proc_inspection: ['state'], proc_species: ['beef', 'deer_game'], proc_services: ['cut_wrap', 'dry_aging', 'vacuum_pack'], proc_lead_weeks: 10, proc_capacity: 15, proc_haul: true, photos: [PH.beefSteaks] }),
];

module.exports = { PLACES, PH, LISTINGS };
