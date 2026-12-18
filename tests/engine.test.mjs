import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createDefaultUserState } from '../js/config.js';
import {
  parseDbsStatementText,
  parseDbsLedgerCsv,
  upsertStatementWithDedup,
  sha256Hex,
} from '../js/parser.js';
import {
  computeAccountsSummary,
  computeHistoricalMetrics,
  computeForecastScenarios,
  simulateRedemption,
  computeBackwardTravelPlan,
  simulateSpending,
  computeRedemptionValue,
} from '../js/engine.js';
import { mergeGasSnapshotIntoState } from '../js/sync.js';

const root = process.cwd();
const routes = JSON.parse(fs.readFileSync(path.join(root, 'data/europe_routes.json'), 'utf8')).routes;
const rules = JSON.parse(fs.readFileSync(path.join(root, 'data/rules_and_promos.json'), 'utf8'));

test('1. 解析星展 PDF 帳單文字：正確擷取飛行積金、國內外消費與正附卡，缺失欄位絕不虛構', () => {
  const mockDbsText = `
    星展(台灣)商業銀行 信用卡電子對帳單
    對帳單結帳日：116/01/11
    本期應繳總金額：NT$115,200
    正卡 卡號末四碼：2635
    2026/12/15 2026/12/18 誠品生活松菸店 3,600
    2026/12/20 2026/12/23 TOKYO HOTEL JPY 180000 37,500
    2026/12/20 2026/12/23 國外交易手續費 563
    附卡 卡號末四碼：7426
    2026/12/22 2026/12/25 SOGO百貨復興館 73,537
    回饋獎勵計畫明細
    上期飛行積金餘額：102,400
    本期新增飛行積金：6,785
    活動贈送飛行積金：1,000
    本期調整飛行積金：0
    已兌換飛行積金：0
    本期飛行積金總餘額：110,185
  `;
  const parsed = parseDbsStatementText(mockDbsText, { contentHash: 'abc1234567890def' });
  assert.equal(parsed.month, '2027-01');
  assert.equal(parsed.closingDate, '2027-01-11');
  assert.equal(parsed.prevPointsBalance, 102400);
  assert.equal(parsed.newPointsEarned, 6785);
  assert.equal(parsed.promoBonusPoints, 1000);
  assert.equal(parsed.endingPointsBalance, 110185);
  assert.equal(parsed.foreignSpend, 37500);
  assert.equal(parsed.foreignTxFee, 563);
  assert.equal(parsed.primaryCardSpend, 41663);
  assert.equal(parsed.supplementaryCardSpend, 73537);

  // 未含點數欄位的文字不可虛構點數餘額
  const partial = parseDbsStatementText('對帳單結帳日：2027/02/11\n本期消費總額：NT$50,000');
  assert.equal(partial.month, '2027-02');
  assert.equal(partial.endingPointsBalance, null);
  assert.equal(partial.newPointsEarned, null);
});

test('2. 端對端測試（核心交付驗證）：收到新星展帳單後，飛行積金餘額正確更新、防重複匯入，且 30 萬哩達標日自動重新計算', async () => {
  const state = createDefaultUserState();
  // 初始狀態：前 6 期已有歷史帳單，最新餘額 100,000 點
  const baseMonths = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  state.statements = baseMonths.map((m, i) => ({
    month: m,
    closingDate: `${m}-11`,
    source: 'browser_local_pdf_unlock',
    totalSpend: 105000,
    domesticSpend: 80000,
    foreignSpend: 25000,
    eligibleSpend: 105000,
    ineligibleSpend: 0,
    refundAmount: 0,
    newPointsEarned: 6000,
    promoBonusPoints: 0,
    pointsAdjusted: 0,
    endingPointsBalance: 70000 + i * 6000,
    contentHash: `hash-${m}`,
    revisions: [],
  }));
  state.accounts.dbsPoints.balance = 100000;
  state.accounts.dbsPoints.confirmed = true;

  const forecastBefore = computeForecastScenarios(state, rules, '2026-12-18');
  const monthsBefore = forecastBefore.scenarios.base.monthsToTarget;

  // 模擬收到 2027-01 新星展帳單（含大額歐洲旅遊海外消費＋續卡禮入帳，期末積金躍升至 124,000 點！）
  const newStmtText = `
    對帳單結帳日：2027/01/11
    上期飛行積金餘額：100,000
    本期新增飛行積金：14,000
    活動贈送飛行積金：10,000
    本期飛行積金總餘額：124,000
  `;
  const hash = (await sha256Hex(newStmtText)).slice(0, 16);
  const parsedNew = parseDbsStatementText(newStmtText, { contentHash: hash });

  const upsert1 = upsertStatementWithDedup(state.statements, parsedNew, 'test_new_bill');
  assert.equal(upsert1.status, 'inserted');
  state.statements = upsert1.statements;
  state.accounts.dbsPoints.balance = parsedNew.endingPointsBalance;

  // 驗證重複匯入完全相同的帳單會被 SHA-256 雜湊攔截
  const upsertDup = upsertStatementWithDedup(state.statements, parsedNew, 'test_dup_bill');
  assert.equal(upsertDup.status, 'duplicate_skipped');
  assert.equal(upsertDup.statements.length, 7);

  // 驗證餘額更新與達標日期自動提前重新計算
  const accAfter = computeAccountsSummary(state, rules, '2027-01-12');
  assert.equal(accAfter.dbsPointsRaw, 124000);
  assert.equal(accAfter.effectiveForTwoMiles, 124000);
  assert.equal(accAfter.shortfallMiles, 176000);

  const forecastAfter = computeForecastScenarios(state, rules, '2027-01-12');
  assert.ok(
    forecastAfter.scenarios.base.monthsToTarget < monthsBefore,
    `Expected monthsToTarget to decrease after new bill (${forecastAfter.scenarios.base.monthsToTarget} < ${monthsBefore})`
  );
  assert.ok(
    forecastAfter.scenarios.base.targetReachMonth < forecastBefore.scenarios.base.targetReachMonth,
    `Expected targetReachMonth to move earlier (${forecastAfter.scenarios.base.targetReachMonth} < ${forecastBefore.scenarios.base.targetReachMonth})`
  );
});

