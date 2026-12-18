/**
 * ============================================================================
 * Mileage Optimizer — Europe for Two (Kiki OS Subsystem)
 * Google Apps Script Cloud Backend & Automated Scheduler
 *
 * 架構特色：
 * 1. 即使電腦關機，仍於 Google 雲端每日自動執行（結帳日前後 8–16 日加強每 6 小時檢查）。
 * 2. 支援四種可切換帳單來源：
 *    - Gmail 星展電子帳單（自動歸檔附件至指定 Drive 資料夾，以 SHA-256 防止重複）
 *    - Google Drive 星展信用卡原始帳單資料夾（1pKgby94kteLox-M9K_mAJyxhz-Oy_D-k）＋ 01_帳本資料夾
 *    - 前端瀏覽器本機端解鎖加密 PDF 後回寫純數值摘要（密碼絕不儲存或上傳）
 *    - 手動輸入最新飛行積金與長榮哩程
 * 3. 每週自動查核星展官網與長榮航空官方頁面，偵測權益／兌換門檻／稅費異動並記錄歷史版本。
 * 4. 所有個人帳單僅儲存在您的私人 Google Sheet，API 須透過 Script Properties 個人密鑰驗證。
 * ============================================================================
 */

const CONFIG = {
  DATABASE_SHEET_ID: '1MOoPCUNdOEStU0w0l6Js-edcU3kPqyLvRe3v6p76mpA',
  DRIVE_PDF_FOLDER_ID: '1pKgby94kteLox-M9K_mAJyxhz-Oy_D-k',
  DRIVE_LEDGER_FOLDER_ID: '1MJpOjqL8agVDlOJ_OBvdnqIseHiMzcrt',
  GMAIL_QUERY: 'from:(dbs.com.tw) ("電子對帳單" OR "信用卡對帳單" OR "CBGCC-DAILYSTMT") has:attachment',
  TIMEZONE: 'Asia/Taipei',
  BILLING_WINDOW_START_DAY: 8,
  BILLING_WINDOW_END_DAY: 16,
  MONITOR_URLS: [
    {
      key: 'DBS_TWE_BENEFITS',
      entity: '星展銀行（台灣）',
      label: '星展飛行世界之極卡權益',
      url: 'https://www.dbs.com.tw/personal-zh/cards/travel_world_elite/index.html',
      watchTokens: ['NT$18', 'NT$15', '10,000', '24,000']
    },
    {
      key: 'DBS_TRANSFER_RULES',
      entity: '星展銀行（台灣）',
      label: '星展飛行積金兌換哩程',
      url: 'https://www.dbs.com.tw/personal-zh/cards/rewards/fly_redeem_mileage',
      watchTokens: ['6,000', '長榮無限萬哩遊', '5 個工作天', '每日限兌換一次', '僅能兌換一次']
    },
    {
      key: 'EVA_AWARD_CHART',
      entity: '長榮航空',
      label: '長榮自營酬賓機票兌換標準',
      url: 'https://www.evaair.com/zh-tw/infinity-mileagelands/mileage-award-program/mileage-redemption/award-ticket/eva-uni-air/',
      watchTokens: ['150,000', '75,000', 'USD 33']
    },
    {
      key: 'EVA_STAR_ALLIANCE',
      entity: '長榮航空',
      label: '長榮星空聯盟酬賓機票標準',
      url: 'https://www.evaair.com/zh-tw/infinity-mileagelands/mileage-award-program/mileage-redemption/award-ticket/star-alliance/',
      watchTokens: ['星空聯盟', 'USD 33', '325,000']
    }
  ]
};

/**
 * 首次部署請手動執行一次此函式：
 * 1. 自動產生私人 API Token（若尚未設定）並記錄於執行日誌（請複製後貼入前端 Settings，切勿寫死在公開 HTML）。
 * 2. 建立每日帳單同步、結帳期加強同步與每週官方規則監控排程。
 */
