/**
 * Mileage Optimizer — Private Cloud Sync Client
 *
 * 支援三種零月費私人同步機制（絕不將私人帳單公開至 GitHub）：
 * 1. Google Apps Script Private Web App（每日背景同步您的 Drive 星展資料夾＋01_帳本＋Gmail → 私人 Google Sheets）
 * 2. Supabase Auth + PostgreSQL RLS（與 Life Blueprint / Japan Daily Reader 共用個人帳號跨裝置同步）
 * 3. 本機 LocalStorage ＋ 完整 JSON 備份／匯出／還原
 */

import { APP_CONFIG, DEFAULT_SUPABASE_CONFIG, createDefaultUserState } from './config.js';
import { upsertStatementWithDedup } from './parser.js';

export class CloudSyncManager {
  constructor({ storage = null, fetchImpl = null } = {}) {
    this.storage = storage || (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
    this.fetch = fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    this.status = {
      gasStatus: 'unconfigured',
      supabaseStatus: 'idle',
      lastSyncedAt: null,
      lastMessage: '',
    };
  }

  // ---------- Local Persistence ----------
  loadLocalState() {
    const base = createDefaultUserState();
    if (!this.storage) return base;
    try {
      const raw = this.storage.getItem(APP_CONFIG.storageKey);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      return {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        accounts: {
          ...base.accounts,
          ...(parsed.accounts || {}),
          dbsPoints: { ...base.accounts.dbsPoints, ...(parsed.accounts?.dbsPoints || {}) },
          evaPrimary: { ...base.accounts.evaPrimary, ...(parsed.accounts?.evaPrimary || {}) },
          evaSpouse: { ...base.accounts.evaSpouse, ...(parsed.accounts?.evaSpouse || {}) },
        },
      };
    } catch {
      return base;
    }
  }

  saveLocalState(state) {
    const next = { ...state, updatedAt: new Date().toISOString() };
    if (this.storage) {
      this.storage.setItem(APP_CONFIG.storageKey, JSON.stringify(next));
    }
    return next;
  }

  // ---------- Google Apps Script Private Endpoint ----------
  getGasConfig() {
    if (!this.storage) return { webAppUrl: '', apiToken: '' };
    try {
      const raw = this.storage.getItem(APP_CONFIG.gasConfigKey);
      return raw ? JSON.parse(raw) : { webAppUrl: '', apiToken: '' };
    } catch {
      return { webAppUrl: '', apiToken: '' };
    }
  }

  saveGasConfig({ webAppUrl, apiToken }) {
    const clean = {
      webAppUrl: String(webAppUrl || '').trim(),
      apiToken: String(apiToken || '').trim(),
    };
    if (clean.webAppUrl && !/^https:\/\/script\.google\.com\/macros\/s\//i.test(clean.webAppUrl)) {
      throw new Error('GAS Web App URL 必須為 https://script.google.com/macros/s/... 格式');
    }
    if (this.storage) {
      this.storage.setItem(APP_CONFIG.gasConfigKey, JSON.stringify(clean));
    }
    this.status.gasStatus = clean.webAppUrl && clean.apiToken ? 'configured' : 'unconfigured';
    return clean;
  }

  isGasConfigured() {
    const { webAppUrl, apiToken } = this.getGasConfig();
    return Boolean(webAppUrl && apiToken);
  }

  async syncFromGas(currentState, triggerSyncNow = false) {
    const { webAppUrl, apiToken } = this.getGasConfig();
    if (!webAppUrl || !apiToken) {
      throw new Error('尚未設定 Google Apps Script 私人網址與 Token（請於 Settings 設定）');
    }
    const action = triggerSyncNow ? 'sync_now' : 'snapshot';
    const url = `${webAppUrl}${webAppUrl.includes('?') ? '&' : '?'}action=${action}&token=${encodeURIComponent(apiToken)}`;
    const res = await this.fetch(url, { method: 'GET' });
    const json = await res.json();
    if (!json.ok) {
      throw new Error(json.error || 'Google Apps Script 同步驗證失敗');
    }
    const merged = mergeGasSnapshotIntoState(currentState, json.data);
    this.status.gasStatus = 'synced';
    this.status.lastSyncedAt = json.data?.syncedAt || new Date().toISOString();
    this.status.lastMessage = triggerSyncNow ? '已觸發雲端立即同步並更新帳單' : '已自 Google Sheets 讀取最新資料';
    return { state: this.saveLocalState(merged), syncResult: json.syncResult || null };
  }

  async pushStatementToGas(statement) {
    if (!this.isGasConfigured()) return null;
    const { webAppUrl, apiToken } = this.getGasConfig();
    const res = await this.fetch(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'upsert_statement', token: apiToken, statement }),
    });
    return res.json();
  }

  async pushAccountsToGas(accounts) {
    if (!this.isGasConfigured()) return null;
    const { webAppUrl, apiToken } = this.getGasConfig();
    const res = await this.fetch(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'save_accounts', token: apiToken, accounts }),
    });
    return res.json();
  }

  // ---------- Supabase Private RLS Sync (Matching Kiki OS) ----------
  getSupabaseConfig() {
    if (this.storage) {
      try {
        const raw = this.storage.getItem(APP_CONFIG.supabaseConfigKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.url && parsed.anonKey) {
            return { url: parsed.url.replace(/\/+$/, ''), anonKey: parsed.anonKey.trim() };
          }
        }
      } catch { /* fallback */ }
    }
    return {
      url: DEFAULT_SUPABASE_CONFIG.url.replace(/\/+$/, ''),
      anonKey: DEFAULT_SUPABASE_CONFIG.anonKey.trim(),
    };
  }

  saveSupabaseConfig({ url, anonKey }) {
    const clean = {
      url: String(url || '').trim().replace(/\/+$/, ''),
      anonKey: String(anonKey || '').trim(),
    };
    if (this.storage) {
      this.storage.setItem(APP_CONFIG.supabaseConfigKey, JSON.stringify(clean));
    }
    return clean;
  }

  getSupabaseSession() {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(APP_CONFIG.supabaseSessionKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  saveSupabaseSession(session) {
    if (!this.storage) return;
    if (!session) this.storage.removeItem(APP_CONFIG.supabaseSessionKey);
    else this.storage.setItem(APP_CONFIG.supabaseSessionKey, JSON.stringify(session));
  }

  async signInSupabase(email, password) {
    const { url, anonKey } = this.getSupabaseConfig();
    const res = await this.fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.msg || 'Supabase 登入失敗，請確認帳號密碼');
    }
    const session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
      user: { id: data.user?.id, email: data.user?.email },
    };
    this.saveSupabaseSession(session);
    this.status.supabaseStatus = 'authenticated';
    return session;
  }

  async signOutSupabase() {
    this.saveSupabaseSession(null);
    this.status.supabaseStatus = 'idle';
  }

  async _ensureFreshToken() {
    const session = this.getSupabaseSession();
    if (!session) return null;
    if (Date.now() < session.expiresAt) return session;
    const { url, anonKey } = this.getSupabaseConfig();
    const res = await this.fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) {
      this.saveSupabaseSession(null);
      return null;
    }
    const refreshed = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
      user: { id: data.user?.id || session.user?.id, email: data.user?.email || session.user?.email },
    };
    this.saveSupabaseSession(refreshed);
    return refreshed;
  }

  async syncWithSupabase(localState) {
    const session = await this._ensureFreshToken();
    if (!session) throw new Error('請先登入 Supabase 個人帳號');
    const { url, anonKey } = this.getSupabaseConfig();
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
    };

    // Read remote state
    const getRes = await this.fetch(
      `${url}/rest/v1/mileage_optimizer_states?user_id=eq.${encodeURIComponent(session.user.id)}&select=*`,
      { headers }
    );
    if (!getRes.ok) {
      const txt = await getRes.text();
      if (/relation .* does not exist|42P01/i.test(txt)) {
        throw new Error('Supabase 尚未建立 mileage_optimizer_states 資料表，請先在 SQL Editor 執行 supabase/schema.sql');
      }
      throw new Error(`Supabase 讀取失敗：${getRes.status}`);
    }
    const rows = await getRes.json();
    let merged = localState;
    if (rows.length > 0 && rows[0].state) {
      const remote = rows[0].state;
      // 若本機空白而遠端有資料，直接以遠端為主；否則合併帳單並採較新時間戳
      if ((localState.statements || []).length === 0 && (remote.statements || []).length > 0) {
        merged = { ...localState, ...remote };
      } else if (new Date(remote.updatedAt || 0) > new Date(localState.updatedAt || 0)) {
        merged = { ...localState, ...remote };
      } else {
        let stmts = [...(remote.statements || [])];
        for (const s of (localState.statements || [])) {
          stmts = upsertStatementWithDedup(stmts, s, 'supabase_merge').statements;
        }
        merged = { ...remote, ...localState, statements: stmts };
      }
    }

    // Upsert back to Supabase
    const payload = {
      user_id: session.user.id,
      schema_version: 1,
      revision: (rows[0]?.revision || 0) + 1,
      device_id: typeof navigator !== 'undefined' ? (navigator.userAgent || '').slice(0, 60) : 'web',
      state: { ...merged, updatedAt: new Date().toISOString() },
    };
    const putRes = await this.fetch(`${url}/rest/v1/mileage_optimizer_states?on_conflict=user_id`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload),
    });
    if (!putRes.ok) {
      throw new Error(`Supabase 寫入失敗：${putRes.status}`);
    }
    this.status.supabaseStatus = 'synced';
    this.status.lastSyncedAt = new Date().toISOString();
    return this.saveLocalState(payload.state);
  }
}

