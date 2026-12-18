/**
 * Mileage Optimizer — Europe for Two (Kiki OS Subsystem)
 * Public Configuration (ZERO private tokens or personal billing data here)
 */

export const APP_CONFIG = {
  name: 'Mileage Optimizer — Europe for Two',
  subtitle: 'Kiki OS｜星展飛行積金 × 長榮歐洲雙人皇璽桂冠艙決策系統',
  version: '1.0.0',
  repoUrl: 'https://github.com/peijutsai1210/mileage-optimizer',
  storageKey: 'kiki_mileage_optimizer_state_v1',
  gasConfigKey: 'kiki_mileage_gas_config_v1',
  supabaseConfigKey: 'kiki_mileage_supabase_config_v1',
  supabaseSessionKey: 'kiki_mileage_supabase_session_v1',
  drivePdfFolderId: '1pKgby94kteLox-M9K_mAJyxhz-Oy_D-k',
  drivePdfFolderUrl: 'https://drive.google.com/drive/folders/1pKgby94kteLox-M9K_mAJyxhz-Oy_D-k?usp=drive_link',
  driveLedgerFolderId: '1MJpOjqL8agVDlOJ_OBvdnqIseHiMzcrt',
  databaseSheetId: '1MOoPCUNdOEStU0w0l6Js-edcU3kPqyLvRe3v6p76mpA',
  databaseSheetUrl: 'https://docs.google.com/spreadsheets/d/1MOoPCUNdOEStU0w0l6Js-edcU3kPqyLvRe3v6p76mpA/edit',
  defaultKikiOsUrl: 'https://peijutsai1210.github.io/life-blueprint/',
  routesDataUrl: './data/europe_routes.json',
  rulesDataUrl: './data/rules_and_promos.json',
  statusDataUrl: './data/status.json',
};

// 與 Kiki OS (Life Blueprint / Japan Daily Reader) 共用同一 Supabase 公開端點
// （僅存放公開 Publishable Key，所有個人資料由 PostgreSQL RLS auth.uid() = user_id 嚴格隔離）
export const DEFAULT_SUPABASE_CONFIG = {
  url: 'https://blepsajslqzdpwrmniwu.supabase.co',
  anonKey: 'sb_publishable_oI-E9bzn8IZe_1xrj9YIzg_ph1JVnmq',
};

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', zh: '旅行目標', icon: 'compass' },
  { id: 'mileage', label: 'My Mileage', zh: '里程帳戶', icon: 'wallet' },
  { id: 'statements', label: 'Statements', zh: '信用卡帳單', icon: 'file' },
  { id: 'forecast', label: 'Forecast', zh: '累積預測', icon: 'trend' },
  { id: 'routes', label: 'Europe Routes', zh: '歐洲航點比較', icon: 'globe' },
  { id: 'simulator', label: 'Simulator', zh: '兌換模擬器', icon: 'sliders' },
  { id: 'seats', label: 'Award Seats', zh: '獎勵機位', icon: 'ticket' },
  { id: 'promotions', label: 'Promotions', zh: '里程優惠', icon: 'sparkles' },
  { id: 'history', label: 'History', zh: '歷史紀錄', icon: 'clock' },
  { id: 'settings', label: 'Settings', zh: '系統設定', icon: 'settings' },
];

export const SEAT_STATUS_OPTIONS = [
  { value: 'Available for Two', label: 'Available for Two｜確認雙人可兌換', tone: 'success' },
  { value: 'Available for One', label: 'Available for One｜僅單人可兌換', tone: 'warning' },
  { value: 'Waitlist', label: 'Waitlist｜可候補', tone: 'gold' },
  { value: 'Unavailable', label: 'Unavailable｜查詢時無位', tone: 'danger' },
  { value: 'Not Verified', label: 'Not Verified｜尚未確認', tone: 'muted' },
];