function initialSetup() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('MILEAGE_API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    props.setProperty('MILEAGE_API_TOKEN', token);
  }
  setupTriggers();
  Logger.log('=== Mileage Optimizer GAS 初始化完成 ===');
  Logger.log('請將以下私人 API Token 貼入網頁「Settings → Google Apps Script 私人同步」：');
  Logger.log('API_TOKEN = ' + token);
  Logger.log('資料庫 Sheet ID = ' + CONFIG.DATABASE_SHEET_ID);
  Logger.log('監控星展 PDF 資料夾 ID = ' + CONFIG.DRIVE_PDF_FOLDER_ID);
}

/**
 * 重設所有雲端自動化排程
 */
function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));

  // 1. 每日台灣時間 08:00 自動檢查星展帳單（Drive + 可選 Gmail）與里程效期提醒
  ScriptApp.newTrigger('dailySyncJob')
    .timeBased()
    .inTimezone(CONFIG.TIMEZONE)
    .everyDays(1)
    .atHour(8)
    .create();

  // 2. 每 6 小時檢查一次，但僅在每月 8–16 日（星展帳單結帳日約 11 日前後）實際執行加強檢查
  ScriptApp.newTrigger('billingWindowGuardJob')
    .timeBased()
    .everyHours(6)
    .create();

  // 3. 每週一 09:00 自動查核星展權益與長榮兌換標準變動
  ScriptApp.newTrigger('weeklyRuleMonitorJob')
    .timeBased()
    .inTimezone(CONFIG.TIMEZONE)
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(9)
    .create();
}

function billingWindowGuardJob() {
  const day = Number(Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'd'));
  if (day >= CONFIG.BILLING_WINDOW_START_DAY && day <= CONFIG.BILLING_WINDOW_END_DAY) {
    dailySyncJob();
  }
}

/**
 * 每日主同步任務：依 Settings 中的 data_source_mode 執行 Gmail / Drive 雙來源去重同步
 */
function dailySyncJob() {
  const ss = SpreadsheetApp.openById(CONFIG.DATABASE_SHEET_ID);
  const settings = readSettingsMap_(ss);
  const mode = settings.data_source_mode || 'drive_folder';
  const result = {
    timestamp: new Date().toISOString(),
    mode: mode,
    gmailArchived: 0,
    newDrivePdfs: 0,
    syncedLedgers: 0,
    alerts: []
  };

  // A. 若啟用 Gmail 來源，先將新收到的星展電子帳單附件歸檔到 Drive PDF 資料夾（防重複）
  if (mode === 'gmail' || mode === 'gmail_and_drive') {
    result.gmailArchived = syncGmailToDriveFolder_(ss);
  }

  // B. 掃描星展信用卡原始帳單資料夾（1pKgby94kteLox-M9K_mAJyxhz-Oy_D-k）
  const pdfScan = scanDrivePdfFolder_(ss);
  result.newDrivePdfs = pdfScan.newFiles.length;
  if (pdfScan.newFiles.length > 0) {
    result.alerts.push(
      '偵測到 ' + pdfScan.newFiles.length + ' 份新星展原始帳單 PDF（' +
      pdfScan.newFiles.map(f => f.name).join(', ') +
      '）。若 PDF 具密碼保護，請開啟 Mileage Optimizer 網頁端本機安全解鎖匯入飛行積金餘額。'
    );
  }

  // C. 掃描 01_帳本（星展信用卡帳本_YYYY-MM），自動同步新增月份消費明細至 Statements
  const ledgerScan = syncDriveLedgerSheets_(ss);
  result.syncedLedgers = ledgerScan.updatedMonths.length;
  if (ledgerScan.updatedMonths.length > 0) {
    result.alerts.push('已自動同步 ' + ledgerScan.updatedMonths.join('、') + ' 星展帳本明細並更新資料庫。');
  }

  // D. 檢查里程效期與 360 天訂位視窗提醒
  const expiryAlerts = checkExpiryAndBookingAlerts_(ss);
  result.alerts = result.alerts.concat(expiryAlerts);

  if (result.alerts.length > 0) {
    sendAlertEmail_('Mileage Optimizer 同步與提醒通知', result.alerts.join('\n\n'));
  }

  return result;
}

