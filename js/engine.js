/**
 * Mileage Optimizer — Core Financial, Forecast, Redemption, Backward Timeline & Value Engine
 *
 * 所有運算皆為純函式（Pure Functions），零副作用，供網頁介面與自動化單元測試共用。
 * 嚴格遵守規則：
 * 1. 星展飛行積金絕不直接視為已轉入長榮帳戶之哩程。
 * 2. 夫妻長榮帳戶遵循 2026 官方非合併與共享帳戶排除星展點數規則。
 * 3. 預測以歷史實際新增積金為主，明確識別並隔離一次性大額支出（如婚禮、大額旅宿退款）。
 * 4. 絕不把海外信用卡促銷計入台灣星展卡預測。
 */

export function addMonthsToYm(ym, deltaMonths) {
  const [yStr, mStr] = String(ym).split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = new Date(Date.UTC(y, m + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function addDaysToDate(isoDate, deltaDays) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function addBusinessDaysToDate(isoDate, businessDays) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const step = businessDays >= 0 ? 1 : -1;
  let remaining = Math.abs(businessDays);
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() + step);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) remaining--;
  }
  return d.toISOString().slice(0, 10);
}

export function diffDays(isoA, isoB) {
  const a = new Date(`${isoA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

/**
 * 1. 帳戶總覽與「真正可供雙人兌換之有效哩程」計算（嚴守長榮非合併與轉點門檻規則）
 */
export function computeAccountsSummary(state, rules, todayIso = '2026-12-18') {
  const settings = state.settings || {};
  const acc = state.accounts || {};
  const ratio = Number(settings.transferRatioEva ?? 1);
  const minUnit = Number(settings.transferMinUnit ?? 6000);
  const inc = Number(settings.transferIncrement ?? 1000);

  const dbsRaw = typeof acc.dbsPoints?.balance === 'number' ? acc.dbsPoints.balance : null;
  const evaPrimaryRaw = typeof acc.evaPrimary?.balance === 'number' ? acc.evaPrimary.balance : null;
  const evaSpouseRaw = typeof acc.evaSpouse?.balance === 'number' ? acc.evaSpouse.balance : null;

  const pendingToEva = (acc.pendingTransfers || [])
    .filter(t => t.status !== 'completed')
    .reduce((sum, t) => sum + (Number(t.points) || 0), 0);

  const expectedBonusPts = (acc.expectedBonuses || [])
    .filter(b => !b.received)
    .reduce((sum, b) => sum + (Number(b.points) || 0), 0);

  // 星展轉長榮實際可轉換等值哩程（低於 6,000 點無法啟動轉出；需為 1,000 倍數）
  let dbsConvertibleEva = 0;
  let dbsRemainderUnconvertible = 0;
  if (dbsRaw !== null && dbsRaw >= minUnit) {
    const units = Math.floor((dbsRaw * ratio) / inc) * inc;
    dbsConvertibleEva = units;
    dbsRemainderUnconvertible = Math.max(0, Math.round(dbsRaw - units / ratio));
  } else if (dbsRaw !== null) {
    dbsRemainderUnconvertible = dbsRaw;
  }

  const evaPrimaryConfirmed = evaPrimaryRaw ?? 0;
  const evaSpouseConfirmed = evaSpouseRaw ?? 0;

  // 核心長榮規則檢核：
  // - 星展飛行積金轉入後歸屬正卡人（珮茹）帳戶，與珮茹自有長榮哩程可完全合併使用
  // - 先生（大熊）自有長榮哩程【不可】與珮茹受贈哩程合併開同一張票，且星展轉入哩程不可進長榮共享帳戶！
  // - 先生自有長榮哩程僅在「獨自湊滿至少 1 張單程 (75,000) 或來回 (150,000)」時，才能計入雙人實際可用額度
  const primaryPoolTotal = evaPrimaryConfirmed + pendingToEva + dbsConvertibleEva;
  const spouseIndependentSegments = Math.floor(evaSpouseConfirmed / 75000);
  const spouseUsableForEurope = Math.min(150000, spouseIndependentSegments * 75000);
  const spouseStrandedMiles = Math.max(0, evaSpouseConfirmed - spouseUsableForEurope);

  // 若三項主帳戶都尚未確認，明確標示「未確認」
  const anyAccountConfirmed = dbsRaw !== null || evaPrimaryRaw !== null || evaSpouseRaw !== null;
  const effectiveForTwoMiles = primaryPoolTotal + spouseUsableForEurope;
  const naiveCombinedMiles = (dbsRaw ?? 0) * ratio + evaPrimaryConfirmed + evaSpouseConfirmed + pendingToEva;

  // 到期哩程統計（未來 90 天 / 180 天 / 365 天）
  const allBatches = [
    ...(acc.evaPrimary?.batches || []).map(b => ({ ...b, owner: acc.evaPrimary?.owner || '珮茹' })),
    ...(acc.evaSpouse?.batches || []).map(b => ({ ...b, owner: acc.evaSpouse?.owner || '大熊' })),
  ];
  let expiring90 = 0;
  let expiring180 = 0;
  let expiring365 = 0;
  const expiringDetails = [];

  for (const b of allBatches) {
    if (!b.expiryDate || !b.miles) continue;
    const days = diffDays(todayIso, b.expiryDate);
    if (days >= 0 && days <= 90) expiring90 += Number(b.miles);
    if (days >= 0 && days <= 180) expiring180 += Number(b.miles);
    if (days >= 0 && days <= 365) {
      expiring365 += Number(b.miles);
      expiringDetails.push({ ...b, daysRemaining: days });
    }
  }
  expiringDetails.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const target = Number(settings.targetMiles2P || 300000);
  const shortfall = Math.max(0, target - effectiveForTwoMiles);
  const completionPct = target > 0 ? Math.min(100, Number(((effectiveForTwoMiles / target) * 100).toFixed(1))) : 0;

  return {
    anyAccountConfirmed,
    dbsPointsRaw: dbsRaw,
    dbsConvertibleEva,
    dbsRemainderUnconvertible,
    evaPrimaryMiles: evaPrimaryRaw,
    evaSpouseMiles: evaSpouseRaw,
    pendingToEva,
    expectedBonusPts,
    primaryPoolTotal,
    spouseUsableForEurope,
    spouseStrandedMiles,
    effectiveForTwoMiles,
    naiveCombinedMiles,
    targetMiles: target,
    shortfallMiles: shortfall,
    completionPct,
    expiring90,
    expiring180,
    expiring365,
    expiringDetails,
    transferRules: {
      minUnit,
      increment: inc,
      ratio,
      businessDays: Number(settings.transferBusinessDays ?? 5),
      feeTwd: Number(settings.transferFeeTwd ?? 0),
      dailyLimit: rules?.cardDefaults?.transferDailyLimit || '每工作日限轉 1 次',
    },
  };
}

/**
 * 2. 歷史帳單分析（優先採用官方已解鎖實際新增點數，未解鎖時明確標示以帳本推算點數）
 */
export function computeHistoricalMetrics(statements = [], settings = {}) {
  const sorted = [...statements].sort((a, b) => a.month.localeCompare(b.month));
  if (sorted.length === 0) {
    return {
      count: 0,
      latestStatement: null,
      hasOfficialPoints: false,
      pointsSourceLabel: '尚無帳單資料',
      avg3mPoints: 0,
      avg6mPoints: 0,
      avg12mPoints: 0,
      normalMonthlyPoints: 0,
      conservativeMonthlyPoints: 0,
      annualizedPoints: 0,
      effectiveTwdPerPoint: null,
      domesticSharePct: 0,
      foreignSharePct: 0,
      primaryCardSharePct: 0,
      suppCardSharePct: 0,
      outlierMonths: [],
      anomalies: [],
      series: [],
    };
  }

  let officialCount = 0;
  const series = sorted.map(s => {
    const hasOfficial = typeof s.newPointsEarned === 'number' && !Number.isNaN(s.newPointsEarned);
    if (hasOfficial) officialCount++;
    const effectiveNewPts = hasOfficial
      ? (s.newPointsEarned + (Number(s.promoBonusPoints) || 0) + (Number(s.pointsAdjusted) || 0))
      : (typeof s.estimatedPointsFromLedger === 'number' ? s.estimatedPointsFromLedger : 0);

    // 偵測一次性大額消費或大額退款異常
    const isOutlier = Boolean(
      s.isOneOffOutlier ||
      (s.oneOffLargeItems && s.oneOffLargeItems.some(i => i.amount >= 80000)) ||
      (typeof s.refundAmount === 'number' && s.refundAmount <= -100000)
    );

    // 常態化點數（扣除單筆 >= NT$80,000 一次性婚禮/旅宿消費所對應的點數，避免高估未來每月固定累積）
    let oneOffExcessPts = 0;
    if (s.oneOffLargeItems && s.oneOffLargeItems.length > 0) {
      for (const item of s.oneOffLargeItems) {
        if (item.amount >= 80000) {
          oneOffExcessPts += Math.round(item.amount / (settings.foreignRateTwd || 15));
        }
      }
    }
    const normalizedPts = Math.max(0, effectiveNewPts - oneOffExcessPts);

    return {
      month: s.month,
      closingDate: s.closingDate,
      totalSpend: Number(s.totalSpend) || 0,
      netSpend: typeof s.netSpend === 'number' ? s.netSpend : (Number(s.totalSpend) || 0) + (Number(s.refundAmount) || 0),
      domesticSpend: Number(s.domesticSpend) || 0,
      foreignSpend: Number(s.foreignSpend) || 0,
      primaryCardSpend: Math.max(0, Number(s.primaryCardSpend) || 0),
      supplementaryCardSpend: Math.max(0, Number(s.supplementaryCardSpend) || 0),
      eligibleSpend: Number(s.eligibleSpend) || 0,
      ineligibleSpend: Number(s.ineligibleSpend) || 0,
      refundAmount: Number(s.refundAmount) || 0,
      annualFee: Number(s.annualFee) || 0,
      foreignTxFee: Number(s.foreignTxFee) || 0,
      effectiveNewPts,
      normalizedPts,
      endingPointsBalance: typeof s.endingPointsBalance === 'number' ? s.endingPointsBalance : null,
      isOfficialPoints: hasOfficial,
      isOutlier,
      oneOffLargeItems: s.oneOffLargeItems || [],
    };
  });

  const avgOf = (arr, key) => (arr.length ? Math.round(arr.reduce((sum, x) => sum + x[key], 0) / arr.length) : 0);
  const last3 = series.slice(-3);
  const last6 = series.slice(-6);
  const last12 = series.slice(-12);

  const avg3mPoints = avgOf(last3, 'effectiveNewPts');
  const avg6mPoints = avgOf(last6, 'effectiveNewPts');
  const avg12mPoints = avgOf(last12, 'effectiveNewPts');

  // 基準情境：以最近 6–12 個月「剔除一次性大額消費後」的常態化月均值
  const normalSample = last12.filter(x => x.effectiveNewPts > 0);
  const normalMonthlyPoints = avgOf(normalSample.length ? normalSample : series, 'normalizedPts');

  // 保守情境：採最近 12 個月常態化點數的第 35 百分位與均值 78% 之較低者（不含未確認促銷）
  const sortedNorm = [...(normalSample.length ? normalSample : series)]
    .map(x => x.normalizedPts)
    .sort((a, b) => a - b);
  const p35 = sortedNorm[Math.floor(sortedNorm.length * 0.35)] || 0;
  const conservativeMonthlyPoints = Math.max(
    1000,
    Math.round(Math.min(normalMonthlyPoints * 0.78, p35 > 0 ? (p35 + normalMonthlyPoints * 0.78) / 2 : normalMonthlyPoints * 0.75))
  );

  // 消費結構統計（近 12 個月）
  const totDom = last12.reduce((s, x) => s + x.domesticSpend, 0);
  const totFx = last12.reduce((s, x) => s + x.foreignSpend, 0);
  const totDomFx = totDom + totFx;
  const domesticSharePct = totDomFx > 0 ? Number(((totDom / totDomFx) * 100).toFixed(1)) : 0;
  const foreignSharePct = totDomFx > 0 ? Number(((totFx / totDomFx) * 100).toFixed(1)) : 0;

  const totPrim = last12.reduce((s, x) => s + x.primaryCardSpend, 0);
  const totSupp = last12.reduce((s, x) => s + x.supplementaryCardSpend, 0);
  const totCards = totPrim + totSupp;
  const primaryCardSharePct = totCards > 0 ? Number(((totPrim / totCards) * 100).toFixed(1)) : 0;
  const suppCardSharePct = totCards > 0 ? Number(((totSupp / totCards) * 100).toFixed(1)) : 0;

  const totSpend12 = last12.reduce((s, x) => s + x.totalSpend, 0);
  const totPts12 = last12.reduce((s, x) => s + x.effectiveNewPts, 0);
  const effectiveTwdPerPoint = totPts12 > 0 ? Number((totSpend12 / totPts12).toFixed(2)) : null;

  // 異常與重點提醒
  const anomalies = [];
  const latest = series[series.length - 1];
  if (officialCount === 0) {
    anomalies.push({
      severity: 'warning',
      title: '尚有加密 PDF 未解鎖：目前預測以帳本交易推算積金計算',
      detail: '請至「Statements｜信用卡帳單」於本機解鎖最新一期星展 PDF，以官方實際飛行積金取代推算值。',
    });
  }
  if (latest && latest.refundAmount <= -50000) {
    anomalies.push({
      severity: 'alert',
      title: `${latest.month} 偵測到大額退款（NT$${Math.abs(latest.refundAmount).toLocaleString()}）`,
      detail: '依星展條款，大額退款將依回饋比例扣回飛行積金，請核對當期 PDF 帳單「調整／扣除」欄位。',
    });
  }
  if (latest && latest.annualFee > 0) {
    anomalies.push({
      severity: 'info',
      title: `${latest.month} 已入帳年度年費 NT$${latest.annualFee.toLocaleString()}`,
      detail: '您符合 2026 星展飛行世界之極卡續卡禮 10,000 點資格（預計於次年 Q2 檢核核發，請留意帳單入帳）。',
    });
  }
  const outlierMonths = series.filter(x => x.isOutlier).map(x => ({
    month: x.month,
    items: x.oneOffLargeItems,
    refundAmount: x.refundAmount,
  }));

  return {
    count: series.length,
    latestStatement: latest,
    hasOfficialPoints: officialCount > 0,
    officialMonthsCount: officialCount,
    pointsSourceLabel: officialCount === series.length
      ? '官方 PDF 實際新增積金'
      : officialCount > 0
        ? `混合來源（${officialCount} 期官方實際＋${series.length - officialCount} 期帳本推算）`
        : '依 Drive 帳本消費推算（待解鎖 PDF 確認）',
    avg3mPoints,
    avg6mPoints,
    avg12mPoints,
    normalMonthlyPoints,
    conservativeMonthlyPoints,
    annualizedPoints: normalMonthlyPoints * 12,
    effectiveTwdPerPoint,
    domesticSharePct,
    foreignSharePct,
    primaryCardSharePct,
    suppCardSharePct,
    outlierMonths,
    anomalies,
    series,
  };
}

/**
 * 3. 三情境 36 個月里程累積預測（Conservative / Base Case / Optimistic）
 */
export function computeForecastScenarios(state, rules, todayIso = '2026-12-18') {
  const settings = state.settings || {};
  const accounts = computeAccountsSummary(state, rules, todayIso);
  const hist = computeHistoricalMetrics(state.statements || [], settings);

  const currentYm = todayIso.slice(0, 7);
  const target = accounts.targetMiles;
  const startingMiles = accounts.effectiveForTwoMiles;
  const twdPerPt = hist.effectiveTwdPerPoint || settings.domesticRateTwd || 18;
  const renewalBonus = Number(settings.renewalBonusPts ?? 10000);
  const renewalMonthNum = Number(settings.renewalMonth ?? 12);
  // 續卡禮通常於年費次年 5 月前後入帳
  const renewalCreditMonth = ((renewalMonthNum + 4) % 12) + 1;

  // 若尚無歷史帳單，改採正常月預算推估（明確標記）
  const fallbackBaseMonthly = Math.round((Number(settings.normalMonthlyBudgetTwd || 100000)) / (settings.domesticRateTwd || 18));
  const baseMonthly = hist.count > 0 ? Math.max(1500, hist.normalMonthlyPoints) : fallbackBaseMonthly;
  const consMonthly = hist.count > 0 ? Math.max(1000, hist.conservativeMonthlyPoints) : Math.round(fallbackBaseMonthly * 0.75);

  // 樂觀情境：常態消費 + 合理年度旅遊海外消費加成 (~15%) + 符合資格的台灣星展續卡禮與可驗證轉點活動（絕不計入海外卡活動）
  const eligiblePromoBonus = (rules?.promotions || [])
    .filter(p => p.eligibleForUser && p.region !== 'OVERSEAS_EXCLUDED' && p.includeInForecastDefault)
    .reduce((sum, p) => sum + (Number(p.fixedBonusMiles) || 0), 0);
  const optAnnualTravelBoost = Math.round(baseMonthly * 0.16);
  const optMonthly = baseMonthly + optAnnualTravelBoost;

  // 計算各批次於特定月份到期流失量
  const expiringMap = new Map();
  for (const b of accounts.expiringDetails) {
    if (!b.expiryDate) continue;
    const ym = b.expiryDate.slice(0, 7);
    expiringMap.set(ym, (expiringMap.get(ym) || 0) + (Number(b.miles) || 0));
  }

  function simulatePath({ id, label, subtitle, monthlyOrganic, includeRenewal, annualRenewalAmt, includeConfirmedPromo }) {
    const timeline = [];
    let cum = startingMiles;
    let reachedMonth = startingMiles >= target ? currentYm : null;
    let monthsToTarget = startingMiles >= target ? 0 : null;
    let expiredLostTotal = 0;

    for (let i = 1; i <= 36; i++) {
      const ym = addMonthsToYm(currentYm, i);
      const mNum = Number(ym.split('-')[1]);
      let bonus = 0;
      if (includeRenewal && mNum === renewalCreditMonth) {
        bonus += annualRenewalAmt;
      }
      if (includeConfirmedPromo && i === 5 && !includeRenewal) {
        bonus += eligiblePromoBonus;
      }
      const expiredNow = expiringMap.get(ym) || 0;
      if (expiredNow > 0 && cum < target) {
        expiredLostTotal += expiredNow;
      }
      cum = Math.max(0, cum + monthlyOrganic + bonus - expiredNow);

      if (reachedMonth === null && cum >= target) {
        reachedMonth = ym;
        monthsToTarget = i;
      }
      timeline.push({
        monthOffset: i,
        ym,
        monthlyAdded: monthlyOrganic + bonus,
        bonus,
        expiredNow,
        cumulativeMiles: Math.round(cum),
        isProjected: true,
      });
    }

    // 若 36 個月內尚未達標，線性推估達標月數（標註 >36 個月）
    const avgEffectiveMonthly = monthlyOrganic + (includeRenewal ? annualRenewalAmt / 12 : 0);
    if (monthsToTarget === null && avgEffectiveMonthly > 0) {
      monthsToTarget = Math.ceil(Math.max(0, target - startingMiles) / avgEffectiveMonthly);
      reachedMonth = addMonthsToYm(currentYm, monthsToTarget);
    }

    // 本年年底（或未來最近 12 月底）預估累積
    const endOfNextYear = `${Number(currentYm.slice(0, 4)) + (currentYm.endsWith('-12') ? 1 : 0)}-12`;
    const yearEndPoint = timeline.find(t => t.ym === endOfNextYear) || timeline[11];

    const followOnMonths = monthsToTarget ?? 36;
    const projectedFollowOnSpendTwd = Math.round(followOnMonths * monthlyOrganic * twdPerPt);

    return {
      id,
      label,
      subtitle,
      monthlyOrganic,
      annualRenewalAmt: includeRenewal ? annualRenewalAmt : 0,
      effectiveMonthlyRate: Math.round(avgEffectiveMonthly),
      yearEndYm: yearEndPoint?.ym || endOfNextYear,
      yearEndMiles: yearEndPoint?.cumulativeMiles ?? startingMiles,
      monthsToTarget,
      targetReachMonth: reachedMonth,
      targetReachDate: reachedMonth ? `${reachedMonth}-15` : null,
      expiredLostTotal,
      projectedFollowOnSpendTwd,
      timeline,
    };
  }

  const conservative = simulatePath({
    id: 'conservative',
    label: 'Conservative｜保守情境',
    subtitle: '採較低正常月累積速度，不計入未確認續卡禮與任何促銷活動',
    monthlyOrganic: consMonthly,
    includeRenewal: false,
    annualRenewalAmt: 0,
    includeConfirmedPromo: false,
  });

  const base = simulatePath({
    id: 'base',
    label: 'Base Case｜基準情境',
    subtitle: '依近 6–12 個月剔除一次性大額消費後的正常回饋速度＋年度續卡禮 10,000 點',
    monthlyOrganic: baseMonthly,
    includeRenewal: true,
    annualRenewalAmt: renewalBonus,
    includeConfirmedPromo: false,
  });

  const optimistic = simulatePath({
    id: 'optimistic',
    label: 'Optimistic｜樂觀情境',
    subtitle: '納入年度合理海外旅遊消費加成（15元/點）＋2026 已確認續卡禮（絕不計入海外卡活動）',
    monthlyOrganic: optMonthly,
    includeRenewal: true,
    annualRenewalAmt: Math.max(renewalBonus, eligiblePromoBonus),
    includeConfirmedPromo: true,
  });

  return {
    startingMiles,
    targetMiles: target,
    anyAccountConfirmed: accounts.anyAccountConfirmed,
    referenceHintNote: !accounts.anyAccountConfirmed
      ? '尚未確認實際點數餘額（目前以 0 起算）；解鎖最新 PDF 或填入餘額後將即時重算達標日期。'
      : null,
    scenarios: { conservative, base, optimistic },
  };
}

/**
 * 4. 機票兌換模擬器（同點來回、Open Jaw、分開單程、長榮自營 vs 星盟、混艙、升等、星盟頭等艙獨立比較）
 */
export function simulateRedemption(params, routes = [], rules, state, todayIso = '2026-12-18') {
  const {
    origin = 'TPE',
    outboundAirport = 'CDG',
    inboundAirport = 'MXP',
    isOpenJaw = false,
    passengers = 2,
    outboundCabin = 'RL', // 'RL' | 'PE' | 'EC' | 'SA_BIZ' | 'SA_FIRST'
    inboundCabin = 'RL',
    mode = 'award_rt', // 'award_rt' | 'award_split_ow' | 'star_alliance_biz' | 'star_alliance_first' | 'cash_upgrade_pe_lt' | 'cash_upgrade_pe_k'
    season = 'shoulder', // 'offPeak' | 'shoulder' | 'peak'
  } = params;

  const evaChart = rules?.evaRules?.evaEuropeAwardChart || {
    economyOneWay: 50000, premEconOneWay: 55000, royalLaurelOneWay: 75000,
  };
  const saChart = rules?.evaRules?.starAllianceEuropeAwardChart || {
    economyOneWay: 52500, businessOneWay: 90000, firstOneWay: 122500,
  };
  const upg = rules?.evaRules?.evaEuropeUpgradeOneWay || {
    premEconClassicLT_to_RL: 35000, premEconUpK_to_RL: 31500,
  };

  const findRoute = (code, preferStarAlliance = false) => {
    const matches = routes.filter(r => r.destination === code && r.category !== 'CODESHARE_INELIGIBLE');
    if (preferStarAlliance) {
      return matches.find(r => r.category === 'STAR_ALLIANCE' || r.category === 'STAR_ALLIANCE_FIRST') || matches[0];
    }
    return matches.find(r => r.category === 'EVA_DIRECT')
      || matches.find(r => r.category === 'EVA_ONE_STOP')
      || matches[0];
  };

  const outRoute = findRoute(outboundAirport, mode.startsWith('star_alliance'));
  const inCode = isOpenJaw ? inboundAirport : outboundAirport;
  const inRoute = findRoute(inCode, mode.startsWith('star_alliance'));

  const isStarAlliance = mode === 'star_alliance_biz' || mode === 'star_alliance_first'
    || outRoute?.category === 'STAR_ALLIANCE' || inRoute?.category === 'STAR_ALLIANCE';

  const owMilesForCabin = (cab, sa) => {
    if (mode === 'star_alliance_first') return saChart.firstOneWay;
    if (mode === 'star_alliance_biz' || sa) {
      if (cab === 'EC') return saChart.economyOneWay;
      return saChart.businessOneWay;
    }
    if (mode === 'cash_upgrade_pe_lt') return upg.premEconClassicLT_to_RL;
    if (mode === 'cash_upgrade_pe_k') return upg.premEconUpK_to_RL;
    if (cab === 'EC') return evaChart.economyOneWay;
    if (cab === 'PE') return evaChart.premEconOneWay;
    return evaChart.royalLaurelOneWay;
  };

  const outMiles1P = owMilesForCabin(outboundCabin, isStarAlliance);
  const inMiles1P = owMilesForCabin(inboundCabin, isStarAlliance);

  // 星盟票若有不同艙等，依官方規則全行程以最高艙等扣點；長榮自營 2 段可單程混艙分計
  const perPersonMiles = isStarAlliance
    ? Math.max(outMiles1P, inMiles1P) * 2
    : (outMiles1P + inMiles1P);
  const totalMilesRequired = perPersonMiles * passengers;

  // 估算稅費（特別精確處理 LHR 離境英國 APD：僅「回程自 LHR 出發」才收高額 £253/人 APD！）
  const baseTaxesOut = outRoute ? Math.round((outRoute.taxesTwd1P || 4000) * 0.35) : 1500;
  const baseTaxesIn = inRoute
    ? (inCode === 'LHR' ? Math.round((inRoute.taxesTwd1P || 15250) * 0.85) : Math.round((inRoute.taxesTwd1P || 4200) * 0.65))
    : 3500;
  const fuel1P = Math.round(((outRoute?.fuelSurchargeTwd1P || 5460) + (inRoute?.fuelSurchargeTwd1P || 5460)) / 2);
  // 分開開兩張單程票會收兩次 YR 訂位服務費 (USD 33 x 2)
  const yrCount = mode === 'award_split_ow' ? 2 : 1;
  const yr1P = Math.round((rules?.evaRules?.yrBookingServiceFeeUsd || 33) * (rules?.usdToTwd || 32.3)) * yrCount;

  // 升等方案需加上購買合格豪華經濟艙現金票費用（平季約 NT$68,000 L/T 或 NT$82,000 K 艙／人）
  let upgradeBaseCash1P = 0;
  if (mode === 'cash_upgrade_pe_lt') upgradeBaseCash1P = season === 'peak' ? 78000 : season === 'offPeak' ? 62000 : 68000;
  if (mode === 'cash_upgrade_pe_k') upgradeBaseCash1P = season === 'peak' ? 92000 : season === 'offPeak' ? 76000 : 82000;

  const extraCash1P = mode.startsWith('cash_upgrade')
    ? upgradeBaseCash1P
    : (baseTaxesOut + baseTaxesIn + fuel1P + yr1P);
  const extraCashTotal = extraCash1P * passengers;

  // 比較現金票價（同艙等、同季節）
  const fareKey = season === 'peak' ? 'cashFarePeak1P' : season === 'offPeak' ? 'cashFareOffPeak1P' : 'cashFareShoulder1P';
  const refFare1P = Math.round(((outRoute?.[fareKey] || 168000) + (inRoute?.[fareKey] || 168000)) / 2);
  const adjustedCashFare1P = mode === 'star_alliance_first'
    ? (season === 'peak' ? 430000 : season === 'offPeak' ? 320000 : 365000)
    : (outboundCabin === 'PE' && inboundCabin === 'PE' ? Math.round(refFare1P * 0.44) : refFare1P);
  const cashFareTotal = adjustedCashFare1P * passengers;

  const valuePerMileTwd = totalMilesRequired > 0
    ? Number(((cashFareTotal - extraCashTotal) / totalMilesRequired).toFixed(2))
    : 0;

  // 對應目前可用哩程與達標預測
  const acc = computeAccountsSummary(state, rules, todayIso);
  const forecast = computeForecastScenarios(state, rules, todayIso);
  const shortfall = Math.max(0, totalMilesRequired - acc.effectiveForTwoMiles);
  const baseMonthly = forecast.scenarios.base.effectiveMonthlyRate || 5000;
  const estMonths = shortfall === 0 ? 0 : Math.ceil(shortfall / baseMonthly);
  const estReachYm = addMonthsToYm(todayIso.slice(0, 7), estMonths);

  // 限制與亮點分析
  const restrictions = [];
  if (inCode === 'LHR') {
    restrictions.push('⚠️ 回程自倫敦 LHR 離境將觸發英國 2026 Band C 商務艙離境稅 APD £253/人（雙人約 NT$20,800），強烈建議改 Open Jaw 由歐陸城市回台！');
  }
  if (isOpenJaw && outboundAirport === 'LHR' && inCode !== 'LHR') {
    restrictions.push('✅ Open Jaw 策略生效：去程進倫敦免收英國 APD、回程自歐陸離境，雙人現省約 NT$20,800 現金稅費！');
  }
  if (mode === 'award_split_ow') {
    restrictions.push('分開兌換兩張單程票可於開放 360 天當天先搶去程、回程開放再訂，但每張票各收一次 YR 訂位費（USD 33×2）且不得中停。');
  }
  if (isStarAlliance) {
    restrictions.push('星空聯盟酬賓票受 2025/09/01 新規限制（折返點須為最遠距離、不可同城轉機、混艙以最高艙等扣點），且不適用長榮共享帳戶。');
  }
  if (mode === 'star_alliance_first') {
    restrictions.push('此為「真正頭等艙 (O 艙)」獨立方案（非長榮皇璽桂冠艙），新航 Suites 與瑞航頭等艙明文禁止兌換；漢莎頭等僅於出發前 14–30 天對夥伴釋出。');
  }
  if (mode.startsWith('cash_upgrade')) {
    restrictions.push('升等須先購買合格豪華經濟艙票價產品（經典 L/T 或尊寵 K），並確認目標航班有 Z 艙升等位，且需額外支付兩張現金機票。');
  }

  return {
    origin,
    outboundAirport,
    inboundAirport: inCode,
    isOpenJaw,
    passengers,
    mode,
    isStarAlliance,
    isFirstClass: mode === 'star_alliance_first',
    perPersonMiles,
    totalMilesRequired,
    availableMiles: acc.effectiveForTwoMiles,
    shortfallMiles: shortfall,
    estMonthsToReach: estMonths,
    estReachMonth: estReachYm,
    extraCash1P,
    extraCashTotal,
    cashFareTotal,
    ticketSavingsTwd: Math.max(0, cashFareTotal - extraCashTotal),
    valuePerMileTwd,
    convenienceLabel: outRoute?.isDirect && inRoute?.isDirect ? '極佳（雙程直飛）' : isStarAlliance ? '中等（需轉機與配對星盟位）' : '良好（原機經停曼谷）',
    availabilityStatus: outRoute?.availabilityStatus || 'Not Verified',
    restrictions,
  };
}

/**
 * 5. 旅行日期逆推時間軸（依各航空公司實際開放天數與轉點工作天精確計算）
 */
export function computeBackwardTravelPlan({
  desiredDepartureDate = '2028-05-15',
  airlineCode = 'BR',
  targetReachDate = null,
  transferBusinessDays = 5,
  transferBatchesNeeded = 1,
  todayIso = '2026-12-18',
}, rules) {
  const windows = rules?.evaRules?.airlineBookingWindows || [
    { code: 'BR', airline: '長榮航空 EVA Air', days: 360 },
  ];
  const carrier = windows.find(w => w.code === airlineCode) || windows[0];
  const bookingWindowDays = carrier.days;

  // 航空公司開放訂位日 = 希望出發日 - bookingWindowDays
  const bookingOpenDate = addDaysToDate(desiredDepartureDate, -bookingWindowDays);
  // 建議開始搜尋日 = 開放日當天（提前 3 天備妥受讓人與帳號）
  const recommendedSearchStartDate = bookingOpenDate;
  // 轉點預計完成日需早於開放訂位日至少 3 天，避免開放日當天哩程還沒到帳
  const transferCompleteTargetDate = addDaysToDate(bookingOpenDate, -3);
  // 考量星展「每工作日限轉 1 次」＋「作業 5 個工作天」
  const totalTransferBizDays = Math.max(transferBusinessDays, 5) + Math.max(0, transferBatchesNeeded - 1);
  const recommendedTransferStartDate = addBusinessDaysToDate(transferCompleteTargetDate, -totalTransferBizDays);
  // 最晚建議確認行程日（歐洲長程商務艙雙人位，建議不晚於出發前 270 天或星盟夥伴開放後 14 天）
  const latestConfirmDate = addDaysToDate(desiredDepartureDate, -Math.min(270, Math.max(21, bookingWindowDays - 14)));

  // 檢查行程風險：若預估里程達標日晚於「建議啟動轉點日」
  let hasScheduleRisk = false;
  let riskDaysLate = 0;
  let earliestSafeDepartureDate = desiredDepartureDate;

  if (targetReachDate) {
    riskDaysLate = diffDays(recommendedTransferStartDate, targetReachDate);
    if (riskDaysLate > 0) {
      hasScheduleRisk = true;
      // 反推「零風險最早可出發日」= 里程達標日 + 轉點緩衝日 + 訂位開放天數
      const safeTransferDone = addBusinessDaysToDate(targetReachDate, totalTransferBizDays + 2);
      earliestSafeDepartureDate = addDaysToDate(safeTransferDone, bookingWindowDays);
    }
  }

  const daysUntilBookingOpen = diffDays(todayIso, bookingOpenDate);
  const inBookingWindowNow = daysUntilBookingOpen <= 14 && diffDays(todayIso, desiredDepartureDate) > 0;

  const milestones = [
    {
      step: 1,
      key: 'miles_reached',
      title: '里程里程碑：預計累積足夠 300,000 哩',
      date: targetReachDate || '待確認餘額後計算',
      type: 'mileage_milestone',
      note: '星展飛行積金先留於銀行端（持卡終身有效），勿過早轉入長榮消耗 36 個月效期',
    },
    {
      step: 2,
      key: 'transfer_start',
      title: '建議啟動星展飛行積金轉點日',
      date: recommendedTransferStartDate,
      type: 'action',
      note: `須提前完成長榮手機驗證與受讓人登記（線上 24h 生效）；星展每工作日限轉 1 次（預留 ${totalTransferBizDays} 個工作天）`,
    },
    {
      step: 3,
      key: 'transfer_complete',
      title: '轉點預計入帳長榮帳戶日',
      date: transferCompleteTargetDate,
      type: 'action',
      note: '確認珮茹帳戶入帳並依需求整筆轉讓 150,000 哩至先生帳戶（單一來源足額）',
    },
    {
      step: 4,
      key: 'booking_open',
      title: `${carrier.airline} 預計開放訂位日（前 ${bookingWindowDays} 天）`,
      date: bookingOpenDate,
      type: 'booking_window',
      note: carrier.note || '依承運航空實際系統開放規則計算',
    },
    {
      step: 5,
      key: 'search_start',
      title: '建議開始搜尋雙人獎勵機位日',
      date: recommendedSearchStartDate,
      type: 'action',
      note: '雙人皇璽桂冠艙熱門日期往往於開放日首週被訂走；可採去程先開單程或彈性 ±3 日搜尋',
    },
    {
      step: 6,
      key: 'latest_confirm',
      title: '訂票里程碑：最晚建議確認雙人機票日',
      date: latestConfirmDate,
      type: 'ticket_milestone',
      note: '⚠️「里程已達標」不等於「雙人機票已確認」——未確認機位前切勿開立不可退飯店！',
    },
    {
      step: 7,
      key: 'departure',
      title: '歐洲雙人皇璽桂冠艙・希望出發日',
      date: desiredDepartureDate,
      type: 'departure',
      note: '出發前 360–48 小時可免費預選座位與機上主餐',
    },
  ];

  const recommendations = hasScheduleRisk
    ? [
      `目前預計達標日（${targetReachDate}）晚於建議轉點日約 ${riskDaysLate} 天，若堅持 ${desiredDepartureDate} 出發，可能錯過長榮 360 天首波雙人放位。`,
      `零風險建議出發日：延後至 ${earliestSafeDepartureDate.slice(0, 7)}（${earliestSafeDepartureDate.slice(0, 4)} 年）以搶占 360 天完整雙人機位視窗。`,
      '替代方案 A（不增刷）：改選「去程皇璽桂冠艙＋回程豪華經濟艙」混艙方案（雙人僅需 260,000 哩，提早約 5–7 個月達標）。',
      '替代方案 B（航點彈性）：優先追蹤維也納 VIE（BR65 直飛＋BR61 經停每日有班）或米蘭 MXP，釋出雙人位彈性較巴黎更高。',
    ]
    : [
      `時間充裕！您的預估里程達標日早於建議轉點日，可從容趕上 ${carrier.airline} 提前 ${bookingWindowDays} 天首波雙人皇璽桂冠艙開票視窗。`,
      '切記平時將飛行積金保留在星展帳戶（終身有效），等到建議轉點日再轉入長榮，最大化 36 個月使用彈性。',
    ];

  return {
    carrier,
    bookingWindowDays,
    bookingOpenDate,
    recommendedTransferStartDate,
    transferCompleteTargetDate,
    recommendedSearchStartDate,
    latestConfirmDate,
    desiredDepartureDate,
    hasScheduleRisk,
    riskDaysLate,
    earliestSafeDepartureDate,
    daysUntilBookingOpen,
    inBookingWindowNow,
    milestones,
    recommendations,
  };
}

/**
 * 6. 消費與累積速度模擬器 + 目標年月反推（嚴守不鼓勵非必要額外消費原則）
 */
export function simulateSpending(sim, state, rules, todayIso = '2026-12-18') {
  const {
    monthlyDomesticTwd = 80000,
    monthlyForeignTwd = 20000,
    annualTravelExtraTwd = 100000,
    primaryRatioPct = 55,
    domesticRateTwd = 18,
    foreignRateTwd = 15,
    renewalBonusPts = 10000,
    transferRatio = 1.0,
    transferBonusPct = 0, // 僅在用戶明確模擬台灣星展官方限時加碼時調整
    annualFeeTwd = 24000,
    foreignTxFeePct = 1.5,
    desiredTravelYm = '2028-05',
    normalMonthlyBudgetTwd = 110000,
  } = sim;

  const accounts = computeAccountsSummary(state, rules, todayIso);
  const forecast = computeForecastScenarios(state, rules, todayIso);
  const baseMonths = forecast.scenarios.base.monthsToTarget ?? 24;

  const monthlyDomesticPts = domesticRateTwd > 0 ? monthlyDomesticTwd / domesticRateTwd : 0;
  const monthlyForeignPts = foreignRateTwd > 0 ? monthlyForeignTwd / foreignRateTwd : 0;
  const monthlyTravelExtraPts = foreignRateTwd > 0 ? (annualTravelExtraTwd / 12) / foreignRateTwd : 0;
  const monthlyRenewalPts = renewalBonusPts / 12;

  const rawMonthlyPts = monthlyDomesticPts + monthlyForeignPts + monthlyTravelExtraPts + monthlyRenewalPts;
  const transferMultiplier = transferRatio * (1 + transferBonusPct / 100);
  const monthlyEvaMiles = Math.round(rawMonthlyPts * transferMultiplier);
  const annualEvaMiles = monthlyEvaMiles * 12;

  const currentMiles = accounts.effectiveForTwoMiles;
  const targetMiles = accounts.targetMiles;
  const gapMiles = Math.max(0, targetMiles - currentMiles);
  const monthsToTarget = monthlyEvaMiles > 0 ? Math.ceil(gapMiles / monthlyEvaMiles) : null;
  const currentYm = todayIso.slice(0, 7);
  const targetReachYm = monthsToTarget !== null ? addMonthsToYm(currentYm, monthsToTarget) : null;
  const deltaMonthsVsBase = monthsToTarget !== null ? baseMonths - monthsToTarget : null; // 正值=提前

  const annualForeignSpend = monthlyForeignTwd * 12 + annualTravelExtraTwd;
  const annualFxFeeTwd = Math.round(annualForeignSpend * (foreignTxFeePct / 100));
  const annualCardCostTwd = annualFeeTwd + annualFxFeeTwd;
  const totalMonthlySpend = monthlyDomesticTwd + monthlyForeignTwd + Math.round(annualTravelExtraTwd / 12);

  // 目標反推：輸入希望旅行年月，考慮提前 12 個月（360 天訂位視窗）需要準備好哩程
  const [ty, tm] = desiredTravelYm.split('-').map(Number);
  const [cy, cm] = currentYm.split('-').map(Number);
  const monthsUntilDeparture = Math.max(1, (ty - cy) * 12 + (tm - cm));
  // 留 11 個月訂位視窗（最少 1 個月）
  const monthsAvailableToAccumulate = Math.max(1, monthsUntilDeparture - 11);
  const requiredMonthlyMiles = Math.ceil(gapMiles / monthsAvailableToAccumulate);
  const requiredMonthlyOrganicPts = Math.max(0, requiredMonthlyMiles / transferMultiplier - monthlyRenewalPts);
  const blendedRate = (monthlyDomesticTwd + monthlyForeignTwd) > 0
    ? (monthlyDomesticTwd + monthlyForeignTwd) / (monthlyDomesticPts + monthlyForeignPts)
    : domesticRateTwd;
  const requiredMonthlySpendTwd = Math.round(requiredMonthlyOrganicPts * blendedRate);
  const exceedsNormalBudget = requiredMonthlySpendTwd > normalMonthlyBudgetTwd;

  const reverseAdvice = exceedsNormalBudget
    ? `反推所需月消費約 NT$${requiredMonthlySpendTwd.toLocaleString()}，高於您的正常生活預算（NT$${normalMonthlyBudgetTwd.toLocaleString()}）。【不建議增加非必要消費】！建議將出發日期延後至 ${addMonthsToYm(targetReachYm || currentYm, 11)}，或改採「去程皇璽桂冠＋回程豪經」混艙（260,000 哩）。`
    : `在您正常生活預算（NT$${normalMonthlyBudgetTwd.toLocaleString()}/月）內即可自然達標，無須增加額外消費！`;

  return {
    monthlyEvaMiles,
    annualEvaMiles,
    currentMiles,
    targetMiles,
    gapMiles,
    monthsToTarget,
    targetReachYm,
    deltaMonthsVsBase,
    annualFeeTwd,
    annualFxFeeTwd,
    annualCardCostTwd,
    totalMonthlySpend,
    primaryMonthlySpend: Math.round((monthlyDomesticTwd + monthlyForeignTwd) * (primaryRatioPct / 100)),
    suppMonthlySpend: Math.round((monthlyDomesticTwd + monthlyForeignTwd) * ((100 - primaryRatioPct) / 100)),
    reversePlan: {
      desiredTravelYm,
      monthsUntilDeparture,
      monthsAvailableToAccumulate,
      requiredMonthlyMiles,
      requiredMonthlySpendTwd,
      exceedsNormalBudget,
      reverseAdvice,
    },
  };
}

/**
 * 7. 里程兌換價值分析（每哩 TWD 價值、機會成本與真實旅行淨成本）
 * 嚴守規則：不將原本日常消費計為里程成本，不將機票折抵視為投資獲利。
 */
export function computeRedemptionValue({
  cashTicketPrice1P = 172000,
  awardCashFees1P = 12380,
  milesUsed1P = 150000,
  passengers = 2,
  annualFeeTwd = 24000,
  accumulationYears = 2.0,
  foreignSpendSharePct = 25,
  foreignTxFeePct = 1.5,
  domesticRateTwd = 18,
  foreignRateTwd = 15,
  opportunityCashbackPct = 2.0,
  transferFeeTwd = 0,
}) {
  const totalCashTickets = cashTicketPrice1P * passengers;
  const totalAwardFees = awardCashFees1P * passengers;
  const totalMilesUsed = milesUsed1P * passengers;

  const grossSavings1P = Math.max(0, cashTicketPrice1P - awardCashFees1P);
  const grossSavings2P = grossSavings1P * passengers;
  const valuePerMileTwd = totalMilesUsed > 0 ? Number((grossSavings2P / totalMilesUsed).toFixed(2)) : 0;

  // 估算累積此筆里程所對應的信用卡邊際成本（僅計年費、海外手續費與放棄現金回饋的機會成本，絕不把日常消費本金計入！）
  const fxWeight = foreignSpendSharePct / 100;
  const domWeight = 1 - fxWeight;
  const blendedTwdPerMile = domWeight * domesticRateTwd + fxWeight * foreignRateTwd;
  const impliedNormalSpendTwd = Math.round(totalMilesUsed * blendedTwdPerMile);
  const impliedForeignSpendTwd = Math.round(impliedNormalSpendTwd * fxWeight);

  const totalAnnualFeeCost = Math.round(annualFeeTwd * accumulationYears);
  const totalForeignTxFeeCost = Math.round(impliedForeignSpendTwd * (foreignTxFeePct / 100));
  const opportunityCashbackCost = Math.round(impliedNormalSpendTwd * (opportunityCashbackPct / 100));

  // 使用里程後的真實整體旅行邊際成本（獎勵票稅費＋開票轉點費＋累積期間年費＋海外手續費＋放棄他卡現金回饋機會成本）
  const outOfPocketDirectCost = totalAwardFees + transferFeeTwd + totalAnnualFeeCost + totalForeignTxFeeCost;
  const economicTotalCost = outOfPocketDirectCost + opportunityCashbackCost;
  const netEconomicAdvantageVsCash = totalCashTickets - economicTotalCost;
  const netEffectiveCostPerMile = totalMilesUsed > 0 ? Number((economicTotalCost / totalMilesUsed).toFixed(2)) : 0;

  return {
    passengers,
    totalCashTickets,
    totalAwardFees,
    totalMilesUsed,
    grossSavings1P,
    grossSavings2P,
    valuePerMileTwd,
    impliedNormalSpendTwd,
    totalAnnualFeeCost,
    totalForeignTxFeeCost,
    opportunityCashbackCost,
    transferFeeTwd,
    outOfPocketDirectCost,
    economicTotalCost,
    netEconomicAdvantageVsCash,
    netEffectiveCostPerMile,
    verdict: netEconomicAdvantageVsCash > 0
      ? `即使納入年費、海外手續費與 ${opportunityCashbackPct}% 現金回饋機會成本，兌換雙人長榮歐洲皇璽桂冠艙仍較現金購票節省約 NT$${netEconomicAdvantageVsCash.toLocaleString()}（每哩兌換價值 NT$${valuePerMileTwd}）。`
      : `若計入所有年費與機會成本，整體邊際成本接近現金特惠票價，建議比較促銷現金票或搭配續卡禮／海外高回饋消費。`,
  };
}