test('3. 長榮夫妻帳戶非合併規則與星展點數分離檢查', () => {
  const state = createDefaultUserState();
  state.accounts.dbsPoints.balance = 105450; // 105,000 可轉（450 零頭不足 1,000 單位）
  state.accounts.evaPrimary.balance = 20000;
  state.accounts.evaSpouse.balance = 38000; // 未滿單程 75,000，不可與珮茹合併開同張票！

  const summary = computeAccountsSummary(state, rules, '2026-12-18');
  assert.equal(summary.dbsConvertibleEva, 105000);
  assert.equal(summary.dbsRemainderUnconvertible, 450);
  assert.equal(summary.primaryPoolTotal, 125000);
  assert.equal(summary.spouseUsableForEurope, 0);
  assert.equal(summary.spouseStrandedMiles, 38000);
  assert.equal(summary.effectiveForTwoMiles, 125000);
  assert.equal(summary.naiveCombinedMiles, 163450);

  // 若先生帳戶獨立累積至 80,000 哩，即可獨立開立 1 段單程歐洲皇璽桂冠艙 (75,000 哩)
  state.accounts.evaSpouse.balance = 80000;
  const summary2 = computeAccountsSummary(state, rules, '2026-12-18');
  assert.equal(summary2.spouseUsableForEurope, 75000);
  assert.equal(summary2.spouseStrandedMiles, 5000);
  assert.equal(summary2.effectiveForTwoMiles, 200000);
});

test('4. 一次性大額消費識別與剔除：婚禮大額刷卡不膨脹常態預測速率', () => {
  const stmts = [
    { month: '2026-08', totalSpend: 90000, domesticSpend: 90000, foreignSpend: 0, newPointsEarned: 5000, oneOffLargeItems: [] },
    { month: '2026-09', totalSpend: 90000, domesticSpend: 90000, foreignSpend: 0, newPointsEarned: 5000, oneOffLargeItems: [] },
    {
      month: '2026-10',
      totalSpend: 390000,
      domesticSpend: 90000,
      foreignSpend: 300000,
      newPointsEarned: 25000,
      oneOffLargeItems: [{ merchant: 'WEDDING RESORT', amount: 300000 }],
      isOneOffOutlier: true,
    },
    { month: '2026-11', totalSpend: 90000, domesticSpend: 90000, foreignSpend: 0, newPointsEarned: 5000, oneOffLargeItems: [] },
  ];
  const hist = computeHistoricalMetrics(stmts, { domesticRateTwd: 18, foreignRateTwd: 15 });
  assert.equal(hist.avg6mPoints, 10000); // 原始均值被婚禮拉高到 10,000
  assert.equal(hist.normalMonthlyPoints, 5000); // 剔除婚禮一次性消費後準確回歸常態 5,000！
  assert.equal(hist.outlierMonths.length, 1);
});