/**
 * 來源 A：從 Gmail 搜尋星展電子帳單 PDF 並以內容雜湊去重歸檔至 Drive 資料夾
 * （絕不讀取或保存銀行密碼或驗證碼）
 */
function syncGmailToDriveFolder_(ss) {
  const folder = DriveApp.getFolderById(CONFIG.DRIVE_PDF_FOLDER_ID);
  const existingHashes = getKnownSyncHashes_(ss);
  const threads = GmailApp.search(CONFIG.GMAIL_QUERY, 0, 15);
  let archivedCount = 0;

  threads.forEach(thread => {
    thread.getMessages().forEach(msg => {
      const msgId = msg.getId();
      if (existingHashes.has('gmail:' + msgId)) return;

      msg.getAttachments({ includeInlineImages: false }).forEach(att => {
        if (!/\.pdf$/i.test(att.getName())) return;
        const bytes = att.getBytes();
        const hash = sha256Hex_(bytes).slice(0, 16);
        if (existingHashes.has(hash)) return;

        const file = folder.createFile(att.copyBlob());
        appendSyncLog_(ss, [
          new Date().toISOString(),
          'Gmail 星展電子帳單',
          file.getId(),
          file.getName(),
          'archived_from_gmail',
          hash,
          'Gmail 郵件日期 ' + Utilities.formatDate(msg.getDate(), CONFIG.TIMEZONE, 'yyyy-MM-dd') + '（已去重歸檔）'
        ]);
        existingHashes.add(hash);
        existingHashes.add('gmail:' + msgId);
        archivedCount++;
      });
    });
  });

  return archivedCount;
}

/**
 * 來源 B1：掃描 Google Drive 星展信用卡原始帳單資料夾
 * 透過 File ID + SHA-256 雜湊防重複；不猜測密碼，加密 PDF 明確標記等待本機解鎖
 */
function scanDrivePdfFolder_(ss) {
  const folder = DriveApp.getFolderById(CONFIG.DRIVE_PDF_FOLDER_ID);
  const existingIds = getKnownSyncFileIds_(ss);
  const existingHashes = getKnownSyncHashes_(ss);
  const files = folder.getFilesByType(MimeType.PDF);
  const newFiles = [];

  while (files.hasNext()) {
    const file = files.next();
    const fid = file.getId();
    if (existingIds.has(fid)) continue;

    const bytes = file.getBlob().getBytes();
    const hash = sha256Hex_(bytes).slice(0, 16);
    if (existingHashes.has(hash)) {
      appendSyncLog_(ss, [
        new Date().toISOString(),
        'Drive 星展信用卡原始帳單',
        fid,
        file.getName(),
        'duplicate_skipped',
        hash,
        '內容雜湊與既有帳單一致，已自動略過防重複匯入'
      ]);
      continue;
    }

    // 檢查 PDF 位元組是否含 /Encrypt 標記（安全偵測加密，不嘗試破解）
    const rawSample = Utilities.newBlob(bytes.slice(0, Math.min(bytes.length, 65536))).getDataAsString('ISO-8859-1');
    const isEncrypted = rawSample.indexOf('/Encrypt') !== -1;

    appendSyncLog_(ss, [
      new Date().toISOString(),
      'Drive 星展信用卡原始帳單',
      fid,
      file.getName(),
      isEncrypted ? 'encrypted_pdf_detected' : 'unlocked_pdf_detected',
      hash,
      isEncrypted
        ? '偵測到新加密 PDF（修改日 ' + Utilities.formatDate(file.getLastUpdated(), CONFIG.TIMEZONE, 'yyyy-MM-dd') + '），請於瀏覽器本機安全解鎖'
        : '偵測到未加密 PDF，可由本機或前端直接解析'
    ]);
    newFiles.push({ id: fid, name: file.getName(), hash: hash, encrypted: isEncrypted });
  }

  return { newFiles: newFiles };
}

/**
 * 來源 B2：掃描 01_帳本資料夾內之「星展信用卡帳本_YYYY-MM」Google Sheets
 * 自動彙總國內／海外／正附卡／合格消費與一次性大額交易至 Statements 分頁
 */
