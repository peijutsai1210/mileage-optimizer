/**
 * Mileage Optimizer — Europe for Two (Kiki OS Subsystem)
 * Main Application Controller
 */

import { APP_CONFIG, NAV_ITEMS, createDefaultUserState, getTodayTaipeiDate } from './config.js';
import {
  computeAccountsSummary,
  computeHistoricalMetrics,
  computeForecastScenarios,
  simulateRedemption,
  computeBackwardTravelPlan,
  simulateSpending,
  computeRedemptionValue,
  addBusinessDaysToDate,
} from './engine.js';
import {
  unlockAndParsePdfFile,
  parseDbsLedgerCsv,
  upsertStatementWithDedup,
  sha256Hex,
} from './parser.js';
import { CloudSyncManager } from './sync.js';
import {
  renderDashboardView,
  renderMileageView,
  renderStatementsView,
  renderForecastView,
  renderSettingsView,
  esc,
} from './views_core.js';
import {
  renderRoutesView,
  renderSimulatorView,
  renderSeatsView,
  renderPromotionsView,
  renderHistoryView,
} from './views_travel.js';

const ICON_PATHS = {
  compass: '<circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h5"/><path d="M3 9h18"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  trend: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  globe: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  ticket: '<path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V9z"/><line x1="13" y1="7" x2="13" y2="17" stroke-dasharray="2 2"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};

function createSyntheticDemoState(currentSettings) {
  // 僅供匿名功能體驗使用，明確標示 demo_preview，絕非任何個人真實消費紀錄
  const base = createDefaultUserState();
  base.dataMode = 'demo_preview';
  base.settings = { ...base.settings, ...currentSettings };
  base.accounts.dbsPoints = {
    balance: 108500,
    referenceHint: 100000,
    confirmed: true,
    lastUpdated: getTodayTaipeiDate(),
    expiryNote: '持卡期間終身有效',
    note: '匿名模擬範例餘額（非真實帳單）',
  };
  base.accounts.evaPrimary = {
    owner: '珮茹（範例）',
    balance: 24000,
    confirmed: true,
    lastUpdated: getTodayTaipeiDate(),
    batches: [
      { id: 'DEMO-B1', miles: 12000, expiryDate: '2027-08-31', source: '範例搭機累積' },
      { id: 'DEMO-B2', miles: 12000, expiryDate: '2028-11-30', source: '範例轉點' },
    ],
  };
  base.accounts.evaSpouse = {
    owner: '先生（範例）',
    balance: 18500,
    confirmed: true,
    lastUpdated: getTodayTaipeiDate(),
    nomineeRegistered: true,
    batches: [],
  };
  const demoMonths = [
    ['2026-07', 86000, 68000, 18000, 48000, 38000, 4980, 91200, false],
    ['2026-08', 94000, 79000, 15000, 52000, 42000, 5390, 96590, false],
    ['2026-09', 102000, 74000, 28000, 61000, 41000, 5980, 102570, false],
    ['2026-10', 89000, 72000, 17000, 46000, 43000, 5130, 107700, false],
    ['2026-11', 96000, 70000, 26000, 55000, 41000, 5620, 113320, false],
    ['2026-12', 118000, 76000, 18000, 72000, 46000, 5420, 108500, false],
  ];
  base.statements = demoMonths.map(([m, tot, dom, fx, c1, c2, pts, endBal, out]) => ({
    month: m,
    closingDate: `${m}-11`,
    source: 'demo_sandbox',
    pdfUnlockStatus: 'unlocked_verified',
    totalSpend: tot,
    domesticSpend: dom,
    foreignSpend: fx,
    primaryCardSpend: c1,
    supplementaryCardSpend: c2,
    eligibleSpend: dom + fx,
    ineligibleSpend: Math.max(0, tot - dom - fx),
    foreignTxFee: Math.round(fx * 0.015),
    annualFee: m === '2026-12' ? 24000 : 0,
    refundAmount: 0,
    netSpend: tot,
    estimatedPointsFromLedger: pts,
    prevPointsBalance: endBal - pts,
    newPointsEarned: pts,
    promoBonusPoints: 0,
    pointsAdjusted: 0,
    pointsRedeemedOut: 0,
    endingPointsBalance: endBal,
    oneOffLargeItems: [],
    isOneOffOutlier: out,
    revisions: [],
  }));
  return base;
}

class MileageOptimizerApp {
  constructor() {
    this.syncClient = new CloudSyncManager();
    this.state = this.syncClient.loadLocalState();
    this.routes = [];
    this.rules = null;
    this.publicStatus = null;
    this.currentView = this._viewFromHash() || 'dashboard';
    this.routeFilter = 'ALL';
    this.routeSeason = 'shoulder';
    this.simTab = 'redemption';
    this.pendingPdfPreview = null;

    this.simParams = {
      origin: 'TPE',
      outboundAirport: 'LHR',
      inboundAirport: 'CDG',
      isOpenJaw: true,
      passengers: 2,
      outboundCabin: 'RL',
      inboundCabin: 'RL',
      mode: 'award_rt',
      season: 'shoulder',
    };

    this.backwardParams = {
      desiredDepartureDate: this.state.settings.targetDepartureDate || '2028-05-15',
      airlineCode: 'BR',
      transferBatchesNeeded: 2,
    };

    this.spendSim = {
      monthlyDomesticTwd: 85000,
      monthlyForeignTwd: 20000,
      annualTravelExtraTwd: 120000,
      primaryRatioPct: 55,
      domesticRateTwd: this.state.settings.domesticRateTwd || 18,
      foreignRateTwd: this.state.settings.foreignRateTwd || 15,
      renewalBonusPts: this.state.settings.renewalBonusPts ?? 10000,
      transferRatio: this.state.settings.transferRatioEva ?? 1,
      transferBonusPct: 0,
      annualFeeTwd: this.state.settings.annualFeeTwd ?? 24000,
      foreignTxFeePct: this.state.settings.foreignTxFeePct ?? 1.5,
      desiredTravelYm: (this.state.settings.targetDepartureDate || '2028-05-15').slice(0, 7),
      normalMonthlyBudgetTwd: this.state.settings.normalMonthlyBudgetTwd ?? 110000,
    };

    this.valueParams = {
      cashTicketPrice1P: 172000,
      awardCashFees1P: 12380,
      milesUsed1P: 150000,
      passengers: 2,
      annualFeeTwd: this.state.settings.annualFeeTwd ?? 24000,
      accumulationYears: 2.0,
      foreignSpendSharePct: 25,
      foreignTxFeePct: this.state.settings.foreignTxFeePct ?? 1.5,
      domesticRateTwd: this.state.settings.domesticRateTwd ?? 18,
      foreignRateTwd: this.state.settings.foreignRateTwd ?? 15,
      opportunityCashbackPct: this.state.settings.opportunityCashbackPct ?? 2.0,
      transferFeeTwd: 0,
    };
  }

  _viewFromHash() {
    const h = (location.hash || '').replace(/^#/, '').trim();
    return NAV_ITEMS.some(n => n.id === h) ? h : null;
  }

  async init() {
    this._renderSidebar();
    this._bindGlobalEvents();
    await this._loadPublicData();
    this.render();
    // 開啟 HTML 時自動確認雲端是否有更新（若使用者已設定 GAS 或 Supabase）
    this._autoCheckCloudOnLoad();
  }

  async _loadPublicData() {
    try {
      const [routesRes, rulesRes, statusRes] = await Promise.all([
        fetch(APP_CONFIG.routesDataUrl),
        fetch(APP_CONFIG.rulesDataUrl),
        fetch(APP_CONFIG.statusDataUrl),
      ]);
      const routesJson = await routesRes.json();
      this.routes = routesJson.routes || [];
      this.rules = await rulesRes.json();
      this.publicStatus = await statusRes.json();
    } catch (err) {
      this.toast(`讀取官方參考資料失敗：${err.message}`, true);
    }
  }

  async _autoCheckCloudOnLoad() {
    if (this.syncClient.isGasConfigured()) {
      try {
        const res = await this.syncClient.syncFromGas(this.state, false);
        this.state = res.state;
        this.render();
        this.toast('已自動同步 Google Sheets 最新帳單資料');
      } catch (err) {
        console.warn('GAS auto-check skipped:', err.message);
      }
    } else if (this.syncClient.getSupabaseSession()) {
      try {
        this.state = await this.syncClient.syncWithSupabase(this.state);
        this.render();
        this.toast('已自動與 Supabase 同步跨裝置資料');
      } catch (err) {
        console.warn('Supabase auto-sync skipped:', err.message);
      }
    }
  }

  _renderSidebar() {
    const navEl = document.getElementById('sidebar-nav');
    if (!navEl) return;
    navEl.innerHTML = NAV_ITEMS.map(item => `
      <button type="button" class="nav-btn ${this.currentView === item.id ? 'active' : ''}" data-action="nav" data-view="${item.id}">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          ${ICON_PATHS[item.icon] || ''}
        </svg>
        <span class="nav-labels">
          <span class="nav-en">${esc(item.label)}</span>
          <span>${esc(item.zh)}</span>
        </span>
      </button>
    `).join('');

    const backLink = document.getElementById('kiki-back-link');
    if (backLink) backLink.href = this.state.settings.kikiOsUrl || APP_CONFIG.defaultKikiOsUrl;

    const statusPill = document.getElementById('sidebar-sync-pill');
    if (statusPill) {
      const modeLabel = this.syncClient.isGasConfigured()
        ? 'GAS 雲端已連線'
        : this.syncClient.getSupabaseSession()
          ? 'Supabase 已登入'
          : this.state.dataMode === 'demo_preview'
            ? '匿名預覽模式'
            : '本機私人儲存';
      const dotCls = this.syncClient.isGasConfigured() || this.syncClient.getSupabaseSession()
        ? 'synced'
        : this.state.dataMode === 'demo_preview' ? 'demo' : '';
      statusPill.innerHTML = `<span style="display:flex;align-items:center;gap:7px"><i class="sync-dot ${dotCls}"></i>${esc(modeLabel)}</span><span>${this.state.statements.length} 期</span>`;
    }
  }

  _computeContext() {
    const today = getTodayTaipeiDate();
    const accounts = computeAccountsSummary(this.state, this.rules, today);
    const hist = computeHistoricalMetrics(this.state.statements, this.state.settings);
    const forecast = computeForecastScenarios(this.state, this.rules, today);

    const simResult = simulateRedemption(this.simParams, this.routes, this.rules, this.state, today);
    const comparisonPresets = [
      { label: '長榮直飛・巴黎 CDG 來回（全皇璽桂冠）', params: { outboundAirport: 'CDG', inboundAirport: 'CDG', isOpenJaw: false, mode: 'award_rt', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '標準 30 萬哩、雙程直飛、稅費適中' },
      { label: '長榮直飛・米蘭 MXP 來回（全皇璽桂冠）', params: { outboundAirport: 'MXP', inboundAirport: 'MXP', isOpenJaw: false, mode: 'award_rt', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '雙人稅費最低（約 NT$19,360），2026 新三艙 787-9' },
      { label: '【省稅首選】倫敦 LHR 進、巴黎 CDG 出（Open Jaw）', params: { outboundAirport: 'LHR', inboundAirport: 'CDG', isOpenJaw: true, mode: 'award_rt', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '避開英國 £253/人離境稅 APD，雙人現省約 NT$20,800！' },
      { label: '長榮去回程分開單程兌換（CDG）', params: { outboundAirport: 'CDG', inboundAirport: 'CDG', isOpenJaw: false, mode: 'award_split_ow', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '可提前 360 天當天搶去程；多收一次 YR 費且不得中停' },
      { label: '混艙省哩方案：去程皇璽桂冠＋回程豪華經濟艙', params: { outboundAirport: 'MXP', inboundAirport: 'MXP', isOpenJaw: false, mode: 'award_rt', outboundCabin: 'RL', inboundCabin: 'PE' }, note: '雙人僅需 260,000 哩（少 4 萬哩），提早數月成行' },
      { label: '購買合格豪經經典(L/T)＋哩程升等皇璽桂冠', params: { outboundAirport: 'CDG', inboundAirport: 'CDG', isOpenJaw: false, mode: 'cash_upgrade_pe_lt', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '僅需 140,000 哩／兩人，但須現金買兩張合格豪經底票且確認 Z 艙' },
      { label: '星空聯盟夥伴商務艙（法蘭克福／蘇黎世／羅馬）', params: { outboundAirport: 'ZRH', inboundAirport: 'ZRH', isOpenJaw: false, mode: 'star_alliance_biz', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '星盟表雙人需 360,000 哩（多 6 萬哩）且受 2025/09 新規限制' },
      { label: '星空聯盟真正頭等艙（漢莎 FRA／ANA 轉機）', isFirstClass: true, params: { outboundAirport: 'FRA', inboundAirport: 'FRA', isOpenJaw: false, mode: 'star_alliance_first', outboundCabin: 'RL', inboundCabin: 'RL' }, note: '獨立比較：雙人需 490,000 哩，漢莎僅於出發前 14–30 天放夥伴位（新航/瑞航禁換）' },
    ];
    const comparisonMatrix = comparisonPresets.map(p => ({
      ...p,
      res: simulateRedemption({ ...this.simParams, ...p.params, passengers: 2 }, this.routes, this.rules, this.state, today),
    }));

    const backward = computeBackwardTravelPlan({
      desiredDepartureDate: this.backwardParams.desiredDepartureDate,
      airlineCode: this.backwardParams.airlineCode,
      targetReachDate: forecast.scenarios.base.targetReachDate,
      transferBusinessDays: this.state.settings.transferBusinessDays || 5,
      transferBatchesNeeded: this.backwardParams.transferBatchesNeeded,
      todayIso: today,
    }, this.rules);

    const spendSimResult = simulateSpending(this.spendSim, this.state, this.rules, today);
    const valueResult = computeRedemptionValue(this.valueParams);

    return {
      state: this.state,
      rules: this.rules,
      routes: this.routes,
      publicStatus: this.publicStatus,
      accounts,
      hist,
      forecast,
      routeFilter: this.routeFilter,
      routeSeason: this.routeSeason,
      simTab: this.simTab,
      simParams: this.simParams,
      simResult,
      comparisonMatrix,
      backwardParams: this.backwardParams,
      backward,
      spendSim: this.spendSim,
      spendSimResult,
      valueParams: this.valueParams,
      valueResult,
      pendingPdfPreview: this.pendingPdfPreview,
      syncClient: this.syncClient,
    };
  }

  render() {
    this._renderSidebar();
    const navMeta = NAV_ITEMS.find(n => n.id === this.currentView) || NAV_ITEMS[0];
    const crumbEl = document.getElementById('topbar-crumb');
    const titleEl = document.getElementById('topbar-title');
    if (crumbEl) crumbEl.textContent = `KIKI OS · ${navMeta.label.toUpperCase()}`;
    if (titleEl) titleEl.textContent = `${navMeta.label}｜${navMeta.zh}`;

    const ctx = this._computeContext();
    const contentEl = document.getElementById('page-content');
    if (!contentEl) return;

    const map = {
      dashboard: renderDashboardView,
      mileage: renderMileageView,
      statements: renderStatementsView,
      forecast: renderForecastView,
      routes: renderRoutesView,
      simulator: renderSimulatorView,
      seats: renderSeatsView,
      promotions: renderPromotionsView,
      history: renderHistoryView,
      settings: renderSettingsView,
    };
    contentEl.innerHTML = (map[this.currentView] || renderDashboardView)(ctx);
    this._bindDynamicViewControls();
  }

  _persist(pushCloud = false) {
    this.state = this.syncClient.saveLocalState(this.state);
    if (pushCloud) {
      if (this.syncClient.isGasConfigured()) {
        this.syncClient.pushAccountsToGas(this.state.accounts).catch(() => {});
      }
      if (this.syncClient.getSupabaseSession()) {
        this.syncClient.syncWithSupabase(this.state).catch(() => {});
      }
    }
  }

  navigate(viewId) {
    if (!NAV_ITEMS.some(n => n.id === viewId)) return;
    this.currentView = viewId;
    if (location.hash !== `#${viewId}`) {
      history.replaceState(null, '', `#${viewId}`);
    }
    this._closeMobileDrawer();
    this.render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  _closeMobileDrawer() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('open');
  }

  toast(msg, isError = false) {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast ${isError ? 'error' : ''}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 4400);
  }

  _bindGlobalEvents() {
    window.addEventListener('hashchange', () => {
      const v = this._viewFromHash();
      if (v && v !== this.currentView) {
        this.currentView = v;
        this.render();
      }
    });

    document.getElementById('btn-mobile-menu')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.toggle('open');
      document.getElementById('sidebar-backdrop')?.classList.toggle('open');
    });
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => this._closeMobileDrawer());

    // Hidden global JSON restore file input
    const restoreInput = document.getElementById('global-restore-input');
    restoreInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== 'object') throw new Error('無效的 JSON 備份格式');
        const base = createDefaultUserState();
        this.state = {
          ...base,
          ...parsed,
          dataMode: 'synced_real',
          settings: { ...base.settings, ...(parsed.settings || {}) },
          accounts: {
            ...base.accounts,
            ...(parsed.accounts || {}),
            dbsPoints: { ...base.accounts.dbsPoints, ...(parsed.accounts?.dbsPoints || {}) },
            evaPrimary: { ...base.accounts.evaPrimary, ...(parsed.accounts?.evaPrimary || {}) },
            evaSpouse: { ...base.accounts.evaSpouse, ...(parsed.accounts?.evaSpouse || {}) },
          },
          syncHistory: [
            ...(parsed.syncHistory || []),
            { time: new Date().toISOString(), source: '私人 JSON 還原匯入', summary: `成功匯入 ${(parsed.statements || []).length} 期帳單` },
          ],
        };
        this._persist(true);
        this.render();
        this.toast(`已成功還原私人資料（共 ${(this.state.statements || []).length} 期帳單）！`);
      } catch (err) {
        this.toast(`JSON 還原失敗：${err.message}`, true);
      } finally {
        e.target.value = '';
      }
    });

    // Global delegated click handler
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'nav') {
        this.navigate(btn.dataset.view);
      } else if (action === 'set-route-filter') {
        this.routeFilter = btn.dataset.filter;
        this.render();
      } else if (action === 'set-sim-tab') {
        this.simTab = btn.dataset.tab;
        this.render();
      } else if (action === 'set-source-mode') {
        this.state.settings.dataSourceMode = btn.dataset.mode;
        this._persist(false);
        this.render();
        this.toast(`已切換帳單同步來源為：${btn.dataset.mode}`);
      } else if (action === 'sync-now') {
        await this._handleSyncNow();
      } else if (action === 'trigger-restore-json') {
        document.getElementById('global-restore-input')?.click();
      } else if (action === 'export-backup-json') {
        const blob = new Blob([JSON.stringify(this.state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mileage-optimizer-backup-${getTodayTaipeiDate()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.toast('已匯出完整私人 JSON 備份檔');
      } else if (action === 'load-demo-sandbox') {
        this.state = createSyntheticDemoState(this.state.settings);
        this._persist(false);
        this.render();
        this.toast('已載入匿名模擬範例資料（隨時可於頂部離開預覽）');
      } else if (action === 'clear-demo-sandbox' || action === 'reset-local-data') {
        this.state = createDefaultUserState();
        this._persist(false);
        this.render();
        this.toast('已清空本機範例／快取資料');
      } else if (action === 'discard-pdf-preview') {
        this.pendingPdfPreview = null;
        this.render();
      } else if (action === 'delete-batch') {
        const owner = btn.dataset.owner;
        const id = btn.dataset.id;
        this.state.accounts[owner].batches = (this.state.accounts[owner].batches || []).filter(b => b.id !== id);
        this._persist(true);
        this.render();
        this.toast('已移除到期批次');
      } else if (action === 'complete-pending-tx') {
        const id = btn.dataset.id;
        const tx = (this.state.accounts.pendingTransfers || []).find(t => t.id === id);
        if (tx) {
          tx.status = 'completed';
          const prevEva = Number(this.state.accounts.evaPrimary.balance || 0);
          this.state.accounts.evaPrimary.balance = prevEva + Number(tx.points || 0);
          this.state.accounts.evaPrimary.confirmed = true;
          this.state.accounts.evaPrimary.lastUpdated = getTodayTaipeiDate();
          this.state.accounts.pendingTransfers = this.state.accounts.pendingTransfers.filter(t => t.id !== id);
          this._persist(true);
          this.render();
          this.toast(`已核銷入帳 ${Number(tx.points).toLocaleString()} 哩至珮茹長榮帳戶！`);
        }
      } else if (action === 'delete-pending-tx') {
        this.state.accounts.pendingTransfers = (this.state.accounts.pendingTransfers || []).filter(t => t.id !== btn.dataset.id);
        this._persist(true);
        this.render();
      } else if (action === 'delete-seat-watch') {
        this.state.awardSeatWatches = (this.state.awardSeatWatches || []).filter(w => w.id !== btn.dataset.id);
        this._persist(true);
        this.render();
        this.toast('已刪除機位追蹤紀錄');
      } else if (action === 'supabase-sync-now') {
        try {
          this.state = await this.syncClient.syncWithSupabase(this.state);
          this.render();
          this.toast('Supabase 跨裝置同步完成！');
        } catch (err) {
          this.toast(err.message, true);
        }
      } else if (action === 'supabase-signout') {
        await this.syncClient.signOutSupabase();
        this.render();
        this.toast('已登出 Supabase 同步');
      }
    });

    // Global delegated change handler for selects / live inputs
    document.addEventListener('change', (e) => {
      if (e.target.id === 'select-route-season') {
        this.routeSeason = e.target.value;
        this.render();
        return;
      }
      if (e.target.dataset.action === 'update-seat-status') {
        const w = (this.state.awardSeatWatches || []).find(x => x.id === e.target.dataset.id);
        if (w) {
          w.status = e.target.value;
          w.queryDate = getTodayTaipeiDate();
          this._persist(true);
          this.render();
          this.toast(`已更新 ${w.origin}→${w.destination} 狀態為 ${w.status}`);
        }
      }
    });
  }

  async _handleSyncNow() {
    if (this.syncClient.isGasConfigured()) {
      try {
        this.toast('正在觸發 Google Apps Script 掃描 Drive 星展資料夾與帳本...');
        const res = await this.syncClient.syncFromGas(this.state, true);
        this.state = res.state;
        this.render();
        this.toast('雲端即時同步完成！已更新最新星展帳單與達標預測。');
      } catch (err) {
        this.toast(`GAS 同步失敗：${err.message}`, true);
      }
      return;
    }
    if (this.syncClient.getSupabaseSession()) {
      try {
        this.state = await this.syncClient.syncWithSupabase(this.state);
        this.render();
        this.toast('已完成 Supabase 跨裝置同步');
      } catch (err) {
        this.toast(err.message, true);
      }
      return;
    }
    await this._loadPublicData();
    this.render();
    this.toast('已重新載入最新官方規則；若要同步私人帳單，請至「Settings」設定 GAS Token 或匯入私人 JSON。');
  }

  _bindDynamicViewControls() {
    // 1. Accounts update form
    document.getElementById('form-accounts-update')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const parseOpt = (id) => {
        const v = document.getElementById(id)?.value?.trim();
        return v === '' || v === undefined ? null : Number(v);
      };
      const today = getTodayTaipeiDate();
      const dbsVal = parseOpt('acc-dbs-balance');
      const evaP = parseOpt('acc-eva-primary');
      const evaS = parseOpt('acc-eva-spouse');
      const nomReg = Boolean(document.getElementById('acc-nominee-reg')?.checked);

      this.state.accounts.dbsPoints = {
        ...this.state.accounts.dbsPoints,
        balance: dbsVal,
        confirmed: dbsVal !== null,
        lastUpdated: dbsVal !== null ? today : this.state.accounts.dbsPoints.lastUpdated,
      };
      this.state.accounts.evaPrimary = {
        ...this.state.accounts.evaPrimary,
        balance: evaP,
        confirmed: evaP !== null,
        lastUpdated: evaP !== null ? today : this.state.accounts.evaPrimary.lastUpdated,
      };
      this.state.accounts.evaSpouse = {
        ...this.state.accounts.evaSpouse,
        balance: evaS,
        confirmed: evaS !== null,
        nomineeRegistered: nomReg,
        lastUpdated: evaS !== null ? today : this.state.accounts.evaSpouse.lastUpdated,
      };
      this._persist(true);
      this.render();
      this.toast('已更新里程帳戶餘額並重算雙人有效額度與達標日！');
    });

    // 2. Add expiry batch
    document.getElementById('form-add-batch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const owner = fd.get('owner');
      const miles = Number(fd.get('miles'));
      const expiryDate = String(fd.get('expiryDate'));
      if (!miles || !expiryDate) return;
      this.state.accounts[owner].batches.push({
        id: `B-${Date.now()}`,
        miles,
        expiryDate,
        source: '手動登錄效期批次',
      });
      this._persist(true);
      this.render();
      this.toast('已新增長榮哩程效期追蹤批次');
    });

    // 3. Add pending transfer
    document.getElementById('form-add-pending-tx')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const points = Number(fd.get('points'));
      const dateSubmitted = String(fd.get('dateSubmitted'));
      if (points < 6000) {
        this.toast('星展轉長榮單筆最低門檻為 6,000 點！', true);
        return;
      }
      this.state.accounts.pendingTransfers.push({
        id: `PTX-${Date.now()}`,
        dateSubmitted,
        fromProgram: '星展飛行積金',
        toProgram: '長榮無限萬哩遊（珮茹）',
        points,
        expectedArrivalDate: addBusinessDaysToDate(dateSubmitted, this.state.settings.transferBusinessDays || 5),
        status: 'pending',
      });
      // 若星展餘額已確認，自動先扣除送出之點數（依星展條款申請當日即扣點）
      if (typeof this.state.accounts.dbsPoints.balance === 'number') {
        this.state.accounts.dbsPoints.balance = Math.max(0, this.state.accounts.dbsPoints.balance - points);
      }
      this._persist(true);
      this.render();
      this.toast(`已登錄在途轉點 ${points.toLocaleString()} 點（預計 5 工作天入帳）`);
    });

    // 4. Browser-local PDF / CSV Dropzone
    const dropzone = document.getElementById('pdf-dropzone');
    const fileInput = document.getElementById('pdf-file-input');
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) this._handleStatementFileUpload(file);
      });
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file) this._handleStatementFileUpload(file);
        e.target.value = '';
      });
    }

    // 5. Confirm parsed PDF preview
    document.getElementById('form-confirm-pdf-preview')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.pendingPdfPreview) return;
      const fd = new FormData(e.target);
      const optNum = k => { const v = String(fd.get(k) || '').trim(); return v === '' ? null : Number(v); };
      const finalStmt = {
        ...this.pendingPdfPreview,
        month: String(fd.get('month')),
        totalSpend: optNum('totalSpend') ?? this.pendingPdfPreview.totalSpend,
        prevPointsBalance: optNum('prevPointsBalance'),
        newPointsEarned: optNum('newPointsEarned'),
        promoBonusPoints: optNum('promoBonusPoints') ?? 0,
        endingPointsBalance: optNum('endingPointsBalance'),
        pdfUnlockStatus: optNum('endingPointsBalance') !== null ? 'unlocked_verified' : 'unlocked_partial_fields',
      };
      this._commitStatement(finalStmt, 'browser_pdf_unlock');
      this.pendingPdfPreview = null;
      this.render();
    });

    // 6. Manual Statement Form
    document.getElementById('form-manual-statement')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const optNum = k => { const v = String(fd.get(k) || '').trim(); return v === '' ? null : Number(v); };
      const month = String(fd.get('month'));
      const stmt = {
        month,
        closingDate: String(fd.get('closingDate') || `${month}-11`),
        source: 'manual_input',
        pdfUnlockStatus: optNum('endingPointsBalance') !== null ? 'manual_verified' : 'manual_partial',
        totalSpend: optNum('totalSpend'),
        domesticSpend: optNum('domesticSpend'),
        foreignSpend: optNum('foreignSpend'),
        refundAmount: optNum('refundAmount') ?? 0,
        prevPointsBalance: optNum('prevPointsBalance'),
        newPointsEarned: optNum('newPointsEarned'),
        promoBonusPoints: optNum('promoBonusPoints') ?? 0,
        pointsAdjusted: optNum('pointsAdjusted') ?? 0,
        pointsRedeemedOut: optNum('pointsRedeemedOut') ?? 0,
        endingPointsBalance: optNum('endingPointsBalance'),
        contentHash: (await sha256Hex(`${month}:${fd.get('totalSpend')}:${fd.get('endingPointsBalance')}:${Date.now()}`)).slice(0, 16),
      };
      this._commitStatement(stmt, 'manual_input');
      this.render();
    });

    // 7. Spending Simulator (live input)
    document.getElementById('form-spending-sim')?.addEventListener('input', (e) => {
      const form = e.currentTarget;
      const fd = new FormData(form);
      for (const [k, v] of fd.entries()) {
        this.spendSim[k] = k === 'desiredTravelYm' ? String(v) : Number(v);
      }
      this.render();
    });

    // 8. Redemption Simulator (live change)
    document.getElementById('form-redemption-sim')?.addEventListener('change', (e) => {
      const form = e.currentTarget;
      const fd = new FormData(form);
      this.simParams = {
        ...this.simParams,
        origin: String(fd.get('origin') || 'TPE'),
        passengers: Number(fd.get('passengers') || 2),
        outboundAirport: String(fd.get('outboundAirport') || 'CDG'),
        inboundAirport: String(fd.get('inboundAirport') || this.simParams.inboundAirport),
        isOpenJaw: Boolean(form.querySelector('[name="isOpenJaw"]')?.checked),
        mode: String(fd.get('mode') || 'award_rt'),
        season: String(fd.get('season') || 'shoulder'),
        outboundCabin: String(fd.get('outboundCabin') || 'RL'),
        inboundCabin: String(fd.get('inboundCabin') || 'RL'),
      };
      this.render();
    });

    // 9. Backward Travel Planner (live change)
    document.getElementById('form-backward-plan')?.addEventListener('change', (e) => {
      const fd = new FormData(e.currentTarget);
      this.backwardParams = {
        desiredDepartureDate: String(fd.get('desiredDepartureDate') || '2028-05-15'),
        airlineCode: String(fd.get('airlineCode') || 'BR'),
        transferBatchesNeeded: Number(fd.get('transferBatchesNeeded') || 1),
      };
      this.state.settings.targetDepartureDate = this.backwardParams.desiredDepartureDate;
      this._persist(false);
      this.render();
    });

    // 10. Value Calculator (live change)
    document.getElementById('form-value-calc')?.addEventListener('change', (e) => {
      const fd = new FormData(e.currentTarget);
      for (const [k, v] of fd.entries()) {
        this.valueParams[k] = Number(v);
      }
      this.render();
    });

    // 11. Award Seat Watch Add
    document.getElementById('form-add-seat-watch')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const pair = String(fd.get('routePair') || 'TPE-CDG').toUpperCase().split(/[\-\/\s]+/);
      this.state.awardSeatWatches.unshift({
        id: `WATCH-${Date.now()}`,
        queryDate: getTodayTaipeiDate(),
        origin: pair[0] || 'TPE',
        destination: pair[1] || 'CDG',
        direction: String(fd.get('direction') || 'outbound'),
        flightNumber: String(fd.get('flightNumber') || '').toUpperCase(),
        travelDate: String(fd.get('travelDate')),
        flexDays: Number(fd.get('flexDays') || 0),
        cabin: '皇璽桂冠艙 (I)',
        status: String(fd.get('status') || 'Not Verified'),
        seatsForOne: String(fd.get('seatsForOne') || 'unknown'),
        note: String(fd.get('note') || ''),
      });
      this._persist(true);
      this.render();
      this.toast('已新增獎勵機位追蹤紀錄');
    });

    // 12. Add Custom Promo
    document.getElementById('form-add-promo')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      this.state.customPromos = this.state.customPromos || [];
      this.state.customPromos.unshift({
        id: `CUSTOM-${Date.now()}`,
        title: String(fd.get('title')),
        region: 'TW_DBS',
        eligibleForUser: true,
        eligibilityReason: '使用者手動登錄之台灣星展／長榮活動',
        startDate: getTodayTaipeiDate(),
        endDate: String(fd.get('endDate')),
        bonusType: `限時加碼 ${fd.get('bonusRatePct')}%`,
        bonusRatePct: Number(fd.get('bonusRatePct') || 0),
        fixedBonusMiles: 0,
        applicableCard: this.state.settings.cardName,
        threshold: '依官方公告',
        feeTwd: 0,
        capMiles: null,
        includeInForecastDefault: false,
        sourceName: '手動登錄',
        sourceUrl: APP_CONFIG.drivePdfFolderUrl,
        lastChecked: getTodayTaipeiDate(),
      });
      this._persist(true);
      this.render();
      this.toast('已將促銷活動加入台灣適用雷達');
    });

    // 13. Settings Forms
    document.getElementById('form-settings-params')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const numKeys = ['domesticRateTwd', 'foreignRateTwd', 'foreignTxFeePct', 'annualFeeTwd', 'renewalBonusPts', 'targetMiles2P', 'transferRatioEva', 'opportunityCashbackPct', 'normalMonthlyBudgetTwd'];
      for (const [k, v] of fd.entries()) {
        this.state.settings[k] = numKeys.includes(k) ? Number(v) : String(v).trim();
      }
      this.backwardParams.desiredDepartureDate = this.state.settings.targetDepartureDate;
      this._persist(true);
      this.render();
      this.toast('已更新全部系統參數並即時重新試算！');
    });

    document.getElementById('form-gas-config')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        this.syncClient.saveGasConfig({
          webAppUrl: fd.get('webAppUrl'),
          apiToken: fd.get('apiToken'),
        });
        const res = await this.syncClient.syncFromGas(this.state, false);
        this.state = res.state;
        this.render();
        this.toast('已成功連線私人 Google Sheets 並讀取最新帳單！');
      } catch (err) {
        this.toast(err.message, true);
      }
    });

    document.getElementById('form-supabase-login')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        if (fd.get('url') && fd.get('anonKey')) {
          this.syncClient.saveSupabaseConfig({ url: fd.get('url'), anonKey: fd.get('anonKey') });
        }
        await this.syncClient.signInSupabase(String(fd.get('email')), String(fd.get('password')));
        this.state = await this.syncClient.syncWithSupabase(this.state);
        this.render();
        this.toast('已登入 Supabase 並完成跨裝置私人同步！');
      } catch (err) {
        this.toast(err.message, true);
      }
    });
  }

  async _handleStatementFileUpload(file) {
    const pwdInput = document.getElementById('pdf-password-input');
    const monthHint = document.getElementById('pdf-month-hint')?.value || '';
    const password = pwdInput?.value || '';

    try {
      if (/\.csv$/i.test(file.name)) {
        const text = await file.text();
        const hash = (await sha256Hex(text)).slice(0, 16);
        this.pendingPdfPreview = parseDbsLedgerCsv(text, {
          monthHint,
          fileName: file.name,
          contentHash: hash,
          domesticRateTwd: this.state.settings.domesticRateTwd,
          foreignRateTwd: this.state.settings.foreignRateTwd,
          primaryCardLast4: this.state.settings.primaryCardLast4,
          suppCardLast4: this.state.settings.suppCardLast4,
        });
        this.render();
        this.toast('已解析星展帳本 CSV，請於下方預覽確認後寫入');
      } else if (/\.pdf$/i.test(file.name)) {
        this.toast('正在瀏覽器本機端安全解密 PDF（密碼絕不外流）...');
        this.pendingPdfPreview = await unlockAndParsePdfFile(file, password, {
          monthHint,
          domesticRateTwd: this.state.settings.domesticRateTwd,
          foreignRateTwd: this.state.settings.foreignRateTwd,
          primaryCardLast4: this.state.settings.primaryCardLast4,
          suppCardLast4: this.state.settings.suppCardLast4,
        });
        // 立即清除輸入框內的密碼
        if (pwdInput) pwdInput.value = '';
        this.render();
        this.toast('PDF 本機解密與解析成功！請核對擷取欄位後點擊確認寫入。');
      } else {
        this.toast('請選擇星展 .pdf 電子帳單或 01_帳本 .csv 檔案', true);
      }
    } catch (err) {
      this.toast(err.message || '檔案解析失敗', true);
    }
  }

  _commitStatement(stmt, reason) {
    const res = upsertStatementWithDedup(this.state.statements, stmt, reason);
    if (res.status === 'duplicate_skipped') {
      this.toast(`此帳單（${stmt.month}／雜湊 ${stmt.contentHash}）已存在，已自動防止重複匯入。`);
      return;
    }
    this.state.statements = res.statements;
    this.state.dataMode = 'synced_real';

    // 若最新一期帳單含確認後的期末飛行積金總餘額，自動更新星展帳戶餘額並重算達標日！
    const latestMonth = this.state.statements[this.state.statements.length - 1]?.month;
    if (stmt.month === latestMonth && typeof stmt.endingPointsBalance === 'number') {
      this.state.accounts.dbsPoints = {
        ...this.state.accounts.dbsPoints,
        balance: stmt.endingPointsBalance,
        confirmed: true,
        lastUpdated: stmt.closingDate || getTodayTaipeiDate(),
        note: `已依 ${stmt.month} 帳單自動同步確認`,
      };
    }

    this.state.syncHistory = [
      ...(this.state.syncHistory || []).slice(-19),
      {
        time: new Date().toISOString(),
        source: reason,
        summary: `${stmt.month} 帳單（${res.status}，期末積金：${stmt.endingPointsBalance ?? '待確認'}）`,
      },
    ];

    this._persist(true);
    if (this.syncClient.isGasConfigured()) {
      this.syncClient.pushStatementToGas(res.statement).catch(() => {});
    }
    this.toast(`✅ ${stmt.month} 帳單已寫入並自動重新計算飛行積金餘額與達標日期！`);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  if (globalThis.pdfjsLib) {
    globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
  const app = new MileageOptimizerApp();
  window.__mileageApp = app;
  app.init();
});
