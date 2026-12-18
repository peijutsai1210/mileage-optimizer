/**
 * Mileage Optimizer — Core Views (Dashboard, My Mileage, Statements, Forecast, Settings)
 */

import { APP_CONFIG } from './config.js';
import {
  renderProgressRing,
  renderMonthlySpendBarChart,
  renderMonthlyPointsChart,
  renderForecast36mChart,
  renderDonutRatio,
} from './charts.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

export function fmtNum(n, fallback = '未取得／待確認') {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return fallback;
  return Number(n).toLocaleString('zh-TW');
}

export function fmtTwd(n, fallback = '未取得／待確認') {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return fallback;
  const num = Number(n);
  return `${num < 0 ? '-' : ''}NT$${Math.abs(Math.round(num)).toLocaleString('zh-TW')}`;
}

/* ==========================================================================
   1. Dashboard｜旅行目標總覽
   ========================================================================== */
export function renderDashboardView(ctx) {
  const { state, rules, routes, accounts, hist, forecast, backward, publicStatus } = ctx;
  const base = forecast.scenarios.base;
  const latest = hist.latestStatement;
  const twPromos = (rules?.promotions || []).filter(p => p.eligibleForUser && p.region !== 'OVERSEAS_EXCLUDED');

  const topRoutes = [
    {
      route: routes.find(r => r.id === 'BR-CDG-DIRECT'),
      img: './assets/paris-editorial.jpg',
      tag: '最經典直飛・避稅回程優選',
      highlight: '每日直飛 777-300ER 反魚骨 1-2-1；適合與倫敦組成 Open Jaw 避開 £253 英國離境稅。',
    },
    {
      route: routes.find(r => r.id === 'BR-MXP-DIRECT'),
      img: './assets/milan-editorial.jpg',
      tag: '雙人稅費最低・2026 新 787-9',
      highlight: '義大利稅金最親民（雙人總稅費約 NT$19,360），且可搭 3.2 小時跨國火車直抵瑞士蘇黎世。',
    },
    {
      route: routes.find(r => r.id === 'BR-VIE-DIRECT'),
      img: './assets/vienna-editorial.jpg',
      tag: '飛行最短・雙人位彈性最高',
      highlight: '直飛 BR65 與經停 BR61 合計每日有班，稅費低、放位彈性高，中歐德奧捷最佳門戶。',
    },
  ];

  const isEmptyPrivate = state.statements.length === 0 && !accounts.anyAccountConfirmed;

  return `
    <section class="hero-banner">
      <div class="hero-bg" role="img" aria-label="長榮皇璽桂冠艙雙人歐洲之旅願景" style="background-image:url('./assets/hero-cabin.jpg')"></div>
      <div class="hero-scrim"></div>
      <div class="hero-left">
        <div class="hero-boarding-route">
          <span>TPE ✈ EUR</span>
          <span>•</span>
          <span>EVA ROYAL LAUREL FOR TWO</span>
        </div>
        <h2 class="hero-headline">以日常節奏，優雅換取雙人歐洲皇璽桂冠艙</h2>
        <p class="hero-sub">
          不增加非必要消費，透過星展飛行世界之極卡累積與長榮無限萬哩遊精準策略，追蹤每一筆實際積金與 360 天最佳開票視窗。
        </p>
        <div class="hero-cta-row">
          <button type="button" class="btn btn-gold" data-action="nav" data-view="statements">
            解鎖匯入星展 PDF 帳單
          </button>
          <button type="button" class="btn btn-outline" style="background:rgba(248,247,243,0.12);color:#F8F7F3;border-color:rgba(248,247,243,0.35)" data-action="sync-now">
            立即同步雲端帳單
          </button>
          <a href="${esc(APP_CONFIG.drivePdfFolderUrl)}" target="_blank" rel="noopener" class="btn btn-ghost" style="color:var(--gold)">
            開啟 Drive 星展資料夾 ↗
          </a>
        </div>
      </div>

      <div class="hero-right">
        ${renderProgressRing(
          accounts.completionPct,
          accounts.anyAccountConfirmed ? `${accounts.completionPct}%` : '待確認',
          accounts.anyAccountConfirmed ? '雙人 300,000 哩進度' : '尚未輸入點數餘額'
        )}
        <div class="hero-right-meta">
          <div>
            <span>目前雙人有效哩程</span>
            <strong class="num">${accounts.anyAccountConfirmed ? `${fmtNum(accounts.effectiveForTwoMiles)} 哩` : '待解鎖／輸入'}</strong>
          </div>
          <div>
            <span>尚缺哩程</span>
            <strong class="num">${fmtNum(accounts.shortfallMiles)} 哩</strong>
          </div>
          <div>
            <span>基準預計達標</span>
            <strong class="num">${esc(base.targetReachMonth || '待資料')}</strong>
          </div>
          <div>
            <span>建議最早訂位日</span>
            <strong class="num">${esc(backward.bookingOpenDate)}</strong>
          </div>
        </div>
      </div>
    </section>

    ${isEmptyPrivate ? `
      <div class="callout gold" style="margin-bottom:18px">
        <strong>🔒 隱私保護模式啟動中：</strong>
        您的 13 期星展帳單屬於私密個人資料，絕不公開存放在 GitHub 網站原始碼中。您可選擇下列任一方式立即載入個人資料：
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
          <button type="button" class="btn btn-primary btn-sm" data-action="nav" data-view="settings">① 連結私人 Google Sheets / Supabase 同步</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="trigger-restore-json">② 匯入 Drive 私人還原檔 (.json)</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="nav" data-view="statements">③ 直接本機解鎖星展 PDF 帳單</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="load-demo-sandbox">先用「匿名模擬範本」體驗功能</button>
        </div>
      </div>
    ` : ''}

    ${state.dataMode === 'demo_preview' ? `
      <div class="callout warn" style="margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><strong>🧪 目前為「匿名範例預覽模式」</strong>（非您的真實帳單數字）。隨時可切換回空白或匯入您的私人 Drive／Supabase 資料。</div>
        <button type="button" class="btn btn-outline btn-sm" data-action="clear-demo-sandbox">離開預覽並清空範例</button>
      </div>
    ` : ''}

    <!-- Core KPI Grid -->
    <div class="grid-4" style="margin-bottom:20px">
      <div class="kpi-card">
        <div class="kpi-label"><span>星展飛行積金（正附卡）</span><span class="badge badge-forest">持卡終身有效</span></div>
        <div class="kpi-val">${accounts.dbsPointsRaw !== null ? `${fmtNum(accounts.dbsPointsRaw)} 點` : '待確認'}</div>
        <div class="kpi-sub">${accounts.dbsPointsRaw !== null ? `可轉長榮等值 ${fmtNum(accounts.dbsConvertibleEva)} 哩（門檻 6,000）` : '解鎖星展 PDF 或於「里程帳戶」輸入'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>長榮無限萬哩遊（珮茹＋大熊）</span><span class="badge badge-gold">非合併規則</span></div>
        <div class="kpi-val">${(accounts.evaPrimaryMiles !== null || accounts.evaSpouseMiles !== null) ? `${fmtNum((accounts.evaPrimaryMiles || 0) + (accounts.evaSpouseMiles || 0))} 哩` : '待確認'}</div>
        <div class="kpi-sub">珮茹 ${accounts.evaPrimaryMiles !== null ? fmtNum(accounts.evaPrimaryMiles) : '待確認'}｜大熊 ${accounts.evaSpouseMiles !== null ? fmtNum(accounts.evaSpouseMiles) : '待確認'}${accounts.spouseStrandedMiles > 0 ? `（含 ${fmtNum(accounts.spouseStrandedMiles)} 零散不可合併）` : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>最新帳單＆本月新增</span><span class="badge badge-sage">${esc(latest?.month || '尚未匯入')}</span></div>
        <div class="kpi-val">${latest ? `${fmtNum(latest.effectiveNewPts)} 點` : '—'}</div>
        <div class="kpi-sub">${latest ? `${latest.isOfficialPoints ? '官方 PDF 確認' : '依帳本消費推算'}｜近 6 月均 ${fmtNum(hist.avg6mPoints)} 點/月` : '匯入星展帳單後自動分析'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>即將到期（90天內）＆目標視窗</span><span class="badge ${accounts.expiring90 > 0 ? 'badge-warn' : 'badge-ok'}">${accounts.expiring90 > 0 ? '需留意' : '無急迫到期'}</span></div>
        <div class="kpi-val">${fmtNum(accounts.expiring90)} 哩</div>
        <div class="kpi-sub">長榮自營 360 天開放訂位｜目標出發 ${esc(state.settings.targetDepartureDate)}</div>
      </div>
    </div>

    <!-- Anomalies & Action Alerts -->
    ${(hist.anomalies.length > 0 || backward.hasScheduleRisk || accounts.spouseStrandedMiles > 0) ? `
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Active Intelligence & Alerts</div>
            <h3 class="card-title">即時異動與旅行規劃提醒</h3>
          </div>
          <span class="badge badge-gold">官方標準最後查核：${esc(publicStatus?.lastPublicRefresh?.slice(0, 10) || '2026-12-18')}</span>
        </div>
        <div class="stack" style="gap:10px">
          ${backward.hasScheduleRisk ? `
            <div class="callout warn">
              <strong>⚠️ 行程視窗風險：</strong>
              依目前基準累積速度（預計 ${esc(base.targetReachMonth)} 達標），晚於您設定出發日（${esc(state.settings.targetDepartureDate)}）的建議轉點日（${esc(backward.recommendedTransferStartDate)}）約 ${backward.riskDaysLate} 天。
              建議調整出發日至 <strong>${esc(backward.earliestSafeDepartureDate.slice(0, 7))}</strong> 或於「兌換模擬器」評估混艙方案。
            </div>
          ` : ''}
          ${accounts.spouseStrandedMiles > 0 ? `
            <div class="callout warn">
              <strong>⚠️ 長榮夫妻帳戶非合併提醒：</strong>
              大熊帳戶目前有 ${fmtNum(accounts.spouseStrandedMiles)} 哩未滿單程歐洲皇璽桂冠艙門檻（75,000 哩），因受贈哩程不可與自有哩程合併、且星展點數無法轉入長榮共享帳戶，系統已誠實排除於雙人有效哩程外。
            </div>
          ` : ''}
          ${hist.anomalies.map(a => `
            <div class="callout ${a.severity === 'alert' ? 'warn' : a.severity === 'warning' ? 'gold' : ''}">
              <strong>${esc(a.title)}：</strong>${esc(a.detail)}
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <!-- Featured Europe Routes (Luxury Magazine Strip) -->
    <div style="margin-bottom:22px">
      <div class="card-header" style="margin-bottom:12px">
        <div>
          <div class="card-eyebrow">Curated European Gateways</div>
          <h3 class="card-title">目前最值得關注的長榮歐洲直飛航點（統一 300,000 哩／雙人來回）</h3>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-action="nav" data-view="routes">查看全部 12 航點比較 →</button>
      </div>
      <div class="grid-3">
        ${topRoutes.map(item => {
          const r = item.route;
          if (!r) return '';
          const vpm = ((r.cashFareShoulder1P * 2 - r.totalCashFees2P) / r.milesRoundTrip2P).toFixed(2);
          return `
            <article class="editorial-card">
              <img src="${esc(item.img)}" alt="${esc(r.cityZh)} 歐洲旅行意象" class="editorial-img" loading="lazy" />
              <div class="editorial-body">
                <div class="editorial-code">${esc(r.origin)} → ${esc(r.destination)} · ${esc(r.flightNumbers)}</div>
                <h4 class="editorial-title">${esc(r.cityZh)} ${esc(r.cityEn)}</h4>
                <div style="margin-bottom:8px"><span class="badge badge-forest">${esc(item.tag)}</span></div>
                <p class="editorial-desc">${esc(item.highlight)}</p>
                <div style="display:flex;justify-content:space-between;font-size:12.5px;border-top:1px solid var(--border);padding-top:10px;color:var(--ink-muted)">
                  <span>雙人稅費 <strong class="num" style="color:var(--ink)">${fmtTwd(r.totalCashFees2P)}</strong></span>
                  <span>每哩價值 <strong class="num" style="color:var(--forest)">NT$${vpm}</strong></span>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Bottom Two Columns: Forecast Preview + Eligible Taiwan Promos -->
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">36-Month Trajectory</div>
            <h3 class="card-title">雙人歐洲機票累積曲線</h3>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="nav" data-view="forecast">詳細預測 →</button>
        </div>
        ${renderForecast36mChart(forecast, hist.series)}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Taiwan DBS & EVA Radar</div>
            <h3 class="card-title">適用您的最新里程與權益動態</h3>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="nav" data-view="promotions">優惠雷達 →</button>
        </div>
        <div class="stack" style="gap:10px">
          ${twPromos.slice(0, 3).map(p => `
            <div style="padding:12px 14px;border:1px solid var(--border);border-radius:11px;background:var(--ivory)">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:4px">
                <span class="badge badge-ok">符合資格</span>
                <span style="font-size:11.5px;color:var(--ink-faint)">${esc(p.startDate)} ~ ${esc(p.endDate)}</span>
              </div>
              <div style="font-weight:700;color:var(--forest);margin-bottom:4px">${esc(p.title)}</div>
              <div style="font-size:12.5px;color:var(--ink-muted)">${esc(p.eligibilityReason)}</div>
            </div>
          `).join('')}
          <div class="callout" style="font-size:12.5px">
            <strong>2026/12 最新費率已同步：</strong>長榮台灣出發長程線燃油附加費已自 USD 104 調降至 <strong>USD 84.5／段</strong>（2026/12/07 起）；酬賓票訂位服務費為 <strong>USD 33／張</strong>（2026/08 起）。
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   2. My Mileage｜里程帳戶管理
   ========================================================================== */
export function renderMileageView(ctx) {
  const { state, rules, accounts } = ctx;
  const acc = state.accounts;
  const evaRules = rules?.evaRules || {};

  return `
    <div class="callout gold" style="margin-bottom:18px">
      <strong>核心核算鐵律（絕不誤把銀行點數當航空哩程）：</strong>
      星展飛行積金在轉出前屬於銀行點數（持卡終身有效），<strong>不會自動出現在長榮帳戶</strong>；且長榮航空夫妻帳戶<strong>不可無條件合併使用</strong>（受贈哩程不可與自有哩程合併，2026/12/08 新推出的長榮共享帳戶亦<strong>不收星展轉入哩程</strong>）。
    </div>

    <!-- Effective for Two Summary Card -->
    <div class="card card-forest" style="margin-bottom:20px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Verified Couple Redemption Capacity</div>
          <h3 class="card-title">目前真正可供雙人歐洲兌換之有效哩程</h3>
        </div>
        <span class="badge" style="background:rgba(196,167,125,0.22);color:#F8F7F3">目標：${fmtNum(accounts.targetMiles)} 哩</span>
      </div>
      <div class="grid-4">
        <div>
          <div style="font-size:12px;opacity:.76">真正雙人有效總哩程</div>
          <div class="kpi-val" style="color:var(--gold)">${accounts.anyAccountConfirmed ? `${fmtNum(accounts.effectiveForTwoMiles)} 哩` : '尚未確認'}</div>
          <div style="font-size:12px;opacity:.75">單純加總值：${fmtNum(accounts.naiveCombinedMiles)} 哩</div>
        </div>
        <div>
          <div style="font-size:12px;opacity:.76">珮茹可集中池（自有＋在途＋星展可轉）</div>
          <div class="kpi-val" style="color:#F8F7F3">${fmtNum(accounts.primaryPoolTotal)} 哩</div>
          <div style="font-size:12px;opacity:.75">星展零頭不足 1,000 單位：${fmtNum(accounts.dbsRemainderUnconvertible)} 點</div>
        </div>
        <div>
          <div style="font-size:12px;opacity:.76">大熊獨立可用段數（滿 75k/段）</div>
          <div class="kpi-val" style="color:#F8F7F3">${fmtNum(accounts.spouseUsableForEurope)} 哩</div>
          <div style="font-size:12px;opacity:.75">未滿段零散哩程：${fmtNum(accounts.spouseStrandedMiles)} 哩</div>
        </div>
        <div>
          <div style="font-size:12px;opacity:.76">未來已追蹤預計贈點</div>
          <div class="kpi-val" style="color:var(--sage)">+${fmtNum(accounts.expectedBonusPts)} 點</div>
          <div style="font-size:12px;opacity:.75">如 2026 續卡禮（未入帳不計入現有餘額）</div>
        </div>
      </div>
    </div>

    <!-- 3 Main Account Editable Cards -->
    <form id="form-accounts-update" class="grid-3" style="margin-bottom:20px">
      <div class="card">
        <div class="card-eyebrow">DBS Bank Taiwan</div>
        <h4 class="card-title" style="font-size:18px;margin-bottom:10px">星展飛行積金（正附卡合併）</h4>
        <div class="field" style="margin-bottom:10px">
          <label for="acc-dbs-balance">最新實際餘額（點）</label>
          <input id="acc-dbs-balance" class="input num" type="number" min="0" step="1" placeholder="尚未確認（曾累積約 100,000）" value="${acc.dbsPoints.balance ?? ''}" />
        </div>
        <div style="font-size:12.5px;color:var(--ink-muted);display:flex;flex-direction:column;gap:4px">
          <div>• 轉換長榮比例：<strong>1:1</strong>（最低 6,000 點，以 1,000 為倍數）</div>
          <div>• 轉點時間＆費用：<strong>約 5 個工作天｜NT$0 免手續費</strong></div>
          <div>• 每日限制：<strong>每工作日限申請轉長榮 1 次</strong>（限轉正卡人本人）</div>
          <div>• 有效期限：<strong>持卡期間終身有效</strong></div>
        </div>
      </div>

      <div class="card">
        <div class="card-eyebrow">EVA Air Infinity MileageLands</div>
        <h4 class="card-title" style="font-size:18px;margin-bottom:10px">珮茹・長榮航空帳戶（正卡核心）</h4>
        <div class="field" style="margin-bottom:10px">
          <label for="acc-eva-primary">官網實際哩程餘額（哩）</label>
          <input id="acc-eva-primary" class="input num" type="number" min="0" step="1" placeholder="請輸入長榮官網實際餘額" value="${acc.evaPrimary.balance ?? ''}" />
        </div>
        <div style="font-size:12.5px;color:var(--ink-muted);display:flex;flex-direction:column;gap:4px">
          <div>• 哩程效期：自搭機／轉入日起 <strong>36 個月</strong>（當月底到期）</div>
          <div>• 角色：接收星展飛行積金並集中達 300,000 哩後，將 150,000 哩整筆轉讓給大熊</div>
          <div>• <a href="https://www.evaair.com/zh-tw/infinity-mileagelands/" target="_blank" rel="noopener">前往長榮官網查詢個人餘額 ↗</a></div>
        </div>
      </div>

      <div class="card">
        <div class="card-eyebrow">EVA Air Spouse Account</div>
        <h4 class="card-title" style="font-size:18px;margin-bottom:10px">大熊（先生）・長榮航空帳戶</h4>
        <div class="field" style="margin-bottom:10px">
          <label for="acc-eva-spouse">官網實際哩程餘額（哩）</label>
          <input id="acc-eva-spouse" class="input num" type="number" min="0" step="1" placeholder="請輸入先生長榮官網餘額" value="${acc.evaSpouse.balance ?? ''}" />
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:8px 0;cursor:pointer">
          <input id="acc-nominee-reg" type="checkbox" ${acc.evaSpouse.nomineeRegistered ? 'checked' : ''} />
          <span>已於珮茹長榮官網完成「受讓人登記」（線上 24h 生效）</span>
        </label>
        <div style="font-size:12px;color:var(--warn)">
          ⚠️ 線上轉讓免費；臨櫃綠卡每筆扣 3,000 哩。受贈哩程不可與大熊自有哩程合併開同張票！
        </div>
      </div>

      <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px">
        <button type="submit" class="btn btn-primary">儲存各帳戶最新餘額並重新計算達標日</button>
      </div>
    </form>

    <!-- Pending Transfers, Expiry Batches, Expected Bonuses -->
    <div class="grid-2" style="margin-bottom:20px">
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Expiration Management</div>
            <h3 class="card-title">長榮各批哩程有效期限</h3>
          </div>
          <span class="badge ${accounts.expiring90 > 0 ? 'badge-warn' : 'badge-sage'}">90 天內到期：${fmtNum(accounts.expiring90)} 哩</span>
        </div>
        <form id="form-add-batch" style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;margin-bottom:14px">
          <select name="owner" class="input">
            <option value="evaPrimary">珮茹帳戶</option>
            <option value="evaSpouse">大熊帳戶</option>
          </select>
          <input name="miles" class="input num" type="number" min="100" step="100" placeholder="哩程數" required />
          <input name="expiryDate" class="input" type="date" required />
          <button type="submit" class="btn btn-outline btn-sm">新增批次</button>
        </form>
        ${accounts.expiringDetails.length === 0 && (acc.evaPrimary.batches.length + acc.evaSpouse.batches.length) === 0 ? `
          <div class="chart-empty" style="padding:20px">尚未登錄分批到期日（星展飛行積金持卡終身有效；若長榮帳戶已有哩程，可於上方登錄到期月以自動提醒）。</div>
        ` : `
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>持有人</th><th>哩程數</th><th>到期日</th><th>狀態</th><th></th></tr></thead>
              <tbody>
                ${[
                  ...acc.evaPrimary.batches.map(b => ({ ...b, ownerKey: 'evaPrimary', ownerLabel: '珮茹' })),
                  ...acc.evaSpouse.batches.map(b => ({ ...b, ownerKey: 'evaSpouse', ownerLabel: '大熊' })),
                ].map(b => `
                  <tr>
                    <td>${esc(b.ownerLabel)}</td>
                    <td class="num"><strong>${fmtNum(b.miles)}</strong></td>
                    <td class="num">${esc(b.expiryDate)}</td>
                    <td><span class="badge badge-sage">追蹤中</span></td>
                    <td><button type="button" class="btn btn-ghost btn-sm" data-action="delete-batch" data-owner="${esc(b.ownerKey)}" data-id="${esc(b.id)}">移除</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">In-Flight Transfers & Expected Bonuses</div>
            <h3 class="card-title">在途轉點與未來預計取得獎勵</h3>
          </div>
        </div>
        <form id="form-add-pending-tx" style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:14px">
          <input name="points" class="input num" type="number" min="6000" step="1000" placeholder="送出轉點數 (≥6,000)" required />
          <input name="dateSubmitted" class="input" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
          <button type="submit" class="btn btn-outline btn-sm">記錄在途轉點</button>
        </form>
        <div class="stack" style="gap:8px">
          ${(acc.pendingTransfers || []).map(t => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--ivory)">
              <div>
                <strong>轉出 ${fmtNum(t.points)} 點 → 長榮</strong>
                <div style="font-size:12px;color:var(--ink-muted)">送出日：${esc(t.dateSubmitted)}｜預計入帳：${esc(t.expectedArrivalDate)}（5 工作天）</div>
              </div>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn btn-primary btn-sm" data-action="complete-pending-tx" data-id="${esc(t.id)}">標記入帳</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="delete-pending-tx" data-id="${esc(t.id)}">刪除</button>
              </div>
            </div>
          `).join('')}
          ${(acc.expectedBonuses || []).map(b => `
            <div style="padding:10px 12px;border:1px dashed var(--gold);border-radius:10px;background:rgba(196,167,125,0.08)">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong>${esc(b.title)}（+${fmtNum(b.points)} 點）</strong>
                <span class="badge badge-gold">預計 ${esc(b.expectedMonth)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-muted);margin-top:4px">${esc(b.note)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- Official EVA Couple Rules Guide -->
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">2026 Verified Program Compliance</div>
          <h3 class="card-title">長榮無限萬哩遊：受讓人、轉讓與 2026 共享帳戶必讀規則</h3>
        </div>
        <a href="${esc(evaRules.officialUrls?.transferRules || '#')}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">查閱長榮官網條款 ↗</a>
      </div>
      <div class="grid-2">
        ${(evaRules.coupleAccountRules || []).map(item => `
          <div class="callout ${item.severity === 'critical' ? 'warn' : item.severity === 'warning' ? 'gold' : 'ok'}">
            <strong>${esc(item.title)}</strong>
            <div style="margin-top:4px;font-size:13px">${esc(item.detail)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   3. Statements｜信用卡帳單自動同步與本機 PDF 解密
   ========================================================================== */
export function renderStatementsView(ctx) {
  const { state, hist, pendingPdfPreview } = ctx;
  const mode = state.settings.dataSourceMode || 'drive_folder';

  return `
    <!-- Data Source Switcher + Quick Drive Access -->
    <div class="card" style="margin-bottom:18px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Multi-Source Statement Ingestion</div>
          <h3 class="card-title">帳單資料來源設定與立即同步</h3>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a href="${esc(APP_CONFIG.drivePdfFolderUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">開啟星展原始帳單資料夾 ↗</a>
          <a href="${esc(APP_CONFIG.databaseSheetUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">開啟私人 Sheets 資料庫 ↗</a>
          <button type="button" class="btn btn-primary btn-sm" data-action="sync-now">立即同步最新帳單</button>
        </div>
      </div>
      <div class="grid-4" style="gap:10px">
        ${[
          { id: 'drive_folder', title: 'Google Drive 星展資料夾', desc: '監控 1pKgby94kteLox... 與 01_帳本（GAS 每日檢查＋結帳期加強）' },
          { id: 'gmail', title: 'Gmail 星展電子帳單', desc: 'GAS 自動搜尋 dbs.com.tw 帳單附件並去重歸檔至 Drive 資料夾' },
          { id: 'manual_pdf', title: '本機上傳解密 PDF', desc: '100% 瀏覽器本機記憶體解鎖 CBGCC-DAILYSTMT.pdf，密碼絕不外流' },
          { id: 'manual_input', title: '手動輸入最新飛行積金', desc: '快速補登帳單月份、點數結餘與修正紀錄（保留修訂稽核）' },
        ].map(src => `
          <button type="button" data-action="set-source-mode" data-mode="${src.id}"
            style="text-align:left;padding:12px 14px;border-radius:12px;border:1.5px solid ${mode === src.id ? 'var(--forest)' : 'var(--border)'};background:${mode === src.id ? 'var(--forest-soft)' : 'var(--paper)'};cursor:pointer;font-family:var(--font-sans)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <strong style="color:var(--forest);font-size:13.5px">${esc(src.title)}</strong>
              ${mode === src.id ? '<span class="badge badge-forest">使用中</span>' : ''}
            </div>
            <div style="font-size:12px;color:var(--ink-muted)">${esc(src.desc)}</div>
          </button>
        `).join('')}
      </div>
    </div>

    <!-- Browser-Local Encrypted PDF Unlocker + CSV / Manual Entry -->
    <div class="grid-2" style="margin-bottom:20px">
      <div class="card card-ivory">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Zero-Knowledge Local PDF Decryption</div>
            <h3 class="card-title">安全解鎖星展加密 PDF（CBGCC-DAILYSTMT.pdf）</h3>
          </div>
          <span class="badge badge-ok">密碼僅留本機記憶體</span>
        </div>
        <p style="font-size:13px;color:var(--ink-muted);margin-top:0">
          您的 Google Drive <code>星展信用卡原始帳單</code> 內 13 份 PDF 皆受密碼保護。請自 Drive 下載後直接拖曳至此，輸入 PDF 開啟密碼（通常為身分證字號或出生年月日規則），系統會在您的瀏覽器內離線解密並提取飛行積金與消費欄位，<strong>密碼絕不儲存、絕不上傳任何外部 AI 或伺服器</strong>。
        </p>
        <div class="grid-2" style="gap:10px;margin-bottom:12px">
          <div class="field">
            <label for="pdf-password-input">PDF 解鎖密碼（僅用於此次解密，送出後自動清空）</label>
            <input id="pdf-password-input" type="password" class="input" autocomplete="off" placeholder="輸入星展帳單 PDF 密碼（若未加密可留空）" />
          </div>
          <div class="field">
            <label for="pdf-month-hint">帳單月份提示（選填，系統會優先自動辨識）</label>
            <input id="pdf-month-hint" type="month" class="input" />
          </div>
        </div>
        <div id="pdf-dropzone" class="dropzone">
          <input id="pdf-file-input" type="file" accept=".pdf,.csv" style="display:none" />
          <div style="font-weight:700;color:var(--forest);margin-bottom:4px">點擊選擇或拖曳星展 PDF 帳單（或 01_帳本 CSV）</div>
          <div style="font-size:12px;color:var(--ink-muted)">支援 CBGCC-DAILYSTMT*.pdf 本機解密解析，並以 SHA-256 內容雜湊自動防止重複匯入</div>
        </div>
        ${pendingPdfPreview ? renderPdfPreviewCard(pendingPdfPreview) : ''}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Manual Entry & Audit Trail</div>
            <h3 class="card-title">手動登錄／修正單月星展帳單</h3>
          </div>
        </div>
        <form id="form-manual-statement" class="stack" style="gap:10px">
          <div class="grid-3" style="gap:10px">
            <div class="field">
              <label>帳單月份 *</label>
              <input name="month" type="month" class="input" value="2026-12" required />
            </div>
            <div class="field">
              <label>結帳日期</label>
              <input name="closingDate" type="date" class="input" value="2026-12-11" />
            </div>
            <div class="field">
              <label>本期消費總額 (TWD)</label>
              <input name="totalSpend" type="number" class="input num" placeholder="例：126572" />
            </div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field">
              <label>國內消費 (TWD)</label>
              <input name="domesticSpend" type="number" class="input num" placeholder="選填" />
            </div>
            <div class="field">
              <label>海外消費 (TWD)</label>
              <input name="foreignSpend" type="number" class="input num" placeholder="選填" />
            </div>
            <div class="field">
              <label>退款／調整金額 (TWD)</label>
              <input name="refundAmount" type="number" class="input num" placeholder="負數例：-250166" />
            </div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field">
              <label>上期飛行積金餘額</label>
              <input name="prevPointsBalance" type="number" class="input num" placeholder="待確認可留空" />
            </div>
            <div class="field">
              <label>本期新增飛行積金 *</label>
              <input name="newPointsEarned" type="number" class="input num" placeholder="例：6850" />
            </div>
            <div class="field">
              <label>本期飛行積金總餘額 *</label>
              <input name="endingPointsBalance" type="number" class="input num" placeholder="例：106850" />
            </div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field">
              <label>活動贈送積金</label>
              <input name="promoBonusPoints" type="number" class="input num" placeholder="0" />
            </div>
            <div class="field">
              <label>點數退款／扣除調整</label>
              <input name="pointsAdjusted" type="number" class="input num" placeholder="負數表示扣點" />
            </div>
            <div class="field">
              <label>已兌換／轉出積金</label>
              <input name="pointsRedeemedOut" type="number" class="input num" placeholder="0" />
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:4px">
            <span style="font-size:12px;color:var(--ink-faint)">輸入後自動重算總餘額、歷史速率與 30 萬哩達標日，並保存修正紀錄。</span>
            <button type="submit" class="btn btn-primary btn-sm">寫入帳單並重算預測</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Statements Ledger Table -->
    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Monthly Statement History (${state.statements.length} Periods)</div>
          <h3 class="card-title">每月星展帳單解析紀錄（含國內／海外、正附卡與積金確認狀態）</h3>
        </div>
        <span class="badge badge-sage">${esc(hist.pointsSourceLabel)}</span>
      </div>
      ${state.statements.length === 0 ? `
        <div class="chart-empty">
          目前尚無已匯入帳單。請點擊上方「本機解鎖 PDF」、於「Settings」連結私人 Google Sheets／Supabase，或直接匯入 Drive 中的 <code>Mileage Optimizer｜私人初始資料還原檔_2026-12.json</code>。
        </div>
      ` : `
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>月份／結帳日</th>
                <th>狀態與標記</th>
                <th class="num">正向消費</th>
                <th class="num">國內／海外</th>
                <th class="num">正卡2635／附卡7426</th>
                <th class="num">合格／不計點</th>
                <th class="num">帳本推算積金</th>
                <th class="num">官方新增積金</th>
                <th class="num">活動／調整／轉出</th>
                <th class="num">期末總餘額</th>
              </tr>
            </thead>
            <tbody>
              ${[...state.statements].reverse().map(s => `
                <tr>
                  <td>
                    <strong class="num">${esc(s.month)}</strong>
                    <div style="font-size:11px;color:var(--ink-faint)">${esc(s.closingDate || '—')}</div>
                  </td>
                  <td>
                    ${typeof s.endingPointsBalance === 'number'
                      ? '<span class="badge badge-ok">官方點數已確認</span>'
                      : '<span class="badge badge-gold">加密PDF待解鎖</span>'}
                    ${s.isOneOffOutlier ? '<div style="margin-top:4px"><span class="badge badge-warn">一次性大額／退款</span></div>' : ''}
                    ${(s.revisions || []).length > 0 ? `<div style="font-size:11px;color:var(--ink-faint);margin-top:3px">已修訂 ${s.revisions.length} 次</div>` : ''}
                  </td>
                  <td class="num">
                    <strong>${fmtTwd(s.totalSpend)}</strong>
                    ${s.refundAmount < 0 ? `<div style="font-size:11px;color:var(--warn)">退款 ${fmtTwd(s.refundAmount)}</div>` : ''}
                  </td>
                  <td class="num">
                    <div>國 ${fmtTwd(s.domesticSpend, '—')}</div>
                    <div style="font-size:11.5px;color:var(--gold-deep)">外 ${fmtTwd(s.foreignSpend, '—')}</div>
                  </td>
                  <td class="num">
                    <div>正 ${fmtTwd(s.primaryCardSpend, '—')}</div>
                    <div style="font-size:11.5px;color:var(--ink-muted)">附 ${fmtTwd(s.supplementaryCardSpend, '—')}</div>
                  </td>
                  <td class="num">
                    <div>${fmtTwd(s.eligibleSpend, '—')}</div>
                    <div style="font-size:11px;color:var(--ink-faint)">不計 ${fmtTwd(s.ineligibleSpend, '—')}</div>
                  </td>
                  <td class="num">${s.estimatedPointsFromLedger !== null && s.estimatedPointsFromLedger !== undefined ? `${fmtNum(s.estimatedPointsFromLedger)} 點` : '—'}</td>
                  <td class="num"><strong>${s.newPointsEarned !== null && s.newPointsEarned !== undefined ? `${fmtNum(s.newPointsEarned)} 點` : '<span class="text-muted">待確認</span>'}</strong></td>
                  <td class="num" style="font-size:11.5px">
                    贈 ${s.promoBonusPoints ?? '—'}<br/>調 ${s.pointsAdjusted ?? '—'}／轉 ${s.pointsRedeemedOut ?? '—'}
                  </td>
                  <td class="num"><strong>${s.endingPointsBalance !== null && s.endingPointsBalance !== undefined ? `${fmtNum(s.endingPointsBalance)} 點` : '<span class="text-muted">待確認</span>'}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderPdfPreviewCard(preview) {
  return `
    <div style="margin-top:14px;padding:14px;border:1.5px solid var(--forest);border-radius:12px;background:var(--paper)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong style="color:var(--forest)">✅ 本機解密解析完成（雜湊 ${esc(preview.contentHash || 'N/A')}）</strong>
        <button type="button" class="btn btn-ghost btn-sm" data-action="discard-pdf-preview">取消</button>
      </div>
      ${(preview.warnings || []).map(w => `<div class="callout gold" style="padding:8px 10px;font-size:12px;margin-bottom:8px">${esc(w)}</div>`).join('')}
      <form id="form-confirm-pdf-preview" class="stack" style="gap:8px">
        <div class="grid-3" style="gap:8px">
          <div class="field"><label>帳單月份</label><input name="month" type="month" class="input" value="${esc(preview.month)}" required /></div>
          <div class="field"><label>本期消費總額</label><input name="totalSpend" type="number" class="input num" value="${preview.totalSpend ?? ''}" /></div>
          <div class="field"><label>本期新增飛行積金</label><input name="newPointsEarned" type="number" class="input num" value="${preview.newPointsEarned ?? ''}" placeholder="未自動抓到可補填" /></div>
        </div>
        <div class="grid-3" style="gap:8px">
          <div class="field"><label>上期積金餘額</label><input name="prevPointsBalance" type="number" class="input num" value="${preview.prevPointsBalance ?? ''}" /></div>
          <div class="field"><label>活動贈送／調整</label><input name="promoBonusPoints" type="number" class="input num" value="${preview.promoBonusPoints ?? 0}" /></div>
          <div class="field"><label>本期飛行積金總餘額</label><input name="endingPointsBalance" type="number" class="input num" value="${preview.endingPointsBalance ?? ''}" placeholder="未自動抓到可補填" /></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="submit" class="btn btn-primary btn-sm">確認寫入資料庫並重算達標日</button>
        </div>
      </form>
    </div>
  `;
}

/* ==========================================================================
   4. Forecast｜里程累積預測 ＋ 消費與累積速度模擬器（Section 6 + 12）
   ========================================================================== */
export function renderForecastView(ctx) {
  const { state, hist, forecast, spendSim, spendSimResult } = ctx;
  const { conservative, base, optimistic } = forecast.scenarios;

  return `
    <!-- Historical Velocity Metrics -->
    <div class="grid-4" style="margin-bottom:18px">
      <div class="kpi-card">
        <div class="kpi-label"><span>近 3 / 6 / 12 個月均速</span><span class="badge badge-sage">${hist.count} 期</span></div>
        <div class="kpi-val">${fmtNum(hist.avg6mPoints)} <span style="font-size:14px;font-weight:400">點/月</span></div>
        <div class="kpi-sub">3月均 ${fmtNum(hist.avg3mPoints)}｜12月均 ${fmtNum(hist.avg12mPoints)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>常態化月累積（已剔除大額一次性）</span><span class="badge badge-forest">基準核心</span></div>
        <div class="kpi-val">${fmtNum(hist.normalMonthlyPoints)} <span style="font-size:14px;font-weight:400">點/月</span></div>
        <div class="kpi-sub">年化常態速度約 ${fmtNum(hist.annualizedPoints)} 點/年</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>實際每點消費效率</span><span class="badge badge-gold">含排除項目</span></div>
        <div class="kpi-val">${hist.effectiveTwdPerPoint ? `NT$${hist.effectiveTwdPerPoint}` : '—'}</div>
        <div class="kpi-sub">實際總消費 ÷ 實際積金（非單純除以 18）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>國內／海外消費結構</span><span class="badge badge-sage">18元 vs 15元</span></div>
        <div class="kpi-val">${hist.foreignSharePct}% <span style="font-size:14px;font-weight:400">海外</span></div>
        <div class="kpi-sub">國內 ${hist.domesticSharePct}%｜正卡 ${hist.primaryCardSharePct}%／附卡 ${hist.suppCardSharePct}%</div>
      </div>
    </div>

    ${hist.outlierMonths.length > 0 ? `
      <div class="callout gold" style="margin-bottom:18px">
        <strong>🔍 已自動識別一次性大額消費／退款月份（預測已避免過度樂觀）：</strong>
        ${hist.outlierMonths.map(o => `${esc(o.month)}（${o.items.map(i => `${esc(i.merchant)} ${fmtTwd(i.amount)}`).join('、')}${o.refundAmount <= -100000 ? `大額退款 ${fmtTwd(o.refundAmount)}` : ''}）`).join('；')}。
      </div>
    ` : ''}

    <!-- Three Forecast Scenario Cards -->
    <div class="grid-3" style="margin-bottom:20px">
      ${[conservative, base, optimistic].map(sc => `
        <div class="card ${sc.id === 'base' ? 'card-ivory' : ''}" style="${sc.id === 'base' ? 'border-color:var(--forest);border-width:1.5px' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="badge ${sc.id === 'base' ? 'badge-forest' : sc.id === 'optimistic' ? 'badge-gold' : 'badge-sage'}">${esc(sc.id.toUpperCase())}</span>
            <span style="font-size:12px;color:var(--ink-faint)">目標 ${fmtNum(forecast.targetMiles)} 哩</span>
          </div>
          <h4 class="card-title" style="font-size:18px;margin-bottom:4px">${esc(sc.label)}</h4>
          <p style="font-size:12.5px;color:var(--ink-muted);margin:0 0 14px;min-height:38px">${esc(sc.subtitle)}</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;border-top:1px solid var(--border);padding-top:12px;font-size:13px">
            <div><span class="text-muted">預估月增哩程</span><br/><strong class="num" style="font-size:16px;color:var(--forest)">${fmtNum(sc.effectiveMonthlyRate)} /月</strong></div>
            <div><span class="text-muted">預計達標年月</span><br/><strong class="num" style="font-size:16px;color:var(--forest)">${esc(sc.targetReachMonth || '—')}</strong></div>
            <div><span class="text-muted">尚需月數</span><br/><strong class="num">${sc.monthsToTarget ?? '—'} 個月</strong></div>
            <div><span class="text-muted">${esc(sc.yearEndYm)} 底累積</span><br/><strong class="num">${fmtNum(sc.yearEndMiles)} 哩</strong></div>
            <div><span class="text-muted">受效期流失量</span><br/><strong class="num ${sc.expiredLostTotal > 0 ? 'text-warn' : ''}">${fmtNum(sc.expiredLostTotal)} 哩</strong></div>
            <div><span class="text-muted">後續對應正常消費</span><br/><strong class="num">${fmtTwd(sc.projectedFollowOnSpendTwd)}</strong></div>
          </div>
        </div>
      `).join('')}
    </div>

    <!-- 36-Month Forecast Curve -->
    <div class="card" style="margin-bottom:22px">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Confirmed History vs 36-Month Projection</div>
          <h3 class="card-title">未來 36 個月里程累積預測曲線（三情境對照）</h3>
        </div>
        ${forecast.referenceHintNote ? `<span class="badge badge-warn">點數餘額未確認（以 0 起算）</span>` : '<span class="badge badge-ok">以實際餘額推算</span>'}
      </div>
      ${renderForecast36mChart(forecast, hist.series)}
    </div>

    <!-- Section 12: Interactive Spending Simulator + Reverse Target Calculator -->
    <div class="card card-ivory">
      <div class="card-header">
        <div>
          <div class="card-eyebrow">Spending & Velocity Simulator + Reverse Target Planner</div>
          <h3 class="card-title">消費與累積速度模擬器（含目標年月反推）</h3>
        </div>
        <span class="badge badge-forest">不鼓勵增加非必要消費</span>
      </div>
      <div class="grid-2">
        <form id="form-spending-sim" class="stack" style="gap:12px">
          <div class="grid-2" style="gap:10px">
            <div class="field">
              <label>每月國內一般消費：<strong>${fmtTwd(spendSim.monthlyDomesticTwd)}</strong></label>
              <input name="monthlyDomesticTwd" type="range" min="20000" max="200000" step="5000" value="${spendSim.monthlyDomesticTwd}" />
            </div>
            <div class="field">
              <label>每月海外一般消費：<strong>${fmtTwd(spendSim.monthlyForeignTwd)}</strong></label>
              <input name="monthlyForeignTwd" type="range" min="0" max="100000" step="2000" value="${spendSim.monthlyForeignTwd}" />
            </div>
          </div>
          <div class="grid-2" style="gap:10px">
            <div class="field">
              <label>年度額外旅遊消費（海外 15 元/點）：<strong>${fmtTwd(spendSim.annualTravelExtraTwd)}</strong></label>
              <input name="annualTravelExtraTwd" type="range" min="0" max="400000" step="10000" value="${spendSim.annualTravelExtraTwd}" />
            </div>
            <div class="field">
              <label>正卡 / 附卡消費比例：<strong>${spendSim.primaryRatioPct}% / ${100 - spendSim.primaryRatioPct}%</strong></label>
              <input name="primaryRatioPct" type="range" min="10" max="90" step="5" value="${spendSim.primaryRatioPct}" />
            </div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field"><label>國內 NT$/點</label><input name="domesticRateTwd" type="number" class="input num" min="5" max="40" value="${spendSim.domesticRateTwd}" /></div>
            <div class="field"><label>海外 NT$/點</label><input name="foreignRateTwd" type="number" class="input num" min="5" max="40" value="${spendSim.foreignRateTwd}" /></div>
            <div class="field"><label>續卡禮 (點/年)</label><input name="renewalBonusPts" type="number" class="input num" min="0" step="1000" value="${spendSim.renewalBonusPts}" /></div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field"><label>轉點加碼 % (限台灣活動)</label><input name="transferBonusPct" type="number" class="input num" min="0" max="30" step="5" value="${spendSim.transferBonusPct}" /></div>
            <div class="field"><label>年費 (TWD)</label><input name="annualFeeTwd" type="number" class="input num" min="0" step="1000" value="${spendSim.annualFeeTwd}" /></div>
            <div class="field"><label>海外手續費 (%)</label><input name="foreignTxFeePct" type="number" class="input num" min="0" max="3" step="0.1" value="${spendSim.foreignTxFeePct}" /></div>
          </div>
          <div class="grid-2" style="gap:10px;border-top:1px solid var(--border);padding-top:10px">
            <div class="field">
              <label>目標反推：希望歐洲出發年月</label>
              <input name="desiredTravelYm" type="month" class="input" value="${esc(spendSim.desiredTravelYm)}" />
            </div>
            <div class="field">
              <label>正常生活刷卡預算上限 (月/TWD)</label>
              <input name="normalMonthlyBudgetTwd" type="number" class="input num" step="5000" value="${spendSim.normalMonthlyBudgetTwd}" />
            </div>
          </div>
        </form>

        <div class="stack" style="gap:12px">
          <div class="card" style="background:var(--forest);color:var(--ivory)">
            <div class="card-eyebrow" style="color:var(--gold)">Simulated Accumulation Result</div>
            <div class="grid-2" style="margin-top:10px;gap:12px">
              <div><span style="font-size:12px;opacity:.76">每月累積長榮哩程</span><br/><strong class="num" style="font-size:24px;color:var(--gold)">${fmtNum(spendSimResult.monthlyEvaMiles)} 哩</strong></div>
              <div><span style="font-size:12px;opacity:.76">每年累積長榮哩程</span><br/><strong class="num" style="font-size:24px">${fmtNum(spendSimResult.annualEvaMiles)} 哩</strong></div>
              <div><span style="font-size:12px;opacity:.76">預計達標年月</span><br/><strong class="num" style="font-size:18px">${esc(spendSimResult.targetReachYm || '—')}（${spendSimResult.monthsToTarget ?? '—'} 個月）</strong></div>
              <div><span style="font-size:12px;opacity:.76">較基準情境</span><br/><strong class="num" style="font-size:18px;color:${(spendSimResult.deltaMonthsVsBase || 0) >= 0 ? '#7EE2B8' : '#F4A261'}">${spendSimResult.deltaMonthsVsBase === null ? '—' : spendSimResult.deltaMonthsVsBase > 0 ? `提前 ${spendSimResult.deltaMonthsVsBase} 個月` : spendSimResult.deltaMonthsVsBase < 0 ? `延後 ${Math.abs(spendSimResult.deltaMonthsVsBase)} 個月` : '持平'}</strong></div>
            </div>
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(248,247,243,0.16);font-size:12.5px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
              <span>年費＋海外手續費年成本：<strong>${fmtTwd(spendSimResult.annualCardCostTwd)}</strong></span>
              <span>距離 30 萬門檻差額：<strong>${fmtNum(spendSimResult.gapMiles)} 哩</strong></span>
            </div>
          </div>

          <div class="callout ${spendSimResult.reversePlan.exceedsNormalBudget ? 'warn' : 'ok'}">
            <strong>🎯 目標年月反推（${esc(spendSimResult.reversePlan.desiredTravelYm)} 出發，預留 11 個月訂位期）：</strong>
            <div style="margin-top:6px;font-size:13px">
              需累積速率：<strong>${fmtNum(spendSimResult.reversePlan.requiredMonthlyMiles)} 哩／月</strong>（對應月刷卡約 ${fmtTwd(spendSimResult.reversePlan.requiredMonthlySpendTwd)}）。
            </div>
            <div style="margin-top:6px;font-size:13px">${esc(spendSimResult.reversePlan.reverseAdvice)}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   10. Settings｜系統設定、私有雲端同步與安全備份
   ========================================================================== */
export function renderSettingsView(ctx) {
  const { state, syncClient } = ctx;
  const s = state.settings;
  const gasCfg = syncClient.getGasConfig();
  const supaCfg = syncClient.getSupabaseConfig();
  const supaSession = syncClient.getSupabaseSession();

  return `
    <div class="grid-2" style="margin-bottom:20px">
      <!-- Editable Card & Target Parameters -->
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-eyebrow">Editable Card & Goal Parameters</div>
            <h3 class="card-title">信用卡、哩程與 Kiki OS 參數設定</h3>
          </div>
        </div>
        <form id="form-settings-params" class="stack" style="gap:10px">
          <div class="field"><label>主要信用卡名稱</label><input name="cardName" class="input" value="${esc(s.cardName)}" /></div>
          <div class="grid-3" style="gap:10px">
            <div class="field"><label>國內消費 NT$/點</label><input name="domesticRateTwd" type="number" step="0.5" class="input num" value="${s.domesticRateTwd}" /></div>
            <div class="field"><label>海外消費 NT$/點</label><input name="foreignRateTwd" type="number" step="0.5" class="input num" value="${s.foreignRateTwd}" /></div>
            <div class="field"><label>海外手續費 (%)</label><input name="foreignTxFeePct" type="number" step="0.1" class="input num" value="${s.foreignTxFeePct}" /></div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field"><label>信用卡年費 (TWD)</label><input name="annualFeeTwd" type="number" step="1000" class="input num" value="${s.annualFeeTwd}" /></div>
            <div class="field"><label>年度續卡禮 (點)</label><input name="renewalBonusPts" type="number" step="500" class="input num" value="${s.renewalBonusPts}" /></div>
            <div class="field"><label>雙人歐洲目標 (哩)</label><input name="targetMiles2P" type="number" step="5000" class="input num" value="${s.targetMiles2P}" /></div>
          </div>
          <div class="grid-3" style="gap:10px">
            <div class="field"><label>轉長榮比例</label><input name="transferRatioEva" type="number" step="0.05" class="input num" value="${s.transferRatioEva}" /></div>
            <div class="field"><label>放棄現金回饋 %</label><input name="opportunityCashbackPct" type="number" step="0.1" class="input num" value="${s.opportunityCashbackPct}" /></div>
            <div class="field"><label>正常月消費預算</label><input name="normalMonthlyBudgetTwd" type="number" step="5000" class="input num" value="${s.normalMonthlyBudgetTwd}" /></div>
          </div>
          <div class="grid-2" style="gap:10px">
            <div class="field"><label>希望歐洲出發日期</label><input name="targetDepartureDate" type="date" class="input" value="${esc(s.targetDepartureDate)}" /></div>
            <div class="field"><label>返回 Kiki OS 入口網址</label><input name="kikiOsUrl" type="url" class="input" value="${esc(s.kikiOsUrl)}" /></div>
          </div>
          <div class="grid-2" style="gap:10px">
            <div class="field"><label>正卡末四碼（僅留末四碼）</label><input name="primaryCardLast4" maxlength="4" class="input num" value="${esc(s.primaryCardLast4)}" /></div>
            <div class="field"><label>附卡末四碼（僅留末四碼）</label><input name="suppCardLast4" maxlength="4" class="input num" value="${esc(s.suppCardLast4)}" /></div>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:6px">
            <button type="submit" class="btn btn-primary">儲存所有參數設定</button>
          </div>
        </form>
      </div>

      <!-- Cloud Sync Configuration (GAS + Supabase + Backup) -->
      <div class="stack">
        <div class="card card-ivory">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">Cloud-First Private Sync #1 (Recommended)</div>
              <h3 class="card-title">Google Apps Script × 私人 Sheets 雲端排程</h3>
            </div>
            <span class="badge ${syncClient.isGasConfigured() ? 'badge-ok' : 'badge-gold'}">${syncClient.isGasConfigured() ? '已設定' : '待貼入網址'}</span>
          </div>
          <p style="font-size:12.5px;color:var(--ink-muted);margin-top:0">
            部署 <code>gas/Code.gs</code> 後，即使電腦關機仍每日自動檢查您的星展 Drive 資料夾（<code>1pKgby94kteLox...</code>）與 <code>01_帳本</code>。API Token 僅儲存在您本機瀏覽器，絕不寫入公開前端原始碼。
          </p>
          <form id="form-gas-config" class="stack" style="gap:8px">
            <div class="field"><label>GAS Web App 部署網址</label><input name="webAppUrl" type="url" class="input" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(gasCfg.webAppUrl)}" /></div>
            <div class="field"><label>私人 API Token（由 GAS initialSetup 產生）</label><input name="apiToken" type="password" class="input" placeholder="貼上 MILEAGE_API_TOKEN" value="${esc(gasCfg.apiToken)}" /></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="submit" class="btn btn-primary btn-sm">儲存並讀取最新 Sheets 資料</button>
              <button type="button" class="btn btn-outline btn-sm" data-action="sync-now">觸發雲端立即掃描</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">Cloud-First Private Sync #2 (Kiki OS Account)</div>
              <h3 class="card-title">Supabase 跨裝置私人同步（RLS 隔離）</h3>
            </div>
            <span class="badge ${supaSession ? 'badge-ok' : 'badge-sage'}">${supaSession ? `已登入 ${esc(supaSession.user?.email)}` : '未登入'}</span>
          </div>
          ${supaSession ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-primary btn-sm" data-action="supabase-sync-now">立即雙向同步 Supabase</button>
              <button type="button" class="btn btn-outline btn-sm" data-action="supabase-signout">登出</button>
            </div>
          ` : `
            <form id="form-supabase-login" class="stack" style="gap:8px">
              <div class="grid-2" style="gap:8px">
                <div class="field"><label>Kiki OS Supabase Email</label><input name="email" type="email" class="input" placeholder="peijutsai1210@gmail.com" required /></div>
                <div class="field"><label>密碼</label><input name="password" type="password" class="input" required /></div>
              </div>
              <details style="font-size:12px;color:var(--ink-muted)">
                <summary style="cursor:pointer">進階：檢視 Supabase Project URL / Publishable Key</summary>
                <div class="grid-2" style="gap:8px;margin-top:8px">
                  <input name="url" class="input" value="${esc(supaCfg.url)}" />
                  <input name="anonKey" class="input" value="${esc(supaCfg.anonKey)}" />
                </div>
              </details>
              <button type="submit" class="btn btn-primary btn-sm" style="align-self:flex-start">登入並啟用跨裝置同步</button>
            </form>
          `}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-eyebrow">Backup, Export, Restore & Sandbox</div>
              <h3 class="card-title">資料備份、還原與隱私管理</h3>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
            <button type="button" class="btn btn-outline btn-sm" data-action="export-backup-json">匯出完整 JSON 備份</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="trigger-restore-json">還原／匯入私人 JSON 檔</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="load-demo-sandbox">載入匿名範例資料體驗</button>
            <button type="button" class="btn btn-ghost btn-sm" style="color:var(--warn)" data-action="reset-local-data">清除本機快取</button>
          </div>
          <div style="font-size:12px;color:var(--ink-muted);line-height:1.65">
            <strong>免費方案能力與配額透明告知（Section 17）：</strong><br/>
            • <strong>Google Apps Script 免費版</strong>：單次執行上限 6 分鐘、每日觸發配額 90 分鐘、每日寄信 100 封——對每日帳單掃描與每週官網查核綽綽有餘。<br/>
            • <strong>Supabase 免費版</strong>：500MB PostgreSQL、嚴格 RLS 隔離，但連續 7 天零請求會自動暫停（可隨時於 Dashboard 一鍵喚醒）。<br/>
            • <strong>GitHub Pages 免費版</strong>：靜態前端公開託管，因此本系統<strong>絕不將任何個人帳單、卡號或密碼寫入 GitHub Repository</strong>。
          </div>
        </div>
      </div>
    </div>
  `;
}