function syncDriveLedgerSheets_(ss) {
  const folder = DriveApp.getFolderById(CONFIG.DRIVE_LEDGER_FOLDER_ID);
  const stmtSheet = ss.getSheetByName('Statements');
  const existingMonths = new Set();
  const stmtValues = stmtSheet.getDataRange().getValues();
  for (let i = 1; i < stmtValues.length; i++) {
    if (stmtValues[i][0]) existingMonths.add(String(stmtValues[i][0]).trim());
  }

  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  const updatedMonths = [];

  while (files.hasNext()) {
    const file = files.next();
    const match = file.getName().match(/星展信用卡帳本_(\d{4}-\d{2})$/);
    if (!match) continue;
    const month = match[1];
    if (existingMonths.has(month)) continue;

    const ledgerSs = SpreadsheetApp.openById(file.getId());
    const tab = ledgerSs.getSheetByName('帳本') || ledgerSs.getSheets()[0];
    const rows = tab.getDataRange().getValues();
    if (rows.length < 2) continue;

    const summary = summarizeLedgerRows_(month, rows);
    stmtSheet.appendRow([
      month,
      month + '-11',
      'Drive 01_帳本自動同步',
      '待解鎖PDF確認點數',
      summary.totalSpend,
      summary.domesticSpend,
      summary.foreignSpend,
      summary.card2635,
      summary.card7426,
      summary.eligibleSpend,
      summary.ineligibleSpend,
      summary.fxFee,
      summary.annualFee,
      summary.refundAmount,
      summary.estimatedPts,
      '待解鎖確認', '待解鎖確認', '待解鎖確認', '待解鎖確認', '待解鎖確認', '待解鎖確認',
      summary.oneOffNote,
      file.getId(),
      sha256Hex_(Utilities.newBlob(JSON.stringify(summary)).getBytes()).slice(0, 16),
      'GAS 雲端排程自動同步自 ' + file.getName()
    ]);

    appendSyncLog_(ss, [
      new Date().toISOString(),
      'Drive 01_帳本',
      file.getId(),
      file.getName(),
      'ledger_synced',
      month,
      '自動新增 ' + month + ' 帳單消費彙總（正向消費 NT$' + summary.totalSpend + '）'
    ]);
    updatedMonths.push(month);
  }

  return { updatedMonths: updatedMonths };
}

function summarizeLedgerRows_(month, rows) {
  const hdr = rows[0].map(h => String(h).trim());
  const col = name => hdr.indexOf(name);
  const idxId = col('交易ID');
  const idxName = col('名稱') !== -1 ? col('名稱') : col('商家名稱');
  const idxCur = col('原幣');
  const idxAmt = col('交易總額台幣') !== -1 ? col('交易總額台幣') : col('台幣金額');
  const idxNote = col('備註');
  const idxCard = col('卡號末四碼');

  let totalSpend = 0, domesticSpend = 0, foreignSpend = 0, card2635 = 0, card7426 = 0;
  let fxFee = 0, annualFee = 0, refundAmount = 0, ineligibleSpend = 0, eligDom = 0, eligFx = 0;
  const big = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const id = idxId !== -1 ? String(r[idxId] || '').trim() : '';
    if (!id || (!id.startsWith('DBS') && !/^\d{4}-\d{2}-/.test(id))) continue;

    const amt = Number(String(r[idxAmt] || '0').replace(/[,NT$\s]/g, '')) || 0;
    const name = String(r[idxName] || '');
    const cur = String(r[idxCur] || 'TWD').trim();
    const note = (idxNote !== -1 ? String(r[idxNote] || '') : '') + ' ' + (idxCard !== -1 ? String(r[idxCard] || '') : '');

    const isAnnual = name.indexOf('年費') !== -1;
    const isFxFee = name.indexOf('國外交易手續費') !== -1 || name.indexOf('國外手續費') !== -1;
    const isFx = cur !== 'TWD' && !isFxFee;
    const isExcl = isAnnual || isFxFee || /停車場|嘟嘟房|城市車旅|全聯|全支付|PX Pay|萊爾富|統一超商|全家便利|7-ELEVEN|醫指付|醫院|稅|罰款|分期/.test(name);

    if (amt >= 0) {
      totalSpend += amt;
      if (isAnnual) annualFee += amt;
      else if (isFxFee) fxFee += amt;
      else if (isFx) foreignSpend += amt;
      else domesticSpend += amt;

      if (isExcl) ineligibleSpend += amt;
      else if (isFx) eligFx += amt;
      else eligDom += amt;

      if (amt >= 30000 && !isAnnual) big.push(name.slice(0, 20) + ' NT$' + Math.round(amt));
    } else {
      refundAmount += amt;
    }

    if (note.indexOf('2635') !== -1) card2635 += amt;
    else if (note.indexOf('7426') !== -1) card7426 += amt;
  }

  return {
    totalSpend: Math.round(totalSpend),
    domesticSpend: Math.round(domesticSpend),
    foreignSpend: Math.round(foreignSpend),
    card2635: Math.round(card2635),
    card7426: Math.round(card7426),
    fxFee: Math.round(fxFee),
    annualFee: Math.round(annualFee),
    refundAmount: Math.round(refundAmount),
    eligibleSpend: Math.round(eligDom + eligFx),
    ineligibleSpend: Math.round(ineligibleSpend),
    estimatedPts: Math.round(eligDom / 18) + Math.round(eligFx / 15),
    oneOffNote: big.join('; ')
  };
}

