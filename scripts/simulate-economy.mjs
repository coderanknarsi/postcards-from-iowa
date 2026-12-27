// 7 / 30 / 90-Day Player Economy Simulation (Gameplay Project 9).
// Models Casual (2 levels/day), Regular (5 levels/day), and Dedicated (15 levels/day) players
// directly against `src/economyConfig.ts`, `src/progress.ts`, and `src/game.ts` constants.
//
// Usage: npm run economy:simulate
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
};

async function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`);
}

const eco = await loadTs('src/economyConfig.ts');
const gm = await loadTs('src/game.ts');

const CAMPAIGN_LEVEL_COUNT = gm.LEVELS.length; // 100 levels in Chapter 1
const STARTING_COINS = 80;
const BOOSTER_UNLOCK_LEVELS = [3, 4, 6, 9];
const BOOSTER_UNLOCK_GRANT = 2;

const PROFILES = [
  {
    id: 'casual',
    label: 'Casual (2 levels/day)',
    levelsPerDay: 2,
    loginRate: 0.72, // ~5 days/week
    failRate: 0.14,
    boosterUseRate: 0.22, // uses a booster on ~22% of levels when stocked/affordable
    reviveWithCoinsRate: 0.12, // occasional revive on failed runs
    speedCoinBuyPerWeek: 0,
    weeklyPuzzleRate: 0.65,
    optionalPhotosPer30Days: 0.5, // optional community activity
    optionalRewardedAdsPerWeek: 0.5, // optional rewarded ad for 1 booster or sweet corn
  },
  {
    id: 'regular',
    label: 'Regular (5 levels/day)',
    levelsPerDay: 5,
    loginRate: 0.92,
    failRate: 0.17,
    boosterUseRate: 0.26,
    reviveWithCoinsRate: 0.16,
    speedCoinBuyPerWeek: 1.0, // ~1 2x Speed coin top-up per week
    weeklyPuzzleRate: 0.95,
    optionalPhotosPer30Days: 1.5,
    optionalRewardedAdsPerWeek: 1.5,
  },
  {
    id: 'dedicated',
    label: 'Dedicated (15 levels/day)',
    levelsPerDay: 15,
    loginRate: 1.0,
    failRate: 0.2,
    boosterUseRate: 0.28,
    reviveWithCoinsRate: 0.18,
    speedCoinBuyPerWeek: 2.5,
    weeklyPuzzleRate: 1.0,
    optionalPhotosPer30Days: 3.0,
    optionalRewardedAdsPerWeek: 3.0,
  },
];

function simulateProfile(profile, totalDays) {
  let coins = STARTING_COINS;
  let boosters = 0;
  let sweetCorn = eco.META_ECONOMY_CAPS.sweetCornTankCap; // starts full (5)
  let unlockedCampaignLevelsCleared = 0;
  let mailCycleIdx = 0; // 0..6 non-punitive
  let mailCycleNumber = 1;
  let weeklyLevels = 0;
  let weeklyStopClaimed = new Set();

  let coinsEarnedNormal = 0;
  let coinsEarnedOptional = 0;
  let coinsSpent = 0;

  let boostersEarnedNormal = 0;
  let boostersEarnedOptional = 0;
  let boostersConsumed = 0;
  let boostersBoughtWithCoins = 0;

  let sweetCornEarnedNormal = 0; // regen + county + Daily Mail + Weekly Track
  let sweetCornEarnedOptional = 0; // approved photos + rewarded ads
  let sweetCornConsumed = 0;
  let sweetCornWastedAtCap = 0;

  let totalLevelsPlayed = 0;
  let levelsWithBoosterAvailable = 0;
  let stampsEarned = 0;
  let popCansFromMeta = 0;

  // Deterministic fractional accumulators so simulation is reproducible and smooth.
  let loginAcc = 0;
  let failAcc = 0;
  let cleanDropAcc = 0;
  let boosterUseAcc = 0;
  let reviveAcc = 0;
  let photoAcc = 0;
  let optAdAcc = 0;
  let speedAcc = 0;
  let weeklyPuzAcc = 0;

  const grantSweetCorn = (amount, isOptional) => {
    if (amount <= 0) return;
    const room = Math.max(0, eco.META_ECONOMY_CAPS.sweetCornTankCap - sweetCorn);
    const applied = Math.min(room, amount);
    sweetCorn += applied;
    sweetCornWastedAtCap += amount - applied;
    if (isOptional) sweetCornEarnedOptional += applied;
    else sweetCornEarnedNormal += applied;
  };

  for (let day = 1; day <= totalDays; day += 1) {
    // Monday weekly track reset every 7 days
    if (day > 1 && (day - 1) % 7 === 0) {
      weeklyLevels = 0;
      weeklyStopClaimed = new Set();
    }

    // Natural Sweet Corn overnight regeneration (tank refills back to 5 between daily sessions)
    const regenNeeded = Math.max(0, eco.META_ECONOMY_CAPS.sweetCornTankCap - sweetCorn);
    sweetCorn += regenNeeded;
    sweetCornEarnedNormal += regenNeeded;

    // Does player log in today?
    loginAcc += profile.loginRate;
    const loggedIn = loginAcc >= 1;
    if (!loggedIn) continue;
    loginAcc -= 1;

    // 1. Daily Mail (non-punitive 7-day stamp cycle with alternating Day 5 booster/coin pacing)
    const mailDayNum = mailCycleIdx + 1;
    const mailPayout = eco.dailyMailPayoutFor(mailDayNum, mailCycleNumber);
    coins += mailPayout.coins;
    coinsEarnedNormal += mailPayout.coins;
    boosters += mailPayout.boosters;
    boostersEarnedNormal += mailPayout.boosters;
    grantSweetCorn(mailPayout.sweetCorn, false);
    popCansFromMeta += mailPayout.popCans;
    if (mailPayout.stampId) stampsEarned += 1;
    mailCycleIdx = (mailCycleIdx + 1) % eco.DAILY_MAIL_DAYS.length;
    if (mailCycleIdx === 0) mailCycleNumber += 1;

    // 2. Daily Gameplay Session
    const levelsToday = profile.levelsPerDay;
    let levelsClearedToday = 0;

    for (let i = 0; i < levelsToday; i += 1) {
      totalLevelsPlayed += 1;

      // Booster availability & consumption check
      const canAffordBooster = coins >= eco.ECONOMY_SINKS.avgBoosterCoinCost;
      if (boosters > 0 || canAffordBooster) {
        levelsWithBoosterAvailable += 1;
      }

      boosterUseAcc += profile.boosterUseRate;
      let usedBoosterThisLevel = false;
      if (boosterUseAcc >= 1) {
        boosterUseAcc -= 1;
        if (boosters > 0) {
          boosters -= 1;
          boostersConsumed += 1;
          usedBoosterThisLevel = true;
        } else if (coins >= eco.ECONOMY_SINKS.avgBoosterCoinCost) {
          coins -= eco.ECONOMY_SINKS.avgBoosterCoinCost;
          coinsSpent += eco.ECONOMY_SINKS.avgBoosterCoinCost;
          boostersBoughtWithCoins += 1;
          boostersConsumed += 1;
          usedBoosterThisLevel = true;
        }
      }

      // Failure & Sweet Corn / Revive sink
      failAcc += profile.failRate;
      if (failAcc >= 1) {
        failAcc -= 1;
        reviveAcc += profile.reviveWithCoinsRate;
        if (reviveAcc >= 1 && coins >= eco.ECONOMY_SINKS.reviveSlotsCoinCost) {
          reviveAcc -= 1;
          coins -= eco.ECONOMY_SINKS.reviveSlotsCoinCost;
          coinsSpent += eco.ECONOMY_SINKS.reviveSlotsCoinCost;
        } else {
          // Consumes 1 Sweet Corn ear (or buys tank refill if empty during long Dedicated session)
          if (sweetCorn > 0) {
            sweetCorn -= 1;
            sweetCornConsumed += 1;
          } else if (coins >= eco.ECONOMY_SINKS.sweetCornTankRefillCost) {
            coins -= eco.ECONOMY_SINKS.sweetCornTankRefillCost;
            coinsSpent += eco.ECONOMY_SINKS.sweetCornTankRefillCost;
            sweetCorn = eco.META_ECONOMY_CAPS.sweetCornTankCap - 1;
            sweetCornConsumed += 1;
          }
          // Mid-session regen (~1 ear every 30 min during dedicated play)
          if (profile.levelsPerDay >= 10 && i > 0 && i % 6 === 0) {
            grantSweetCorn(1, false);
          }
          continue; // Failed attempt; retries next iteration
        }
      }

      // Cleared a level!
      levelsClearedToday += 1;
      weeklyLevels += 1;

      if (unlockedCampaignLevelsCleared < CAMPAIGN_LEVEL_COUNT) {
        unlockedCampaignLevelsCleared += 1;
        const lvId = unlockedCampaignLevelsCleared;
        const clearCoins = 12 + Math.floor(lvId / 5) + (usedBoosterThisLevel ? 0 : 8);
        coins += clearCoins;
        coinsEarnedNormal += clearCoins;

        // One-time booster unlock grants at Lv 3, 4, 6, 9
        if (BOOSTER_UNLOCK_LEVELS.includes(lvId)) {
          boosters += BOOSTER_UNLOCK_GRANT;
          boostersEarnedNormal += BOOSTER_UNLOCK_GRANT;
        }

        // 25% first-time clean booster drop
        if (!usedBoosterThisLevel) {
          cleanDropAcc += eco.PROTECTED_PROMISED_REWARDS.campaignCleanBoosterDropChance;
          if (cleanDropAcc >= 1) {
            cleanDropAcc -= 1;
            boosters += 1;
            boostersEarnedNormal += 1;
          }
        }

        // County completion bonus every 10 levels
        if (lvId % 10 === 0) {
          coins += eco.PROTECTED_PROMISED_REWARDS.countyCompleteCoins;
          coinsEarnedNormal += eco.PROTECTED_PROMISED_REWARDS.countyCompleteCoins;
          grantSweetCorn(eco.PROTECTED_PROMISED_REWARDS.countyCompleteSweetCorn, false);
        }
      }
      // Post-campaign replays earn 0 base coins and 0 booster drops (still advance Daily Missions & Weekly Track!)
    }

    // 3. Complementary Daily Road Trip Missions (3 objectives designed to clear naturally in 2-3 levels)
    const missionsClearedToday =
      levelsClearedToday >= 3 ? 3 : levelsClearedToday === 2 ? 2 : levelsClearedToday === 1 ? 1 : 0;
    const missionCoins =
      missionsClearedToday * eco.DAILY_MISSION_ECONOMY.perMissionPayout.coins +
      (missionsClearedToday === 3 ? eco.DAILY_MISSION_ECONOMY.allCompleteBonusPayout.coins : 0);
    coins += missionCoins;
    coinsEarnedNormal += missionCoins;
    popCansFromMeta +=
      missionsClearedToday * eco.DAILY_MISSION_ECONOMY.perMissionPayout.popCans +
      (missionsClearedToday === 3 ? eco.DAILY_MISSION_ECONOMY.allCompleteBonusPayout.popCans : 0);

    // 4. The Great Iowa Road Trip (7-Day Weekly Track)
    for (const stop of eco.WEEKLY_ROADTRIP_STOPS) {
      if (weeklyLevels >= stop.levelsRequired && !weeklyStopClaimed.has(stop.id)) {
        weeklyStopClaimed.add(stop.id);
        coins += stop.payout.coins;
        coinsEarnedNormal += stop.payout.coins;
        boosters += stop.payout.boosters;
        boostersEarnedNormal += stop.payout.boosters;
        grantSweetCorn(stop.payout.sweetCorn, false);
        popCansFromMeta += stop.payout.popCans;
        if (stop.payout.stampId) stampsEarned += 1;
      }
    }

    // 5. Weekly Neighbor Puzzle (once per week)
    if (day % 7 === 0) {
      weeklyPuzAcc += profile.weeklyPuzzleRate;
      if (weeklyPuzAcc >= 1) {
        weeklyPuzAcc -= 1;
        coins += eco.PROTECTED_PROMISED_REWARDS.weeklyPuzzleCoins;
        coinsEarnedNormal += eco.PROTECTED_PROMISED_REWARDS.weeklyPuzzleCoins;
      }

      // Optional 2x Speed coin top-ups
      speedAcc += profile.speedCoinBuyPerWeek;
      while (speedAcc >= 1 && coins >= eco.ECONOMY_SINKS.speedBoostCoinCost) {
        speedAcc -= 1;
        coins -= eco.ECONOMY_SINKS.speedBoostCoinCost;
        coinsSpent += eco.ECONOMY_SINKS.speedBoostCoinCost;
      }

      // Optional rewarded ad activity (1 free booster via optional ad)
      optAdAcc += profile.optionalRewardedAdsPerWeek;
      while (optAdAcc >= 1) {
        optAdAcc -= 1;
        boosters += 1;
        boostersEarnedOptional += 1;
      }
    }

    // 6. Optional Community Photo Submissions (protected previously promised rewards)
    photoAcc += profile.optionalPhotosPer30Days / 30;
    if (photoAcc >= 1) {
      photoAcc -= 1;
      const photoCoins =
        eco.PROTECTED_PROMISED_REWARDS.photoSubmitDailyCoins +
        eco.PROTECTED_PROMISED_REWARDS.photoApprovedCoins;
      coins += photoCoins;
      coinsEarnedOptional += photoCoins;
      grantSweetCorn(eco.PROTECTED_PROMISED_REWARDS.photoApprovedSweetCorn, true);
    }
  }

  const totalCoinsEarned = coinsEarnedNormal + coinsEarnedOptional;
  const totalBoostersEarned = boostersEarnedNormal + boostersEarnedOptional;
  const totalSweetCornEarned = sweetCornEarnedNormal + sweetCornEarnedOptional;
  // Total booster purchasing + drop capacity expressed as % of levels played (capped at 100%).
  const totalBoosterCapacity = totalBoostersEarned + totalCoinsEarned / eco.ECONOMY_SINKS.avgBoosterCoinCost;
  const boosterCapacityPctOfLevels =
    totalLevelsPlayed > 0 ? Math.min(100, Math.round((totalBoosterCapacity / totalLevelsPlayed) * 100)) : 0;
  const freeBoosterPctOfLevels =
    totalLevelsPlayed > 0 ? Math.round((totalBoostersEarned / totalLevelsPlayed) * 100) : 0;
  const normalCoinSharePct = totalCoinsEarned > 0 ? Math.round((coinsEarnedNormal / totalCoinsEarned) * 100) : 100;
  const optionalCoinSharePct = 100 - normalCoinSharePct;

  return {
    profile: profile.label,
    days: totalDays,
    totalLevelsPlayed,
    coinsEarned: Math.round(totalCoinsEarned),
    coinsSpent: Math.round(coinsSpent),
    coinBalance: Math.round(coins),
    boostersEarned: totalBoostersEarned,
    boostersBoughtWithCoins,
    boostersConsumed,
    boosterBalance: boosters,
    sweetCornEarned: totalSweetCornEarned,
    sweetCornConsumed,
    sweetCornBalance: sweetCorn,
    sweetCornCappedOverflow: sweetCornWastedAtCap,
    freeBoosterPctOfLevels,
    boosterCapacityPctOfLevels,
    normalVsOptionalCoins: `${normalCoinSharePct}% normal / ${optionalCoinSharePct}% optional`,
    normalVsOptionalBoosters: `${boostersEarnedNormal} normal / ${boostersEarnedOptional} optional`,
    stampsEarned,
    popCansFromMeta,
  };
}

console.log('=== Postcards from the Midwest — 7 / 30 / 90-Day Economy Simulation ===');
console.log(
  `Meta Caps: <= ${eco.META_ECONOMY_CAPS.maxCombinedMetaBoostersPerWeek} free meta boosters/wk (avg ${eco.META_ECONOMY_CAPS.avgCombinedMetaBoostersPerWeek}), ` +
    `<= ${eco.META_ECONOMY_CAPS.maxCombinedMetaSweetCornPerWeek} free meta Sweet Corn/wk (tank cap ${eco.META_ECONOMY_CAPS.sweetCornTankCap}), ` +
    `${eco.META_ECONOMY_CAPS.maxMetaPopCans} Pop Cans.\n`,
);

const HORIZONS = [7, 30, 90];
const rows = [];
for (const profile of PROFILES) {
  for (const days of HORIZONS) {
    rows.push(simulateProfile(profile, days));
  }
}

for (const r of rows) {
  console.log(
    `${r.profile.padEnd(26)} | ${String(r.days).padStart(2)}d | ` +
      `Coins +${String(r.coinsEarned).padStart(5)} / -${String(r.coinsSpent).padStart(5)} (bal ${String(r.coinBalance).padStart(5)}) | ` +
      `Boosters +${String(r.boostersEarned).padStart(2)} (+${String(r.boostersBoughtWithCoins).padStart(3)} bought) / -${String(r.boostersConsumed).padStart(3)} (bal ${String(r.boosterBalance).padStart(2)}) | ` +
      `SweetCorn +${String(r.sweetCornEarned).padStart(3)} / -${String(r.sweetCornConsumed).padStart(3)} (bal ${r.sweetCornBalance}/5) | ` +
      `FreeBst ${String(r.freeBoosterPctOfLevels).padStart(2)}% / MaxCap ${String(r.boosterCapacityPctOfLevels).padStart(3)}% | Split ${r.normalVsOptionalCoins} | Stamps ${r.stampsEarned}`,
  );
  if (r.popCansFromMeta !== 0) {
    throw new Error(`FAIR PLAY VIOLATION: Meta-progression granted ${r.popCansFromMeta} Pop Cans!`);
  }
  if (r.sweetCornBalance > eco.META_ECONOMY_CAPS.sweetCornTankCap) {
    throw new Error(`ECONOMY VIOLATION: Sweet Corn exceeded tank cap (${r.sweetCornBalance})`);
  }
  if (r.profile.startsWith('Dedicated') && r.days === 90 && r.boosterBalance > 15) {
    throw new Error(`ECONOMY VIOLATION: Runaway free booster inflation for Dedicated: bal=${r.boosterBalance}`);
  }
}

console.log('\nEconomy simulation sanity checks passed: zero Pop Can leakage, zero Sweet Corn/Booster inflation.');