test('5. Open Jaw 避開英國 LHR 離境稅 APD、混艙與星空聯盟頭等艙獨立比較', () => {
  const state = createDefaultUserState();
  const lhrRt = simulateRedemption(
    { outboundAirport: 'LHR', inboundAirport: 'LHR', isOpenJaw: false, passengers: 2, outboundCabin: 'RL', inboundCabin: 'RL', mode: 'award_rt' },
    routes, rules, state
  );
  const openJaw = simulateRedemption(
    { outboundAirport: 'LHR', inboundAirport: 'CDG', isOpenJaw: true, passengers: 2, outboundCabin: 'RL', inboundCabin: 'RL', mode: 'award_rt' },
    routes, rules, state
  );
  assert.equal(lhrRt.totalMilesRequired, 300000);
  assert.equal(openJaw.totalMilesRequired, 300000);
  assert.ok(lhrRt.extraCashTotal - openJaw.extraCashTotal >= 14000, 'Open Jaw LHR in / CDG out should save significant UK APD taxes');

  // 星空聯盟真正頭等艙獨立比較（490,000 哩／兩人，絕不與長榮 300,000 哩混淆）
  const firstCls = simulateRedemption(
    { outboundAirport: 'FRA', inboundAirport: 'FRA', isOpenJaw: false, passengers: 2, mode: 'star_alliance_first' },
    routes, rules, state
  );
  assert.equal(firstCls.isFirstClass, true);
  assert.equal(firstCls.totalMilesRequired, 490000);
});

test('6. 旅行日期逆推（各航司開放天數獨立計算＋風險預警）與消費反推不鼓勵超支', () => {
  const evaPlan = computeBackwardTravelPlan({
    desiredDepartureDate: '2028-05-15',
    airlineCode: 'BR',
    targetReachDate: '2027-09-15', // 晚於 360 天開放日 2027-05-21
    todayIso: '2026-12-18',
  }, rules);
  assert.equal(evaPlan.bookingWindowDays, 360);
  assert.equal(evaPlan.hasScheduleRisk, true);
  assert.ok(evaPlan.earliestSafeDepartureDate > '2028-05-15');

  const lhPlan = computeBackwardTravelPlan({
    desiredDepartureDate: '2028-05-15',
    airlineCode: 'LH',
    targetReachDate: '2027-09-15',
    todayIso: '2026-12-18',
  }, rules);
  assert.equal(lhPlan.bookingWindowDays, 85);
  assert.equal(lhPlan.hasScheduleRisk, false);

  // 消費反推超出正常預算時必須警示不鼓勵額外消費
  const state = createDefaultUserState();
  state.accounts.dbsPoints.balance = 50000;
  const sim = simulateSpending({
    monthlyDomesticTwd: 80000,
    monthlyForeignTwd: 15000,
    desiredTravelYm: '2028-03',
    normalMonthlyBudgetTwd: 100000,
  }, state, rules, '2026-12-18');
  assert.equal(sim.reversePlan.exceedsNormalBudget, true);
  assert.match(sim.reversePlan.reverseAdvice, /不建議增加非必要消費/);
});

test('7. 里程兌換價值計算（含機會成本）與 CSV／GAS Snapshot 匯入', () => {
  const val = computeRedemptionValue({
    cashTicketPrice1P: 172000,
    awardCashFees1P: 12380,
    milesUsed1P: 150000,
    passengers: 2,
    annualFeeTwd: 24000,
    accumulationYears: 2,
    opportunityCashbackPct: 2.0,
  });
  assert.equal(val.grossSavings2P, 319240);
  assert.equal(val.valuePerMileTwd, 1.06);
  assert.ok(val.netEconomicAdvantageVsCash > 100000);

  const csv = [
    '交易ID,消費日期,名稱,原幣,交易總額台幣,備註',
    'DBS-202701-0001,2026-12-20,百貨消費,TWD,36000,卡號末四碼：2635',
    'DBS-202701-0002,2026-12-22,海外飯店,JPY,30000,卡號末四碼：7426',
    'DBS-202701-0003,2026-12-22,國外交易手續費,TWD,450,卡號末四碼：7426',
  ].join('\n');
  const parsedCsv = parseDbsLedgerCsv(csv);
  assert.equal(parsedCsv.month, '2027-01');
  assert.equal(parsedCsv.domesticSpend, 36000);
  assert.equal(parsedCsv.foreignSpend, 30000);
  assert.equal(parsedCsv.foreignTxFee, 450);
  assert.equal(parsedCsv.estimatedPointsFromLedger, 4000); // 36000/18 + 30000/15
  assert.equal(parsedCsv.endingPointsBalance, null); // CSV 不含官方積金餘額，絕不虛構

  // GAS Snapshot 合併測試
  const merged = mergeGasSnapshotIntoState(createDefaultUserState(), {
    syncedAt: '2027-01-12T00:00:00Z',
    statements: [{ '帳單月份': '2027-01', '本期消費總額': 88000, '本期飛行積金總餘額': 115000, '本期實際新增積金': 5200 }],
    accounts: [{ '帳戶ID': 'DBS-PTS', '實際餘額': 115000 }],
  });
  assert.equal(merged.statements.length, 1);
  assert.equal(merged.accounts.dbsPoints.balance, 115000);
});