/**
 * 每週官方規則監控：檢查星展與長榮官網關鍵字與內容指紋變動
 */
function weeklyRuleMonitorJob() {
  const ss = SpreadsheetApp.openById(CONFIG.DATABASE_SHEET_ID);
  const props = PropertiesService.getScriptProperties();
  const histSheet = ss.getSheetByName('Rule_History');
  const changes = [];

  CONFIG.MONITOR_URLS.forEach(item => {
    try {
      const resp = UrlFetchApp.fetch(item.url, { muteHttpExceptions: true, followRedirects: true });
      if (resp.getResponseCode() !== 200) return;
      const text = resp.getContentText().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const missing = item.watchTokens.filter(tok => text.indexOf(tok) === -1);
      const prevKey = 'WATCH_MISSING_' + item.key;
      const prevMissing = props.getProperty(prevKey) || '';
      const currMissing = missing.join('|');

      if (currMissing !== prevMissing && missing.length > 0) {
        const msg = item.label + ' 官網偵測到關鍵數字／條款可能異動（原關鍵詞未見：' + missing.join('、') + '），請人工複核官網！';
        histSheet.insertRowBefore(2);
        histSheet.getRange(2, 1, 1, 6).setValues([[
          Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'),
          item.entity,
          '自動監控異常提醒',
          msg,
          '需人工查證',
          item.url
        ]]);
        changes.push(msg + '\n來源：' + item.url);
      }
      props.setProperty(prevKey, currMissing);
    } catch (err) {
      Logger.log('Monitor error for ' + item.key + ': ' + err);
    }
  });

  if (changes.length > 0) {
    sendAlertEmail_('⚠️ 星展／長榮官方規則異動提醒', changes.join('\n\n'));
  }
}

function checkExpiryAndBookingAlerts_(ss) {
  const alerts = [];
  const acctSheet = ss.getSheetByName('Mileage_Accounts');
  const rows = acctSheet.getDataRange().getValues();
  const now = new Date();
  for (let i = 1; i < rows.length; i++) {
    const expiringAmt = Number(rows[i][7]) || 0;
    const expStr = String(rows[i][8] || '');
    if (expiringAmt > 0 && /^\d{4}-\d{2}-\d{2}$/.test(expStr)) {
      const diffDays = Math.round((new Date(expStr) - now) / 86400000);
      if (diffDays <= 90 && diffDays >= 0) {
        alerts.push('⏰ 里程到期提醒：' + rows[i][1] + ' 有 ' + expiringAmt + ' 哩將於 ' + expStr + '（剩餘 ' + diffDays + ' 天）到期！');
      }
    }
  }
  return alerts;
}

/**
 * 私人 Web App API（GET）：供 HTML 開啟時讀取最新同步資料庫（需驗證個人 Token）
 */
