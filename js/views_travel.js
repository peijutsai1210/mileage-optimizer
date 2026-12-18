/**
 * Mileage Optimizer — Travel Intelligence Views
 * (Europe Routes, Redemption & Backward Simulator, Award Seats, Promotions, History)
 */

import { SEAT_STATUS_OPTIONS } from './config.js';
import {
  renderMonthlySpendBarChart,
  renderMonthlyPointsChart,
  renderForecast36mChart,
  renderDonutRatio,
  renderRouteFeesComparisonChart,
} from './charts.js';
import { esc, fmtNum, fmtTwd } from './views_core.js';

/* ==========================================================================
   5. Europe Routes｜歐洲機票兌換資料庫
   ========================================================================== */
export function renderRoutesView(ctx) {
  const { routes, routeFilter, routeSeason } = ctx;
  const categories = [
    { id: 'ALL', label: `全部 (${routes.length})` },
    { id: 'EVA_DIRECT', label: '長榮自營直飛' },
    { id: 'EVA_ONE_STOP', label: '長榮自營經停' },
    { id: 'STAR_ALLIANCE', label: '星空聯盟轉機' },
    { id: 'STAR_ALLIANCE_FIRST', label: '星盟真正頭等艙（獨立比較）' },
    { id: 'CODESHARE_INELIGIBLE', label: '聯營不可換示警' },
  ];

  const filtered = routeFilter === 'ALL' ? routes : routes.filter(r => r.category === routeFilter);
  const fareKey = routeSeason === 'peak' ? 'cashFarePeak1P' : routeSeason === 'offPeak' ? 'cashFareOffPeak1P' : 'cashFareShoulder1P';
  const seasonLabel = routeSeason === 'peak' ? '旺季（6–8月／跨年）' : routeSeason === 'offPeak' ? '淡季（11–2月）' : '平季（春4–5月／秋9–10月）';

  return `
    <div class="callout" style="margin-bottom:16px">
      <strong>📌 長榮自營歐洲航點統一區域標準提醒：</strong>
      長榮航空自營亞洲↔歐洲全線採用統一區域兌換表（<strong>單人單程 75,000／來回 150,000／雙人來回 300,000 哩</strong>），不論飛倫敦、巴黎、米蘭、慕尼黑、維也納或阿姆斯特丹所需哩程皆相同。真正的選點差異在於<strong>機場稅費（尤其英國 LHR 2026 商務艙離境稅 APD 高達 £253/人）、是否直飛、機型（787-9 vs 777）與雙人位釋出難度</strong>！
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px">
      <div class="pill-tabs" style="margin:0">
        ${categories.map(c => `
          <button type="button" class="pill-tab ${routeFilter === c.id ? 'active' : ''}" data-action="set-route-filter" data-filter="${c.id}">${esc(c.label)}</button>
        `).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        <span style="font-size:12.5px;color:var(--ink-muted)">現金票價季節比較：</span>
        <select id="select-route-season" class="input" style="width:auto;padding:6px 12px;font-size:13px">
          <option value="offPeak" ${routeSeason === 'offPeak' ? 'selected' : ''}>淡季（11–2月）</option>
          <option value="shoulder" ${routeSeason === 'shoulder' ? 'selected' : ''}>平季（春4–5月／秋9–10月）</option>
          <option value="peak" ${routeSeason === 'peak' ? 'selected' : ''}>旺季（6–8月／節慶）</option>
        </select>
      </div>
    </div>

    <!-- Visual Tax/Fees Bar Comparison -->
    <div class="card" style="margin-bottom:18px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Cash Outlay Comparison (Two Passengers Round-Trip)</div>
          <h3 class="card-title">歐洲各機場雙人來回總現金稅費比較（含稅金＋2026/12/07 最新燃油附加費＋YR 訂位費）</h3>
        </div>
        <span class="badge badge-warn">倫敦 LHR 回程稅費最高（NT$43,560）</span>
      </div>
      ${renderRouteFeesComparisonChart(routes)}
    </div>

    <!-- Full 20-Field Comparison Table -->
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">2026 Verified Redemption Matrix · ${esc(seasonLabel)}</div>
          <h3 class="card-title">歐洲航點完整比較資料庫（含機型、座椅、稅金、每哩價值與來源）</h3>
        </div>
        <span class="badge badge-sage">最後查核：2026-12-18</span>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>機場／航線分類</th>
              <th>執飛航空＆班號</th>
              <th>直飛／飛行與轉機時間</th>
              <th>機型與商務艙座椅</th>
              <th class="num">單程／來回／雙人哩程</th>
              <th class="num">單人稅＋油＋YR／雙人總現金</th>
              <th class="num">同條件現金票價(人)＆每哩價值</th>
              <th>機位狀態＆雙人適宜度</th>
              <th>查核日＆官方來源</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(r => {
              const cash1P = r[fareKey] || 0;
              const vpm = (r.milesRoundTrip2P > 0 && cash1P > 0)
                ? ((cash1P * 2 - r.totalCashFees2P) / r.milesRoundTrip2P).toFixed(2)
                : null;
              const badgeCls = r.category === 'EVA_DIRECT' ? 'badge-forest'
                : r.category === 'EVA_ONE_STOP' ? 'badge-sage'
                  : r.category === 'STAR_ALLIANCE_FIRST' ? 'badge-gold'
                    : r.category === 'CODESHARE_INELIGIBLE' ? 'badge-warn' : 'badge-muted';
              return `
                <tr style="${r.isFirstClass ? 'background:rgba(196,167,125,0.08)' : ''}">
                  <td>
                    <strong style="color:var(--forest);font-size:14px">${esc(r.origin)} → ${esc(r.destination)}</strong>
                    <div><strong>${esc(r.cityZh)}</strong> <small class="text-muted">${esc(r.country)}</small></div>
                    <div style="margin-top:4px"><span class="badge ${badgeCls}">${esc(r.categoryLabel)}</span></div>
                  </td>
                  <td>
                    <strong>${esc(r.airline)}</strong>
                    <div class="num" style="font-size:12px;color:var(--ink-muted)">${esc(r.flightNumbers)}</div>
                    <div style="font-size:11.5px;color:var(--ink-faint)">${esc(r.frequency)}</div>
                  </td>
                  <td>
                    <div><strong>${r.isDirect ? '直飛' : '經停／轉機'}</strong></div>
                    <div style="font-size:12px">${esc(r.durationDisplay)}</div>
                    <div style="font-size:11.5px;color:var(--ink-muted)">${esc(r.stopoverNote)}</div>
                  </td>
                  <td>
                    <div><strong>${esc(r.aircraft)}</strong></div>
                    <div style="font-size:11.5px;color:var(--ink-muted)">${esc(r.seatType)}</div>
                  </td>
                  <td class="num">
                    ${r.milesRoundTrip2P > 0 ? `
                      <div>單程 ${fmtNum(r.milesOneWay1P)}</div>
                      <div>來回 ${fmtNum(r.milesRoundTrip1P)}</div>
                      <strong style="color:var(--forest)">雙人 ${fmtNum(r.milesRoundTrip2P)} 哩</strong>
                    ` : '<span class="badge badge-warn">不適用兌換</span>'}
                  </td>
                  <td class="num">
                    ${r.totalCashFees2P > 0 ? `
                      <div style="font-size:11.5px">稅 ${fmtTwd(r.taxesTwd1P)}＋油 ${fmtTwd(r.fuelSurchargeTwd1P)}＋YR ${fmtTwd(r.yrBookingFeeTwd1P)}</div>
                      <strong class="${r.destination === 'LHR' ? 'text-warn' : ''}">雙人 ${fmtTwd(r.totalCashFees2P)}</strong>
                      <div style="font-size:11px;color:var(--ink-muted);margin-top:3px">${esc(r.taxAdvantageNote)}</div>
                    ` : '—'}
                  </td>
                  <td class="num">
                    ${cash1P > 0 ? `
                      <div>${fmtTwd(cash1P)} /人</div>
                      <strong style="color:var(--forest)">NT$${vpm} /哩</strong>
                    ` : '—'}
                  </td>
                  <td>
                    <span class="badge badge-muted">${esc(r.availabilityStatus)}</span>
                    <div style="font-size:12px;margin-top:4px">${esc(r.suitableForTwo)}</div>
                    <div style="font-size:11px;color:var(--ink-faint);margin-top:2px">難度：${esc(r.dualSeatDifficulty)}</div>
                  </td>
                  <td style="font-size:11.5px">
                    <div class="num">${esc(r.lastVerifiedDate)}</div>
                    <a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(r.sourceName)} ↗</a>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ==========================================================================
   6. Simulator｜兌換模擬器 + 旅行日期逆推 + 里程價值分析（Sections 8, 10, 13）
   ========================================================================== */