/**
 * 將 GAS Google Sheets Snapshot 合併進前端 State（不覆蓋已解鎖官方點數為空白）
 */
export function mergeGasSnapshotIntoState(state, snapshot) {
  if (!snapshot) return state;
  let statements = [...(state.statements || [])];

  const toNumOrNull = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    if (typeof v === 'number') return Number.isNaN(v) ? null : v;
    const s = String(v).replace(/[,NT$\s]/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    return Number(s);
  };

  for (const row of (snapshot.statements || [])) {
    const month = String(row['帳單月份'] || '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const incoming = {
      month,
      closingDate: String(row['結帳日期'] || `${month}-11`),
      source: String(row['資料來源'] || 'google_sheets_sync'),
      pdfUnlockStatus: String(row['PDF解鎖狀態'] || 'encrypted_pending_unlock'),
      totalSpend: toNumOrNull(row['本期消費總額']),
      domesticSpend: toNumOrNull(row['國內消費金額']),
      foreignSpend: toNumOrNull(row['海外消費金額']),
      primaryCardSpend: toNumOrNull(row['正卡消費(2635)']),
      supplementaryCardSpend: toNumOrNull(row['附卡消費(7426)']),
      eligibleSpend: toNumOrNull(row['符合回饋推算金額']),
      ineligibleSpend: toNumOrNull(row['不符合回饋金額']),
      foreignTxFee: toNumOrNull(row['國外交易手續費']),
      annualFee: toNumOrNull(row['信用卡年費']),
      refundAmount: toNumOrNull(row['退款與調整金額']),
      estimatedPointsFromLedger: toNumOrNull(row['依帳本推算積金']),
      prevPointsBalance: toNumOrNull(row['上期飛行積金餘額']),
      newPointsEarned: toNumOrNull(row['本期實際新增積金']),
      promoBonusPoints: toNumOrNull(row['活動贈送積金']),
      pointsAdjusted: toNumOrNull(row['點數退款調整扣除']),
      pointsRedeemedOut: toNumOrNull(row['已兌換或轉出積金']),
      endingPointsBalance: toNumOrNull(row['本期飛行積金總餘額']),
      pdfFileId: String(row['PDF檔案ID'] || ''),
      contentHash: String(row['內容雜湊SHA256'] || ''),
      note: String(row['備註'] || ''),
    };
    statements = upsertStatementWithDedup(statements, incoming, 'gas_sheets_sync').statements;
  }

  // 更新帳戶（若有數值）
  const nextAccounts = { ...state.accounts };
  for (const a of (snapshot.accounts || [])) {
    const bal = toNumOrNull(a['實際餘額']);
    if (a['帳戶ID'] === 'DBS-PTS' && bal !== null) {
      nextAccounts.dbsPoints = { ...nextAccounts.dbsPoints, balance: bal, confirmed: true, lastUpdated: snapshot.syncedAt };
    }
    if (a['帳戶ID'] === 'EVA-KIKI' && bal !== null) {
      nextAccounts.evaPrimary = { ...nextAccounts.evaPrimary, balance: bal, confirmed: true, lastUpdated: snapshot.syncedAt };
    }
    if (a['帳戶ID'] === 'EVA-BEAR' && bal !== null) {
      nextAccounts.evaSpouse = { ...nextAccounts.evaSpouse, balance: bal, confirmed: true, lastUpdated: snapshot.syncedAt };
    }
  }

  return {
    ...state,
    dataMode: 'synced_real',
    updatedAt: snapshot.syncedAt || new Date().toISOString(),
    statements,
    accounts: nextAccounts,
    syncHistory: [
      ...(state.syncHistory || []).slice(-19),
      { time: snapshot.syncedAt || new Date().toISOString(), source: 'Google Sheets (GAS)', count: statements.length },
    ],
  };
}