function doGet(e) {
  if (!verifyToken_(e && e.parameter ? e.parameter.token : '')) {
    return jsonResponse_({ ok: false, error: 'Unauthorized: invalid API token' });
  }
  const action = (e && e.parameter && e.parameter.action) || 'snapshot';
  const ss = SpreadsheetApp.openById(CONFIG.DATABASE_SHEET_ID);

  if (action === 'sync_now') {
    const syncResult = dailySyncJob();
    return jsonResponse_({ ok: true, syncResult: syncResult, data: buildSnapshot_(ss) });
  }
  return jsonResponse_({ ok: true, data: buildSnapshot_(ss) });
}

/**
 * 私人 Web App API（POST）：接收本機解鎖 PDF 解析結果、帳戶更新、機位紀錄或手動修正
 */
function doPost(e) {
  const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  if (!verifyToken_(payload.token || (e && e.parameter ? e.parameter.token : ''))) {
    return jsonResponse_({ ok: false, error: 'Unauthorized: invalid API token' });
  }

  const ss = SpreadsheetApp.openById(CONFIG.DATABASE_SHEET_ID);
  const action = payload.action || 'upsert_statement';

  if (action === 'upsert_statement' && payload.statement) {
    const res = upsertStatementRow_(ss, payload.statement);
    return jsonResponse_({ ok: true, result: res, data: buildSnapshot_(ss) });
  }
  if (action === 'save_accounts' && payload.accounts) {
    saveAccountsToSheet_(ss, payload.accounts);
    return jsonResponse_({ ok: true, data: buildSnapshot_(ss) });
  }
  if (action === 'sync_now') {
    const syncResult = dailySyncJob();
    return jsonResponse_({ ok: true, syncResult: syncResult, data: buildSnapshot_(ss) });
  }

  return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
}

function upsertStatementRow_(ss, st) {
  const sheet = ss.getSheetByName('Statements');
  const values = sheet.getDataRange().getValues();
  let targetRow = -1;
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]).trim() === String(st.month).trim()) {
      targetRow = i + 1;
      break;
    }
    if (st.contentHash && String(values[i][23]).trim() === String(st.contentHash).trim()) {
      return { status: 'duplicate_hash_skipped', month: st.month };
    }
  }

  const rowData = [
    st.month,
    st.closingDate || (st.month + '-11'),
    st.source || 'browser_local_pdf_unlock',
    st.pdfUnlockStatus || 'unlocked_verified',
    st.totalSpend ?? '',
    st.domesticSpend ?? '',
    st.foreignSpend ?? '',
    st.primaryCardSpend ?? '',
    st.supplementaryCardSpend ?? '',
    st.eligibleSpend ?? '',
    st.ineligibleSpend ?? '',
    st.foreignTxFee ?? '',
    st.annualFee ?? '',
    st.refundAmount ?? '',
    st.estimatedPointsFromLedger ?? '',
    st.prevPointsBalance ?? '待確認',
    st.newPointsEarned ?? '待確認',
    st.promoBonusPoints ?? 0,
    st.pointsAdjusted ?? 0,
    st.pointsRedeemedOut ?? 0,
    st.endingPointsBalance ?? '待確認',
    (st.oneOffLargeItems || []).map(x => x.merchant + ' NT$' + x.amount).join('; '),
    st.pdfFileId || '',
    st.contentHash || '',
    st.note || ('已於 ' + new Date().toISOString() + ' 透過本機安全解鎖更新')
  ];

  if (targetRow > 0) {
    sheet.getRange(targetRow, 1, 1, rowData.length).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);
  }

  // 若含有確認後的本期飛行積金總餘額，自動同步更新星展飛行積金帳戶
  if (typeof st.endingPointsBalance === 'number' && !isNaN(st.endingPointsBalance)) {
    const acctSheet = ss.getSheetByName('Mileage_Accounts');
    const aVals = acctSheet.getDataRange().getValues();
    for (let i = 1; i < aVals.length; i++) {
      if (aVals[i][0] === 'DBS-PTS') {
        acctSheet.getRange(i + 1, 5, 1, 3).setValues([[
          st.endingPointsBalance,
          '已依 ' + st.month + ' 帳單確認',
          st.endingPointsBalance
        ]]);
        break;
      }
    }
  }

  appendSyncLog_(ss, [
    new Date().toISOString(),
    st.source || 'browser_local_pdf_unlock',
    st.pdfFileId || '',
    st.month + ' 帳單',
    targetRow > 0 ? 'statement_updated' : 'statement_inserted',
    st.contentHash || '',
    '實際點數餘額：' + (st.endingPointsBalance ?? '未提供')
  ]);
  return { status: targetRow > 0 ? 'updated' : 'inserted', month: st.month };
}