export function getTodayTaipeiDate(now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function createDefaultUserState() {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    dataMode: 'private_empty', // 'private_empty' | 'synced_real' | 'demo_preview'
    settings: {
      cardName: '星展飛行世界之極卡（DBS Travel World Elite）',
      domesticRateTwd: 18,
      foreignRateTwd: 15,
      foreignTxFeePct: 1.5,
      annualFeeTwd: 24000,
      renewalBonusPts: 10000,
      renewalMonth: 12,
      transferRatioEva: 1.0,
      transferMinUnit: 6000,
      transferIncrement: 1000,
      transferBusinessDays: 5,
      transferFeeTwd: 0,
      targetMiles2P: 300000,
      targetDepartureDate: '2028-05-15',
      targetReturnDate: '2028-05-30',
      preferredGateway: 'CDG',
      preferredReturnGateway: 'MXP',
      opportunityCashbackPct: 2.0,
      normalMonthlyBudgetTwd: 110000,
      dataSourceMode: 'drive_folder', // 'drive_folder' | 'gmail' | 'manual_pdf' | 'manual_input'
      drivePdfFolderId: APP_CONFIG.drivePdfFolderId,
      driveLedgerFolderId: APP_CONFIG.driveLedgerFolderId,
      databaseSheetId: APP_CONFIG.databaseSheetId,
      kikiOsUrl: APP_CONFIG.defaultKikiOsUrl,
      primaryCardLast4: '2635',
      suppCardLast4: '7426',
    },
    accounts: {
      dbsPoints: {
        balance: null, // null = 未確認（絕不虛構）
        referenceHint: 100000,
        confirmed: false,
        lastUpdated: null,
        expiryNote: '持卡期間終身有效',
        note: '請從星展 PDF 帳單本機解鎖匯入，或手動輸入最新帳單結餘',
      },
      evaPrimary: {
        owner: '珮茹',
        balance: null,
        confirmed: false,
        lastUpdated: null,
        batches: [], // { id, miles, expiryDate, source }
      },
      evaSpouse: {
        owner: '大熊（先生）',
        balance: null,
        confirmed: false,
        lastUpdated: null,
        nomineeRegistered: false,
        batches: [],
      },
      pendingTransfers: [], // { id, dateSubmitted, fromProgram, toProgram, points, expectedArrivalDate, status, note }
      expectedBonuses: [
        {
          id: 'EXP-2026-RENEW',
          title: '2026 星展飛行世界之極卡續卡禮',
          program: 'DBS',
          points: 10000,
          expectedMonth: '2027-05',
          confirmed: false,
          note: '2026 年度續卡禮依星展官網為 10,000 點，須繳交次年全額年費並持卡滿一年',
        },
      ],
    },
    statements: [],
    drivePdfInventory: [],
    awardSeatWatches: [
      {
        id: 'WATCH-CDG-OUT',
        queryDate: '2026-12-18',
        origin: 'TPE',
        destination: 'CDG',
        direction: 'outbound',
        flightNumber: 'BR87',
        travelDate: '2028-05-15',
        flexDays: 3,
        cabin: '皇璽桂冠艙 (I)',
        status: 'Not Verified',
        seatsForOne: null,
        seatsForTwo: null,
        note: '長榮直飛巴黎；預計出發前 360 天（2027-05-21）開放訂位',
      },
      {
        id: 'WATCH-MXP-IN',
        queryDate: '2026-12-18',
        origin: 'MXP',
        destination: 'TPE',
        direction: 'inbound',
        flightNumber: 'BR96',
        travelDate: '2028-05-30',
        flexDays: 3,
        cabin: '皇璽桂冠艙 (I)',
        status: 'Not Verified',
        seatsForOne: null,
        seatsForTwo: null,
        note: '米蘭 787-9 直飛回程，稅費最低；預計出發前 360 天（2027-06-05）開放',
      },
      {
        id: 'WATCH-VIE-OUT',
        queryDate: '2026-12-18',
        origin: 'TPE',
        destination: 'VIE',
        direction: 'outbound',
        flightNumber: 'BR65 / BR61',
        travelDate: '2028-05-15',
        flexDays: 5,
        cabin: '皇璽桂冠艙 (I)',
        status: 'Not Verified',
        seatsForOne: null,
        seatsForTwo: null,
        note: '直飛與經停曼谷合計每日飛航，雙人位彈性最高',
      },
    ],
    customPromos: [],
    syncHistory: [],
    alertsDismissed: [],
  };
}