export function renderSimulatorView(ctx) {
  const { simTab, simParams, simResult, comparisonMatrix, backward, valueParams, valueResult, routes, rules } = ctx;

  const gateways = [
    { code: 'CDG', name: '巴黎 CDG（長榮直飛）' },
    { code: 'MXP', name: '米蘭 MXP（長榮直飛・低稅）' },
    { code: 'VIE', name: '維也納 VIE（長榮直飛／經停）' },
    { code: 'MUC', name: '慕尼黑 MUC（長榮直飛）' },
    { code: 'AMS', name: '阿姆斯特丹 AMS（長榮經停）' },
    { code: 'LHR', name: '倫敦 LHR（長榮經停・注意回程高APD）' },
    { code: 'FCO', name: '羅馬 FCO（星盟轉機）' },
    { code: 'FRA', name: '法蘭克福 FRA（星盟轉機）' },
    { code: 'ZRH', name: '蘇黎世 ZRH（星盟轉機）' },
  ];

  return `
    <div class="pill-tabs">
      <button type="button" class="pill-tab ${simTab === 'redemption' ? 'active' : ''}" data-action="set-sim-tab" data-tab="redemption">① 機票兌換模擬器（含 Open Jaw & 頭等艙對照）</button>
      <button type="button" class="pill-tab ${simTab === 'backward' ? 'active' : ''}" data-action="set-sim-tab" data-tab="backward">② 旅行日期逆推時間軸（360 天訂位視窗）</button>
      <button type="button" class="pill-tab ${simTab === 'value' ? 'active' : ''}" data-action="set-sim-tab" data-tab="value">③ 里程兌換價值與機會成本分析</button>
    </div>

    ${simTab === 'redemption' ? `
      <div class="grid-2" style="margin-bottom:20px">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">Interactive Redemption Configurator</div>
              <h3 class="card-title">自由調整行程與兌換方案</h3>
            </div>
          </div>
          <form id="form-redemption-sim" class="stack" style="gap:10px">
            <div class="grid-2" style="gap:10px">
              <div class="field">
                <label>出發機場</label>
                <select name="origin" class="input">
                  <option value="TPE" ${simParams.origin === 'TPE' ? 'selected' : ''}>台北桃園（TPE）</option>
                  <option value="KHH" ${simParams.origin === 'KHH' ? 'selected' : ''}>高雄小港（KHH 須接駁）</option>
                </select>
              </div>
              <div class="field">
                <label>旅客人數</label>
                <select name="passengers" class="input">
                  <option value="2" ${simParams.passengers === 2 ? 'selected' : ''}>2 人（夫妻雙人目標）</option>
                  <option value="1" ${simParams.passengers === 1 ? 'selected' : ''}>1 人（單人試算）</option>
                </select>
              </div>
            </div>
            <div class="grid-2" style="gap:10px">
              <div class="field">
                <label>去程抵達歐洲機場</label>
                <select name="outboundAirport" class="input">
                  ${gateways.map(g => `<option value="${g.code}" ${simParams.outboundAirport === g.code ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>回程出發歐洲機場 ${simParams.isOpenJaw ? '（Open Jaw 不同點進出）' : '（同機場來回）'}</label>
                <select name="inboundAirport" class="input" ${simParams.isOpenJaw ? '' : 'disabled'}>
                  ${gateways.map(g => `<option value="${g.code}" ${simParams.inboundAirport === g.code ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
                </select>
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
              <input type="checkbox" name="isOpenJaw" ${simParams.isOpenJaw ? 'checked' : ''} />
              <span>啟用不同機場進出（Open Jaw，例如倫敦 LHR 進、巴黎 CDG／米蘭 MXP 出避開 £253 英國 APD）</span>
            </label>
            <div class="grid-2" style="gap:10px">
              <div class="field">
                <label>兌換模式</label>
                <select name="mode" class="input">
                  <option value="award_rt" ${simParams.mode === 'award_rt' ? 'selected' : ''}>長榮自營來回酬賓票（標準 150k/人）</option>
                  <option value="award_split_ow" ${simParams.mode === 'award_split_ow' ? 'selected' : ''}>長榮去回程分開單程兌換（搶 360 天首波）</option>
                  <option value="star_alliance_biz" ${simParams.mode === 'star_alliance_biz' ? 'selected' : ''}>星空聯盟夥伴商務艙（180k/人）</option>
                  <option value="cash_upgrade_pe_lt" ${simParams.mode === 'cash_upgrade_pe_lt' ? 'selected' : ''}>買合格豪經經典(L/T)＋哩程升等（70k/人）</option>
                  <option value="cash_upgrade_pe_k" ${simParams.mode === 'cash_upgrade_pe_k' ? 'selected' : ''}>買合格豪經尊寵(K)＋哩程升等（63k/人）</option>
                  <option value="star_alliance_first" ${simParams.mode === 'star_alliance_first' ? 'selected' : ''}>【獨立比較】星空聯盟真正頭等艙 O 艙（245k/人）</option>
                </select>
              </div>
              <div class="field">
                <label>出發季節（影響同條件現金票價比較）</label>
                <select name="season" class="input">
                  <option value="offPeak" ${simParams.season === 'offPeak' ? 'selected' : ''}>淡季（11–2月）</option>
                  <option value="shoulder" ${simParams.season === 'shoulder' ? 'selected' : ''}>平季（春4–5月／秋9–10月）</option>
                  <option value="peak" ${simParams.season === 'peak' ? 'selected' : ''}>旺季（6–8月／跨年）</option>
                </select>
              </div>
            </div>
            <div class="grid-2" style="gap:10px">
              <div class="field">
                <label>去程艙等（長榮自營支援混艙）</label>
                <select name="outboundCabin" class="input">
                  <option value="RL" ${simParams.outboundCabin === 'RL' ? 'selected' : ''}>皇璽桂冠艙（75,000 哩/段）</option>
                  <option value="PE" ${simParams.outboundCabin === 'PE' ? 'selected' : ''}>豪華經濟艙（55,000 哩/段）</option>
                  <option value="EC" ${simParams.outboundCabin === 'EC' ? 'selected' : ''}>經濟艙（50,000 哩/段）</option>
                </select>
              </div>
              <div class="field">
                <label>回程艙等</label>
                <select name="inboundCabin" class="input">
                  <option value="RL" ${simParams.inboundCabin === 'RL' ? 'selected' : ''}>皇璽桂冠艙（75,000 哩/段）</option>
                  <option value="PE" ${simParams.inboundCabin === 'PE' ? 'selected' : ''}>豪華經濟艙（55,000 哩/段）</option>
                  <option value="EC" ${simParams.inboundCabin === 'EC' ? 'selected' : ''}>經濟艙（50,000 哩/段）</option>
                </select>
              </div>
            </div>
          </form>
        </div>

        <div class="card card-forest">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">${simResult.isFirstClass ? 'Independent First Class Benchmark' : 'Simulated Itinerary Breakdown'}</div>
              <h3 class="card-title">${esc(simResult.origin)} → ${esc(simResult.outboundAirport)}${simResult.isOpenJaw ? ` // ${esc(simResult.inboundAirport)}` : ''} → ${esc(simResult.origin)}（${simResult.passengers} 人）</h3>
            </div>
            ${simResult.isFirstClass ? '<span class="badge badge-gold">真正頭等艙（非長榮皇璽桂冠）</span>' : '<span class="badge" style="background:rgba(196,167,125,0.22);color:#F8F7F3">長榮／星盟試算</span>'}
          </div>
          <div class="grid-2" style="gap:14px;margin-bottom:14px">
            <div><span style="font-size:12px;opacity:.75">所需總哩程</span><br/><strong class="num" style="font-size:28px;color:var(--gold)">${fmtNum(simResult.totalMilesRequired)} 哩</strong><div style="font-size:11.5px;opacity:.75">每人 ${fmtNum(simResult.perPersonMiles)} 哩</div></div>
            <div><span style="font-size:12px;opacity:.75">尚缺哩程＆預估達標</span><br/><strong class="num" style="font-size:24px">${fmtNum(simResult.shortfallMiles)} 哩</strong><div style="font-size:11.5px;opacity:.75">基準預計達標：${esc(simResult.estReachMonth)}（約 ${simResult.estMonthsToReach} 個月）</div></div>
            <div><span style="font-size:12px;opacity:.75">額外現金支出（稅金＋油＋YR${simParams.mode.startsWith('cash_upgrade') ? '＋豪經底票' : ''}）</span><br/><strong class="num" style="font-size:20px">${fmtTwd(simResult.extraCashTotal)}</strong><div style="font-size:11.5px;opacity:.75">每人 ${fmtTwd(simResult.extraCash1P)}</div></div>
            <div><span style="font-size:12px;opacity:.75">每哩兌換價值（對照同條件現金）</span><br/><strong class="num" style="font-size:20px;color:#7EE2B8">NT$${simResult.valuePerMileTwd} /哩</strong><div style="font-size:11.5px;opacity:.75">同條件現金約 ${fmtTwd(simResult.cashFareTotal)}</div></div>
          </div>
          <div style="font-size:12.5px;border-top:1px solid rgba(248,247,243,0.16);padding-top:12px;display:flex;flex-direction:column;gap:6px">
            <div><strong>便利性評估：</strong>${esc(simResult.convenienceLabel)}｜<strong>訂位狀態：</strong>${esc(simResult.availabilityStatus)}</div>
            ${simResult.restrictions.map(r => `<div style="color:#F3D9B1">• ${esc(r)}</div>`).join('')}
          </div>
        </div>
      </div>

      <!-- Preset Side-by-Side Comparison Matrix -->
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Strategy Comparison Matrix (2 Passengers)</div>
            <h3 class="card-title">七大雙人歐洲兌換方案即時橫向比較（含真正頭等艙獨立列）</h3>
          </div>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>方案名稱</th><th class="num">雙人所需哩程</th><th class="num">尚缺哩程</th><th class="num">預計達標</th><th class="num">額外現金支出</th><th class="num">每哩價值</th><th>特色與限制</th></tr>
            </thead>
            <tbody>
              ${comparisonMatrix.map(row => `
                <tr style="${row.isFirstClass ? 'background:rgba(196,167,125,0.1)' : ''}">
                  <td><strong>${esc(row.label)}</strong>${row.isFirstClass ? ' <span class="badge badge-gold">獨立頭等艙</span>' : ''}</td>
                  <td class="num"><strong>${fmtNum(row.res.totalMilesRequired)}</strong></td>
                  <td class="num">${fmtNum(row.res.shortfallMiles)}</td>
                  <td class="num">${esc(row.res.estReachMonth)}</td>
                  <td class="num">${fmtTwd(row.res.extraCashTotal)}</td>
                  <td class="num"><strong style="color:var(--forest)">NT$${row.res.valuePerMileTwd}</strong></td>
                  <td style="font-size:12px;color:var(--ink-muted)">${esc(row.note)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : simTab === 'backward' ? `
      <!-- Section 10: Backward Travel Planning -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">Reverse Travel Milestone Planner</div>
              <h3 class="card-title">旅行日期逆推設定（依各航司實際開放規則）</h3>
            </div>
          </div>
          <form id="form-backward-plan" class="stack" style="gap:12px;margin-bottom:16px">
            <div class="field">
              <label>希望歐洲出發日期</label>
              <input name="desiredDepartureDate" type="date" class="input" value="${esc(ctx.backwardParams.desiredDepartureDate)}" />
            </div>
            <div class="field">
              <label>承運航空公司（各航司開放天數不同，絕不套用同一數字）</label>
              <select name="airlineCode" class="input">
                ${(rules?.evaRules?.airlineBookingWindows || []).map(w => `
                  <option value="${esc(w.code)}" ${ctx.backwardParams.airlineCode === w.code ? 'selected' : ''}>${esc(w.airline)} — 出發前 ${w.days} 天開放</option>
                `).join('')}
              </select>
            </div>
            <div class="field">
              <label>預計星展分批轉點次數（每工作日限轉 1 次，每次約 5 工作天）</label>
              <input name="transferBatchesNeeded" type="number" min="1" max="5" class="input num" value="${ctx.backwardParams.transferBatchesNeeded}" />
            </div>
          </form>

          <div class="callout ${backward.hasScheduleRisk ? 'warn' : 'ok'}" style="margin-bottom:14px">
            <strong>${backward.hasScheduleRisk ? '⚠️ 行程風險預警：達標日晚於建議轉點日' : '✅ 行程時程充裕：可完整趕上首波雙人放位視窗'}</strong>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px">
              ${backward.recommendations.map(rec => `<li style="margin-bottom:4px">${esc(rec)}</li>`).join('')}
            </ul>
          </div>

          <div class="callout gold" style="font-size:12.5px">
            <strong>雙里程碑分離原則：</strong>
            「里程已達標（300,000 哩）」與「雙人商務艙機票已成功確認」是兩件完全不同的里程碑。開放訂位日（${esc(backward.bookingOpenDate)}）起請先鎖定機票，確認雙人同班開票後再訂不可退歐洲住宿。
          </div>
        </div>

        <div class="card card-ivory">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">7-Step Chronological Boarding Timeline</div>
              <h3 class="card-title">${esc(backward.carrier.airline)} 逆推關鍵日期表</h3>
            </div>
            <span class="badge badge-forest">提前 ${backward.bookingWindowDays} 天開放</span>
          </div>
          <div class="timeline">
            ${backward.milestones.map(m => `
              <div class="timeline-item ${m.type === 'mileage_milestone' || m.type === 'ticket_milestone' || m.type === 'departure' ? 'milestone' : ''}">
                <div class="timeline-date">STEP ${m.step} · ${esc(m.date)}</div>
                <div class="timeline-title">${esc(m.title)}</div>
                <p class="timeline-note">${esc(m.note)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    ` : `
      <!-- Section 13: Redemption Value Analysis -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">True Economic Value Calculator</div>
              <h3 class="card-title">里程兌換價值 vs 現金購票完整拆解</h3>
            </div>
          </div>
          <form id="form-value-calc" class="stack" style="gap:10px">
            <div class="grid-2" style="gap:10px">
              <div class="field"><label>同日期同艙等現金機票（單人 TWD）</label><input name="cashTicketPrice1P" type="number" step="1000" class="input num" value="${valueParams.cashTicketPrice1P}" /></div>
              <div class="field"><label>獎勵機票稅金＋燃油＋YR（單人 TWD）</label><input name="awardCashFees1P" type="number" step="500" class="input num" value="${valueParams.awardCashFees1P}" /></div>
            </div>
            <div class="grid-2" style="gap:10px">
              <div class="field"><label>使用哩程數（單人）</label><input name="milesUsed1P" type="number" step="5000" class="input num" value="${valueParams.milesUsed1P}" /></div>
              <div class="field"><label>累積耗時年數（攤提年費）</label><input name="accumulationYears" type="number" step="0.5" min="0.5" max="5" class="input num" value="${valueParams.accumulationYears}" /></div>
            </div>
            <div class="grid-3" style="gap:10px">
              <div class="field"><label>信用卡年費 (TWD/年)</label><input name="annualFeeTwd" type="number" step="1000" class="input num" value="${valueParams.annualFeeTwd}" /></div>
              <div class="field"><label>海外消費比例 (%)</label><input name="foreignSpendSharePct" type="number" min="0" max="100" class="input num" value="${valueParams.foreignSpendSharePct}" /></div>
              <div class="field"><label>他卡現金回饋機會成本 (%)</label><input name="opportunityCashbackPct" type="number" step="0.1" min="0" max="5" class="input num" value="${valueParams.opportunityCashbackPct}" /></div>
            </div>
          </form>
          <div class="callout" style="margin-top:14px;font-size:12.5px">
            <strong>財務分析紀律聲明：</strong>
            本分析<strong>絕不將原本就會發生的日常刷卡支出本金視為取得里程的成本</strong>，亦<strong>不將機票節省票款視為投資獲利</strong>；僅客觀揭露使用里程卡相較於無年費現金回饋卡的真實邊際成本（年費＋海外手續費＋放棄之現金回饋機會成本＋獎勵票稅費）。
          </div>
        </div>

        <div class="card card-ivory">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">TWD per Mile Breakdown (For Two)</div>
              <h3 class="card-title">雙人兌換效益報告</h3>
            </div>
            <span class="badge badge-forest">NT$${valueResult.valuePerMileTwd} / 哩</span>
          </div>
          <div class="grid-2" style="gap:12px;margin-bottom:14px">
            <div class="kpi-card"><div class="kpi-label">雙人節省現金票款（扣稅費前）</div><div class="kpi-val">${fmtTwd(valueResult.grossSavings2P)}</div><div class="kpi-sub">單人節省 ${fmtTwd(valueResult.grossSavings1P)}</div></div>
            <div class="kpi-card"><div class="kpi-label">每哩兌換價值</div><div class="kpi-val">NT$${valueResult.valuePerMileTwd}</div><div class="kpi-sub">（${fmtTwd(valueResult.totalCashTickets)} − ${fmtTwd(valueResult.totalAwardFees)}）÷ ${fmtNum(valueResult.totalMilesUsed)}</div></div>
          </div>
          <div class="table-scroll" style="margin-bottom:14px">
            <table class="data-table">
              <tbody>
                <tr><td>同條件雙人現金商務艙票價</td><td class="num"><strong>${fmtTwd(valueResult.totalCashTickets)}</strong></td></tr>
                <tr><td>① 雙人獎勵機票稅金、燃油附加費與 YR 費</td><td class="num">${fmtTwd(valueResult.totalAwardFees)}</td></tr>
                <tr><td>② 星展轉長榮手續費</td><td class="num">${fmtTwd(valueResult.transferFeeTwd)}（免費）</td></tr>
                <tr><td>③ 累積期間信用卡年費（${valueParams.accumulationYears} 年）</td><td class="num">${fmtTwd(valueResult.totalAnnualFeeCost)}</td></tr>
                <tr><td>④ 對應海外交易手續費（1.5%）</td><td class="num">${fmtTwd(valueResult.totalForeignTxFeeCost)}</td></tr>
                <tr><td>⑤ 放棄其他信用卡 ${valueParams.opportunityCashbackPct}% 現金回饋之機會成本</td><td class="num">${fmtTwd(valueResult.opportunityCashbackCost)}</td></tr>
                <tr style="background:var(--ivory-deep)"><td><strong>使用里程後整體旅行真實邊際成本（①–⑤合計）</strong></td><td class="num"><strong>${fmtTwd(valueResult.economicTotalCost)}</strong></td></tr>
                <tr style="background:var(--ok-soft)"><td><strong>相較直接現金購票之淨經濟優勢</strong></td><td class="num"><strong style="color:var(--ok)">${fmtTwd(valueResult.netEconomicAdvantageVsCash)}</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="callout ok">${esc(valueResult.verdict)}</div>
        </div>
      </div>
    `}
  `;
}

/* ==========================================================================
   7. Award Seats｜獎勵機位追蹤（Section 9）
   ========================================================================== */
export function renderSeatsView(ctx) {
  const { state, rules, backward } = ctx;
  const watches = state.awardSeatWatches || [];
  const searchUrl = rules?.evaRules?.officialUrls?.awardSeatSearch || 'https://booking.evaair.com/flyeva/eva/b2c/plan-your-journey/award-upgrade-availability/login.aspx?lang=zh-tw';

  const statusBadge = (st) => {
    if (st === 'Available for Two') return 'badge-ok';
    if (st === 'Available for One') return 'badge-warn';
    if (st === 'Waitlist') return 'badge-gold';
    if (st === 'Unavailable') return 'badge-warn';
    return 'badge-muted';
  };

  return `
    <div class="callout" style="margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <div style="max-width:780px">
        <strong>🛡️ 合法查詢聲明：</strong>
        本系統<strong>絕不將一般付費航班剩餘座位誤視為獎勵機位（I 艙）</strong>，亦絕不透過未授權爬蟲或代存密碼自動登入您的長榮會員帳戶。請透過長榮官方酬賓空位查詢入口查證後，將單人／雙人實測結果記錄於此，並搭配 360 天開票視窗提醒。
      </div>
      <a href="${esc(searchUrl)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">前往長榮官方酬賓空位查詢 ↗</a>
    </div>

    <div class="grid-3" style="margin-bottom:18px">
      <div class="kpi-card">
        <div class="kpi-label"><span>確認雙人可換（Available for Two）</span><span class="badge badge-ok">目標</span></div>
        <div class="kpi-val">${watches.filter(w => w.status === 'Available for Two').length}</div>
        <div class="kpi-sub">已人工查證同班具 2 席以上 I 艙</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>僅單人可換／候補</span><span class="badge badge-gold">需備案</span></div>
        <div class="kpi-val">${watches.filter(w => w.status === 'Available for One' || w.status === 'Waitlist').length}</div>
        <div class="kpi-sub">長榮長程商務艙常僅釋出 1 席，可檢視 ±3 天或分航點</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>下一關鍵開票開放日</span><span class="badge badge-forest">360 天規則</span></div>
        <div class="kpi-val" style="font-size:22px">${esc(backward.bookingOpenDate)}</div>
        <div class="kpi-sub">對應目標出發日 ${esc(state.settings.targetDepartureDate)}</div>
      </div>
    </div>

    <!-- Add Award Seat Watch -->
    <div class="card card-ivory" style="margin-bottom:18px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Log Verified Award Inventory Check</div>
          <h3 class="card-title">新增／記錄獎勵機位查核（支援去回程分開、彈性日期與雙人比較）</h3>
        </div>
      </div>
      <form id="form-add-seat-watch" class="grid-4" style="gap:10px;align-items:end">
        <div class="field">
          <label>去／回程</label>
          <select name="direction" class="input">
            <option value="outbound">去程（台北 → 歐洲）</option>
            <option value="inbound">回程（歐洲 → 台北）</option>
          </select>
        </div>
        <div class="field">
          <label>航段（例：TPE-CDG / MXP-TPE）</label>
          <input name="routePair" class="input" value="TPE-CDG" required />
        </div>
        <div class="field">
          <label>航班號碼</label>
          <input name="flightNumber" class="input" placeholder="BR87" required />
        </div>
        <div class="field">
          <label>目標日期（彈性 ±天數）</label>
          <div style="display:flex;gap:6px">
            <input name="travelDate" type="date" class="input" value="${esc(state.settings.targetDepartureDate)}" required />
            <input name="flexDays" type="number" min="0" max="14" class="input num" style="width:68px" value="3" title="彈性加減天數" />
          </div>
        </div>
        <div class="field">
          <label>查核狀態（5 種標準狀態）</label>
          <select name="status" class="input">
            ${SEAT_STATUS_OPTIONS.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>單人查詢結果</label>
          <select name="seatsForOne" class="input">
            <option value="unknown">未查詢</option>
            <option value="yes">有位（可立即確認）</option>
            <option value="waitlist">僅候補</option>
            <option value="no">無位</option>
          </select>
        </div>
        <div class="field">
          <label>備註（機型／混艙／替代日）</label>
          <input name="note" class="input" placeholder="例：±2 天中僅週三有 2 席" />
        </div>
        <button type="submit" class="btn btn-primary">新增機位追蹤</button>
      </form>
    </div>

    <!-- Tracked Award Seats Table -->
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Active Award Watchlist (${watches.length})</div>
          <h3 class="card-title">歐洲雙人獎勵機位追蹤清冊</h3>
        </div>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr><th>方向</th><th>航段＆航班</th><th>目標日期（彈性）</th><th>艙等</th><th>雙人狀態（即時切換）</th><th>單人對照</th><th>備註</th><th></th></tr>
          </thead>
          <tbody>
            ${watches.map(w => `
              <tr>
                <td><span class="badge ${w.direction === 'outbound' ? 'badge-forest' : 'badge-gold'}">${w.direction === 'outbound' ? '去程' : '回程'}</span></td>
                <td><strong>${esc(w.origin)} → ${esc(w.destination)}</strong><div class="num" style="font-size:12px;color:var(--ink-muted)">${esc(w.flightNumber)}</div></td>
                <td class="num"><strong>${esc(w.travelDate)}</strong><div style="font-size:11.5px;color:var(--ink-faint)">彈性 ±${w.flexDays || 0} 天｜查核 ${esc(w.queryDate)}</div></td>
                <td>${esc(w.cabin)}</td>
                <td>
                  <select class="input" style="padding:5px 8px;font-size:12px" data-action="update-seat-status" data-id="${esc(w.id)}">
                    ${SEAT_STATUS_OPTIONS.map(o => `<option value="${esc(o.value)}" ${w.status === o.value ? 'selected' : ''}>${esc(o.value)}</option>`).join('')}
                  </select>
                  <div style="margin-top:4px"><span class="badge ${statusBadge(w.status)}">${esc(w.status)}</span></div>
                </td>
                <td style="font-size:12px">${w.seatsForOne === 'yes' ? '單人有位' : w.seatsForOne === 'waitlist' ? '單人候補' : w.seatsForOne === 'no' ? '無位' : '未確認'}</td>
                <td style="font-size:12px;color:var(--ink-muted)">${esc(w.note)}</td>
                <td><button type="button" class="btn btn-ghost btn-sm" data-action="delete-seat-watch" data-id="${esc(w.id)}">刪除</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ==========================================================================
   8. Promotions｜里程促銷雷達（Section 11）
   ========================================================================== */
export function renderPromotionsView(ctx) {
  const { state, rules, accounts, forecast } = ctx;
  const allPromos = [...(rules?.promotions || []), ...(state.customPromos || [])];
  const twPromos = allPromos.filter(p => p.region !== 'OVERSEAS_EXCLUDED');
  const overseasPromos = allPromos.filter(p => p.region === 'OVERSEAS_EXCLUDED');
  const baseRate = forecast.scenarios.base.effectiveMonthlyRate || 6000;
  const dbsBal = accounts.dbsPointsRaw || 0;

  const extraMilesFor = (p) => {
    if (p.fixedBonusMiles > 0) return p.fixedBonusMiles;
    if (p.bonusRatePct > 0 && p.eligibleForUser && !/買哩/.test(p.title)) {
      const est = Math.round(dbsBal * (p.bonusRatePct / 100));
      return p.capMiles ? Math.min(est, p.capMiles) : est;
    }
    return 0;
  };

  return `
    <div class="callout ok" style="margin-bottom:18px">
      <strong>🔒 促銷嚴格分流＆絕不自動轉點聲明：</strong>
      本系統將<strong>台灣星展飛行世界之極卡適用活動</strong>與<strong>海外信用卡活動（如美國 Citi／新加坡 DBS）</strong>嚴格分區，凡不符合您卡別資格的海外高加碼活動<strong>絕不納入個人達標預測</strong>；任何買哩或轉點操作皆須由您親自於銀行／航空官網確認執行。
    </div>

    <div class="card" style="margin-bottom:20px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Taiwan DBS Travel World Elite & EVA Air</div>
          <h3 class="card-title">台灣適用之里程促銷與年度權益動態</h3>
        </div>
        <span class="badge badge-forest">每日自動監控官網</span>
      </div>
      <div class="stack" style="gap:12px">
        ${twPromos.map(p => {
          const extra = extraMilesFor(p);
          const monthsSaved = extra > 0 && baseRate > 0 ? (extra / baseRate).toFixed(1) : '0';
          return `
            <div style="border:1px solid var(--border);border-radius:12px;padding:16px 18px;background:${p.eligibleForUser ? 'var(--ivory)' : 'rgba(184,107,75,0.05)'}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:8px">
                <div>
                  <span class="badge ${p.eligibleForUser ? 'badge-ok' : 'badge-warn'}">${p.eligibleForUser ? '✔ 您符合活動資格' : '⚠️ 資格受限／不適用星展轉點'}</span>
                  <span class="badge badge-sage" style="margin-left:6px">${esc(p.bonusType)}</span>
                </div>
                <span class="num" style="font-size:12px;color:var(--ink-faint)">期間：${esc(p.startDate)} ～ ${esc(p.endDate)}</span>
              </div>
              <h4 style="margin:0 0 6px;font-size:16.5px;color:var(--forest)">${esc(p.title)}</h4>
              <p style="margin:0 0 10px;font-size:13px;color:var(--ink)">${esc(p.eligibilityReason)}</p>
              <div class="grid-4" style="gap:10px;font-size:12.5px;border-top:1px solid var(--border);padding-top:10px">
                <div><span class="text-muted">適用卡別與門檻</span><br/><strong>${esc(p.applicableCard)}</strong><br/><small class="text-muted">${esc(p.threshold)}</small></div>
                <div><span class="text-muted">手續費與加碼上限</span><br/><strong>${fmtTwd(p.feeTwd)}</strong>｜上限 ${p.capMiles ? fmtNum(p.capMiles) : '無上限'}</div>
                <div><span class="text-muted">預計可額外取得</span><br/><strong class="num" style="color:var(--forest)">${extra > 0 ? `+${fmtNum(extra)} 哩` : '無額外贈哩'}</strong><br/><small class="text-muted">${extra > 0 ? `可提早約 ${monthsSaved} 個月達標` : '—'}</small></div>
                <div><span class="text-muted">官方來源（查核 ${esc(p.lastChecked)}）</span><br/><a href="${esc(p.sourceUrl)}" target="_blank" rel="noopener">${esc(p.sourceName)} ↗</a></div>
              </div>
              ${p.notes ? `<div style="margin-top:8px;font-size:12px;color:var(--ink-muted)">備註：${esc(p.notes)}</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Strictly Isolated Overseas Promos -->
    <div class="card" style="margin-bottom:20px;border-style:dashed">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Strictly Isolated — Excluded from Your Forecast</div>
          <h3 class="card-title">海外信用卡活動參考區（不符合台灣星展卡資格・已隔離）</h3>
        </div>
        <span class="badge badge-warn">絕不計入您的預測</span>
      </div>
      <div class="grid-2">
        ${overseasPromos.map(p => `
          <div style="border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--paper);opacity:.86">
            <span class="badge badge-warn" style="margin-bottom:6px">不符合台灣星展資格</span>
            <h4 style="margin:0 0 6px;font-size:15px">${esc(p.title)}</h4>
            <p style="margin:0 0 6px;font-size:12.5px;color:var(--ink-muted)">${esc(p.eligibilityReason)}</p>
            <div style="font-size:12px;color:var(--ink-faint)">${esc(p.notes)}</div>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- Add Custom Verified Taiwan Promo -->
    <div class="card card-ivory">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Manual Promo Watch</div>
          <h3 class="card-title">登錄新發現的台灣星展／長榮限時促銷活動</h3>
        </div>
      </div>
      <form id="form-add-promo" class="grid-4" style="gap:10px;align-items:end">
        <div class="field"><label>活動名稱</label><input name="title" class="input" placeholder="例：星展 2027 春季轉點加碼 15%" required /></div>
        <div class="field"><label>加碼比例 (%)</label><input name="bonusRatePct" type="number" min="0" max="50" class="input num" value="15" /></div>
        <div class="field"><label>結束日期</label><input name="endDate" type="date" class="input" required /></div>
        <button type="submit" class="btn btn-primary">加入追蹤</button>
      </form>
    </div>
  `;
}

/* ==========================================================================
   9. History｜歷史紀錄與視覺化（Section 14）
   ========================================================================== */
export function renderHistoryView(ctx) {
  const { state, rules, routes, hist, forecast } = ctx;

  return `
    <div class="grid-2" style="margin-bottom:18px">
      <div class="card">
        <div class="card-header">
          <div><div class="card-eyebrow">Monthly Spending Bar Chart</div><h3 class="card-title">每月星展消費與國內／海外結構</h3></div>
        </div>
        ${renderMonthlySpendBarChart(hist.series)}
      </div>
      <div class="card">
        <div class="card-header">
          <div><div class="card-eyebrow">Monthly New Points Trend</div><h3 class="card-title">每月新增飛行積金趨勢（含常態化對照）</h3></div>
        </div>
        ${renderMonthlyPointsChart(hist.series)}
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:18px">
      ${renderDonutRatio('國內 vs 海外消費比例（近 12 月）', '國內消費 (18元/點)', hist.domesticSharePct, '海外消費 (15元/點)', hist.foreignSharePct, '#17483C', '#C4A77D')}
      ${renderDonutRatio(`正卡 (${state.settings.primaryCardLast4}) vs 附卡 (${state.settings.suppCardLast4}) 比例`, `正卡 ${state.settings.primaryCardLast4}`, hist.primaryCardSharePct, `附卡 ${state.settings.suppCardLast4}`, hist.suppCardSharePct, '#17483C', '#A8B9AE')}
    </div>

    <div class="card" style="margin-bottom:18px">
      <div class="card-header">
        <div><div class="card-eyebrow">Historical vs Projected Trajectory</div><h3 class="card-title">歷史累積與未來 36 個月三情境預測</h3></div>
      </div>
      ${renderForecast36mChart(forecast, hist.series)}
    </div>

    <div class="grid-2">
      <!-- Official Rule Changelog -->
      <div class="card">
        <div class="card-header">
          <div><div class="card-eyebrow">Official Program Changelog</div><h3 class="card-title">長榮兌換標準＆星展權益歷史變動紀錄</h3></div>
        </div>
        <div class="timeline">
          ${(rules?.ruleHistory || []).map(h => `
            <div class="timeline-item">
              <div class="timeline-date">${esc(h.date)} · ${esc(h.entity)} · ${esc(h.category)}</div>
              <div class="timeline-title">${esc(h.impact)}</div>
              <p class="timeline-note">${esc(h.change)} <a href="${esc(h.sourceUrl)}" target="_blank" rel="noopener">來源 ↗</a></p>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Europe Cost Overview + Sync Audit Log -->
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div><div class="card-eyebrow">Gateway Cost Benchmark</div><h3 class="card-title">歐洲不同航點雙人現金成本比較</h3></div>
          </div>
          ${renderRouteFeesComparisonChart(routes)}
        </div>
        <div class="card">
          <div class="card-header">
            <div><div class="card-eyebrow">Cloud & Import Audit Log</div><h3 class="card-title">同步與帳單修正日誌</h3></div>
          </div>
          ${(state.syncHistory || []).length === 0 ? `
            <div class="chart-empty" style="padding:18px">尚無本機同步紀錄；執行立即同步或匯入帳單後將永久保留紀錄。</div>
          ` : `
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>時間</th><th>來源</th><th>筆數／摘要</th></tr></thead>
                <tbody>
                  ${[...state.syncHistory].reverse().slice(0, 12).map(s => `
                    <tr><td class="num" style="font-size:11.5px">${esc((s.time || '').replace('T', ' ').slice(0, 16))}</td><td>${esc(s.source)}</td><td>${esc(s.summary || `${s.count || 0} 期`)}</td></tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}