function saveAccountsToSheet_(ss, accounts) {
  const sheet = ss.getSheetByName('Mileage_Accounts');
  const vals = sheet.getDataRange().getValues();
  const map = {
    'DBS-PTS': accounts.dbsPoints,
    'EVA-KIKI': accounts.evaPrimary,
    'EVA-BEAR': accounts.evaSpouse
  };
  for (let i = 1; i < vals.length; i++) {
    const obj = map[vals[i][0]];
    if (!obj) continue;
    const bal = typeof obj.balance === 'number' ? obj.balance : '';
    sheet.getRange(i + 1, 5, 1, 3).setValues([[
      bal,
      obj.confirmed ? '已確認 (' + (obj.lastUpdated || '').slice(0, 10) + ')' : '待確認',
      bal
    ]]);
  }
}

function buildSnapshot_(ss) {
  return {
    syncedAt: new Date().toISOString(),
    sheetId: CONFIG.DATABASE_SHEET_ID,
    statements: sheetToObjects_(ss.getSheetByName('Statements')),
    accounts: sheetToObjects_(ss.getSheetByName('Mileage_Accounts')),
    awardSeats: sheetToObjects_(ss.getSheetByName('Award_Seats')),
    ruleHistory: sheetToObjects_(ss.getSheetByName('Rule_History')),
    syncLogs: sheetToObjects_(ss.getSheetByName('Sync_Logs')).slice(-30),
    settings: readSettingsMap_(ss)
  };
}

function sheetToObjects_(sheet) {
  if (!sheet) return [];
  const vals = sheet.getDataRange().getValues();
  if (vals.length < 2) return [];
  const hdr = vals[0].map(String);
  return vals.slice(1).filter(r => r.some(c => String(c).trim() !== '')).map(r => {
    const o = {};
    hdr.forEach((h, i) => { o[h] = r[i]; });
    return o;
  });
}

function readSettingsMap_(ss) {
  const sheet = ss.getSheetByName('Settings');
  const vals = sheet ? sheet.getDataRange().getValues() : [];
  const map = {};
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0]) map[String(vals[i][0]).trim()] = vals[i][1];
  }
  return map;
}

function getKnownSyncFileIds_(ss) {
  const sheet = ss.getSheetByName('Sync_Logs');
  const set = new Set();
  if (!sheet) return set;
  sheet.getDataRange().getValues().slice(1).forEach(r => { if (r[2]) set.add(String(r[2]).trim()); });
  return set;
}

function getKnownSyncHashes_(ss) {
  const sheet = ss.getSheetByName('Sync_Logs');
  const set = new Set();
  if (!sheet) return set;
  sheet.getDataRange().getValues().slice(1).forEach(r => { if (r[5]) set.add(String(r[5]).trim()); });
  return set;
}

function appendSyncLog_(ss, row) {
  ss.getSheetByName('Sync_Logs').appendRow(row);
}

function verifyToken_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty('MILEAGE_API_TOKEN');
  return Boolean(expected && provided && provided === expected);
}

function sha256Hex_(bytes) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  return digest.map(b => ('0' + ((b < 0 ? b + 256 : b)).toString(16)).slice(-2)).join('');
}

function sendAlertEmail_(subject, body) {
  const me = Session.getEffectiveUser().getEmail();
  if (me) {
    MailApp.sendEmail({ to: me, subject: '[Kiki OS｜Mileage Optimizer] ' + subject, body: body });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
