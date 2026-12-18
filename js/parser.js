/**
 * Mileage Optimizer — DBS Statement Parser & Deduplication Engine
 *
 * 安全設計原則：
 * 1. 加密 PDF（CBGCC-DAILYSTMT.pdf）100% 於使用者瀏覽器本機記憶體中透過 PDF.js 解鎖解析。
 * 2. 密碼絕不寫入 localStorage、絕不傳送至任何伺服器或外部 AI 服務。
 * 3. 解析時絕不保存完整信用卡號（僅保留末四碼如 2635 / 7426）。
 * 4. 無法於原始文件辨識的欄位一律回傳 null（明確標示「未取得／待確認」），絕不虛構數字。
 */

const EXCLUDED_PATTERNS = [
  { regex: /年費/i, reason: '信用卡年費' },
  { regex: /國外交易手續費|國外手續費|FOREIGN.*FEE/i, reason: '國外交易手續費' },
  { regex: /(中華電信|台灣大哥大|遠傳電信股份有限公司)(?!.*加盟門市)/i, reason: '電信公用事業費' },
  { regex: /停車場|嘟嘟房|城市車旅|路邊停車|eTag|悠遊卡自動加值|一卡通自動加值/i, reason: '停車費／電子票證' },
  { regex: /全聯|PX\s*Pay|全支付|萊爾富|統一超商|全家便利|7-ELEVEN|OK超商/i, reason: '超商／全聯／小額支付平台' },
  { regex: /醫院|診所|醫指付|醫療/i, reason: '醫療院所費用' },
  { regex: /分期|輕鬆購|輕鬆分/i, reason: '分期交易' },
  { regex: /綜合所得稅|房屋稅|地價稅|牌照稅|監理|規費|罰款|罰鍰/i, reason: '稅費／政府規費' },
];

export function classifyMerchantExclusion(merchantName = '', subcat = '') {
  const txt = `${merchantName} ${subcat}`;
  for (const rule of EXCLUDED_PATTERNS) {
    if (rule.regex.test(txt)) {
      return { excluded: true, reason: rule.reason };
    }
  }
  return { excluded: false, reason: '' };
}

export async function sha256Hex(input) {
  let bytes;
  if (input instanceof Uint8Array) {
    bytes = input;
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else {
    bytes = new TextEncoder().encode(String(input ?? ''));
  }

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hex for restricted non-secure origins
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= bytes[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function parseNumberToken(str) {
  if (str === null || str === undefined || str === '') return null;
  const cleaned = String(str).replace(/[,NT$\s元點哩]/gi, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * 解析台灣星展銀行信用卡電子對帳單純文字（由瀏覽器 PDF.js 解鎖取得，或由使用者貼上文字）
 * 支援民國年（115/12/11）與西元年（2026/12/11）及 DBS 飛行積金彙總區塊格式。
 */
export function parseDbsStatementText(rawText, meta = {}) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const flat = text.replace(/\s+/g, ' ');
  const warnings = [];

  // 1. 偵測結帳日期與帳單月份（支援 2026/12/11、2026-12-11、115/12/11、115年12月11日）
  let closingDate = null;
  let month = meta.monthHint || null;

  const rocDateMatch = flat.match(/(?:結帳日|對帳單結帳日|帳單結帳日|Statement\s*Date)[^0-9]{0,16}(1\d{2})\s*[\/\-年]\s*(\d{1,2})\s*[\/\-月]\s*(\d{1,2})/i);
  const adDateMatch = flat.match(/(?:結帳日|對帳單結帳日|帳單結帳日|Statement\s*Date)[^0-9]{0,16}(20\d{2})\s*[\/\-年]\s*(\d{1,2})\s*[\/\-月]\s*(\d{1,2})/i);
  const ymMatch = flat.match(/(20\d{2})\s*[年\/\-]\s*(\d{1,2})\s*月(?:份)?(?:信用卡)?(?:電子)?(?:對)?帳單/);

  if (adDateMatch) {
    const y = Number(adDateMatch[1]);
    const m = String(Number(adDateMatch[2])).padStart(2, '0');
    const d = String(Number(adDateMatch[3])).padStart(2, '0');
    closingDate = `${y}-${m}-${d}`;
    month = `${y}-${m}`;
  } else if (rocDateMatch) {
    const y = Number(rocDateMatch[1]) + 1911;
    const m = String(Number(rocDateMatch[2])).padStart(2, '0');
    const d = String(Number(rocDateMatch[3])).padStart(2, '0');
    closingDate = `${y}-${m}-${d}`;
    month = `${y}-${m}`;
  } else if (ymMatch) {
    const y = Number(ymMatch[1]);
    const m = String(Number(ymMatch[2])).padStart(2, '0');
    month = `${y}-${m}`;
    closingDate = `${y}-${m}-11`;
    warnings.push('未直接偵測到完整結帳日，已依帳單月份推估結帳日為 11 日，請確認。');
  } else if (!month) {
    warnings.push('無法自動辨識帳單月份，請於匯入確認視窗手動選擇月份。');
  }

  // 2. 偵測星展飛行積金摘要欄位（絕不虛構未出現的欄位）
  const pickAfterLabel = (patterns) => {
    for (const pat of patterns) {
      const m = flat.match(pat);
      if (m && m[1] !== undefined) {
        const val = parseNumberToken(m[1]);
        if (val !== null) return Math.round(val);
      }
    }
    return null;
  };

  let prevPointsBalance = pickAfterLabel([
    /上期(?:飛行積金)?(?:點數)?(?:餘額|結餘)\s*[:：]?\s*(-?[\d,]+)/,
    /前期(?:飛行積金)?(?:餘額|結餘)\s*[:：]?\s*(-?[\d,]+)/,
    /Previous\s*(?:Balance|Points)\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  let newPointsEarned = pickAfterLabel([
    /本期(?:一般消費)?新增(?:飛行積金|點數)?\s*[:：]?\s*(-?[\d,]+)/,
    /一般消費新增(?:飛行積金|點數)\s*[:：]?\s*(-?[\d,]+)/,
    /Points\s*Earned\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  let promoBonusPoints = pickAfterLabel([
    /(?:活動贈送|活動加碼|專案贈送|紅利加贈)(?:飛行積金|點數)?\s*[:：]?\s*(-?[\d,]+)/,
    /Bonus\s*Points\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  let pointsAdjusted = pickAfterLabel([
    /(?:本期)?(?:退款|調整|扣除)(?:飛行積金|點數)?\s*[:：]?\s*(-?[\d,]+)/,
    /Adjustments?\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  let pointsRedeemedOut = pickAfterLabel([
    /(?:本期)?(?:已兌換|兌換|轉出)(?:飛行積金|點數)?\s*[:：]?\s*(-?[\d,]+)/,
    /Points\s*Redeemed\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  let endingPointsBalance = pickAfterLabel([
    /本期(?:飛行積金)?(?:總餘額|結餘|可用點數|累積餘額)\s*[:：]?\s*(-?[\d,]+)/,
    /飛行積金(?:總餘額|結餘|可用餘額)\s*[:：]?\s*(-?[\d,]+)/,
    /Ending\s*Balance\s*[:：]?\s*(-?[\d,]+)/i,
  ]);

  // 支援表格橫向排列：飛行積金 上期結餘 本期新增 調整/兌換 逾期 本期結餘 100,000 6,850 0 0 106,850
  const tableRowMatch = flat.match(
    /飛行積金[^\d\-]{0,60}(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)/
  );
  if (tableRowMatch && endingPointsBalance === null) {
    prevPointsBalance = prevPointsBalance ?? parseNumberToken(tableRowMatch[1]);
    newPointsEarned = newPointsEarned ?? parseNumberToken(tableRowMatch[2]);
    pointsAdjusted = pointsAdjusted ?? parseNumberToken(tableRowMatch[3]);
    endingPointsBalance = parseNumberToken(tableRowMatch[5]);
  }

  // 3. 偵測本期消費金額／帳單總額
  const totalSpendLabel = pickAfterLabel([
    /本期(?:新增)?消費(?:總額|合計|款項)\s*[:：]?\s*(?:NT\$|\$)?\s*(-?[\d,]+)/,
    /本期應繳(?:總金額|金額)\s*[:：]?\s*(?:NT\$|\$)?\s*(-?[\d,]+)/,
  ]);

  // 4. 逐行掃描交易明細（偵測正卡/附卡末四碼、外幣、國外交易手續費、大額一次性支出）
  const primaryLast4 = meta.primaryCardLast4 || '2635';
  const suppLast4 = meta.suppCardLast4 || '7426';
  let currentCard = null;
  let txPosSum = 0;
  let txRefundSum = 0;
  let domSum = 0;
  let fxSum = 0;
  let fxFeeSum = 0;
  let annualFeeSum = 0;
  let primarySum = 0;
  let suppSum = 0;
  let eligDom = 0;
  let eligFx = 0;
  let ineligSum = 0;
  let txCount = 0;
  const oneOffLargeItems = [];

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    // 偵測正/附卡區塊標題（絕不擷取或儲存完整 16 碼卡號）
    if (line.includes(primaryLast4) && /卡號|正卡|末四碼|\*{4}/.test(line)) {
      currentCard = primaryLast4;
    } else if (line.includes(suppLast4) && /卡號|附卡|末四碼|\*{4}/.test(line)) {
      currentCard = suppLast4;
    }

    // 匹配交易行：消費日(MM/DD 或 YYYY/MM/DD) 入帳日 商家名稱 ... 台幣金額
    const txMatch = line.match(/^(\d{2,4}[\/\-]\d{1,2}(?:[\/\-]\d{1,2})?)\s+(\d{2,4}[\/\-]\d{1,2}(?:[\/\-]\d{1,2})?)\s+(.+?)\s+(-?[\d,]+(?:\.\d{2})?)$/);
    if (!txMatch) continue;

    const merchant = txMatch[3].trim();
    const amt = parseNumberToken(txMatch[4]);
    if (amt === null) continue;
    if (/上期應繳|前期繳款|自動扣繳|感謝您的繳款/.test(merchant)) continue;

    txCount++;
    const isFxFee = /國外交易手續費|國外手續費/i.test(merchant);
    const isAnnual = /信用卡年費|正卡年費/i.test(merchant);
    const isFx = !isFxFee && /\b(JPY|USD|EUR|GBP|CHF|KRW|HKD|SGD|THB|AUD)\b/i.test(merchant);
    const excl = classifyMerchantExclusion(merchant);

    if (amt >= 0) {
      txPosSum += amt;
      if (isAnnual) annualFeeSum += amt;
      else if (isFxFee) fxFeeSum += amt;
      else if (isFx) fxSum += amt;
      else domSum += amt;

      if (excl.excluded) ineligSum += amt;
      else if (isFx) eligFx += amt;
      else eligDom += amt;

      if (amt >= 30000 && !isAnnual) {
        oneOffLargeItems.push({ merchant: merchant.slice(0, 32), amount: Math.round(amt) });
      }
    } else {
      txRefundSum += amt;
    }

    if (currentCard === primaryLast4) primarySum += amt;
    else if (currentCard === suppLast4) suppSum += amt;
  }

  const totalSpend = txCount > 0 ? Math.round(txPosSum) : totalSpendLabel;
  const domesticSpend = txCount > 0 ? Math.round(domSum) : null;
  const foreignSpend = txCount > 0 ? Math.round(fxSum) : null;
  const primaryCardSpend = txCount > 0 && primarySum !== 0 ? Math.round(primarySum) : null;
  const supplementaryCardSpend = txCount > 0 && suppSum !== 0 ? Math.round(suppSum) : null;
  const eligibleSpend = txCount > 0 ? Math.round(eligDom + eligFx) : null;
  const ineligibleSpend = txCount > 0 ? Math.round(ineligSum) : null;
  const estimatedPointsFromLedger = txCount > 0
    ? Math.round(eligDom / (meta.domesticRateTwd || 18)) + Math.round(eligFx / (meta.foreignRateTwd || 15))
    : null;

  if (endingPointsBalance === null) {
    warnings.push('未能從 PDF 文字自動擷取「本期飛行積金總餘額」，系統維持「未取得／待確認」，您可在預覽視窗手動補填後儲存。');
  }

  return {
    month: month || '',
    closingDate: closingDate || (month ? `${month}-11` : null),
    source: meta.source || 'browser_local_pdf_unlock',
    pdfUnlockStatus: endingPointsBalance !== null ? 'unlocked_verified' : 'unlocked_partial_fields',
    pdfFileId: meta.pdfFileId || '',
    fileName: meta.fileName || '',
    contentHash: meta.contentHash || '',
    totalSpend,
    domesticSpend,
    foreignSpend,
    primaryCardSpend,
    supplementaryCardSpend,
    eligibleSpend,
    ineligibleSpend,
    foreignTxFee: txCount > 0 ? Math.round(fxFeeSum) : null,
    annualFee: txCount > 0 ? Math.round(annualFeeSum) : null,
    refundAmount: txCount > 0 ? Math.round(txRefundSum) : null,
    netSpend: totalSpend !== null ? Math.round(totalSpend + (txRefundSum || 0)) : null,
    estimatedPointsFromLedger,
    prevPointsBalance,
    newPointsEarned,
    promoBonusPoints,
    pointsAdjusted,
    pointsRedeemedOut,
    endingPointsBalance,
    oneOffLargeItems,
    isOneOffOutlier: Boolean(
      oneOffLargeItems.some(i => i.amount >= 80000) || (txRefundSum && txRefundSum <= -100000)
    ),
    parsedTransactionCount: txCount,
    warnings,
    revisions: [],
  };
}

/**
 * 解析 Google Sheets「01_帳本」匯出的 CSV 交易檔（相容 2025-12~2026-07 與 2026-08~2026-12 兩種欄位結構）
 */
export function parseDbsLedgerCsv(csvText, meta = {}) {
  const rows = parseCsvMatrix(csvText);
  if (rows.length < 2) {
    throw new Error('CSV 內容不足，無法辨識星展帳本欄位');
  }
  const hdr = rows[0].map(c => c.trim());
  const col = (...names) => {
    for (const n of names) {
      const i = hdr.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const idxId = col('交易ID');
  const idxName = col('名稱', '商家名稱');
  const idxCur = col('原幣');
  const idxAmt = col('交易總額台幣', '台幣金額');
  const idxNote = col('備註');
  const idxCard = col('卡號末四碼');
  const idxSubcat = col('子分類');
  const idxSrc = col('來源');

  if (idxAmt === -1 || idxName === -1) {
    throw new Error('找不到星展帳本必要欄位（名稱／商家名稱 與 交易總額台幣／台幣金額）');
  }

  let detectedMonth = meta.monthHint || '';
  let pos = 0, ref = 0, dom = 0, fx = 0, fxFee = 0, annFee = 0, c2635 = 0, c7426 = 0;
  let eligDom = 0, eligFx = 0, inelig = 0, cnt = 0;
  const oneOffLargeItems = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const txid = idxId !== -1 ? (r[idxId] || '').trim() : '';
    if (txid && /^(合計|總計)$/.test(txid)) continue;
    if (!detectedMonth && txid) {
      const m1 = txid.match(/DBS-(\d{4})(\d{2})-/);
      const m2 = txid.match(/^(\d{4}-\d{2})-/);
      if (m1) detectedMonth = `${m1[1]}-${m1[2]}`;
      else if (m2) detectedMonth = m2[1];
    }
    if (!detectedMonth && idxSrc !== -1 && r[idxSrc]) {
      const ms = r[idxSrc].match(/(20\d{2})年(\d{1,2})月/);
      if (ms) detectedMonth = `${ms[1]}-${String(Number(ms[2])).padStart(2, '0')}`;
    }

    const amt = parseNumberToken(r[idxAmt]);
    if (amt === null) continue;
    cnt++;

    const name = (r[idxName] || '').trim();
    const cur = (idxCur !== -1 ? r[idxCur] : 'TWD').trim() || 'TWD';
    const note = `${idxNote !== -1 ? r[idxNote] || '' : ''} ${idxCard !== -1 ? r[idxCard] || '' : ''}`;
    const subcat = idxSubcat !== -1 ? (r[idxSubcat] || '') : '';
    const isFxFee = /國外交易手續費|國外手續費/.test(name);
    const isAnn = /年費/.test(name);
    const isFx = cur !== 'TWD' && !isFxFee;
    const excl = classifyMerchantExclusion(name, subcat);

    if (amt >= 0) {
      pos += amt;
      if (isAnn) annFee += amt;
      else if (isFxFee) fxFee += amt;
      else if (isFx) fx += amt;
      else dom += amt;

      if (excl.excluded) inelig += amt;
      else if (isFx) eligFx += amt;
      else eligDom += amt;

      if (amt >= 30000 && !isAnn) {
        oneOffLargeItems.push({ merchant: name.slice(0, 32), amount: Math.round(amt) });
      }
    } else {
      ref += amt;
    }

    if (note.includes(meta.primaryCardLast4 || '2635')) c2635 += amt;
    else if (note.includes(meta.suppCardLast4 || '7426')) c7426 += amt;
  }

  const domRate = meta.domesticRateTwd || 18;
  const fxRate = meta.foreignRateTwd || 15;

  return {
    month: detectedMonth || meta.monthHint || '',
    closingDate: detectedMonth ? `${detectedMonth}-11` : null,
    source: 'csv_ledger_import',
    pdfUnlockStatus: 'ledger_only_points_unverified',
    pdfFileId: '',
    fileName: meta.fileName || '',
    contentHash: meta.contentHash || '',
    totalSpend: Math.round(pos),
    domesticSpend: Math.round(dom),
    foreignSpend: Math.round(fx),
    primaryCardSpend: Math.round(c2635),
    supplementaryCardSpend: Math.round(c7426),
    eligibleSpend: Math.round(eligDom + eligFx),
    ineligibleSpend: Math.round(inelig),
    foreignTxFee: Math.round(fxFee),
    annualFee: Math.round(annFee),
    refundAmount: Math.round(ref),
    netSpend: Math.round(pos + ref),
    estimatedPointsFromLedger: Math.round(eligDom / domRate) + Math.round(eligFx / fxRate),
    prevPointsBalance: null,
    newPointsEarned: null,
    promoBonusPoints: null,
    pointsAdjusted: null,
    pointsRedeemedOut: null,
    endingPointsBalance: null,
    oneOffLargeItems,
    isOneOffOutlier: Boolean(oneOffLargeItems.some(i => i.amount >= 80000) || ref <= -100000),
    parsedTransactionCount: cnt,
    warnings: ['此為消費帳本 CSV 匯入，僅含交易與推算點數；官方實際飛行積金餘額維持「未取得／待確認」。'],
    revisions: [],
  };
}

function parseCsvMatrix(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some(c => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

/**
 * 瀏覽器端 100% 本機解鎖並解析加密 PDF（使用 PDF.js，密碼僅留存於函式呼叫記憶體）
 */
export async function unlockAndParsePdfFile(file, password = '', meta = {}) {
  const arrayBuffer = await file.arrayBuffer();
  const contentHash = (await sha256Hex(arrayBuffer)).slice(0, 16);

  const pdfjs = globalThis.pdfjsLib;
  if (!pdfjs) {
    throw new Error('PDF.js 尚未載入完成，請確認網路連線或稍後再試（仍可使用手動帳單輸入）。');
  }

  let pdfDoc;
  try {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      password: password || undefined,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    if (err && (err.name === 'PasswordException' || /password/i.test(err.message || ''))) {
      const code = err.code === 2 ? 'WRONG_PASSWORD' : 'NEED_PASSWORD';
      const e = new Error(code === 'WRONG_PASSWORD' ? 'PDF 密碼錯誤，請重新輸入（密碼不會被儲存或上傳）' : '此星展 PDF 帳單受密碼保護，請輸入解鎖密碼（僅於本機瀏覽器解密）');
      e.code = code;
      throw e;
    }
    throw err;
  }

  const pageTexts = [];
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    // 依 Y 座標群組還原行結構
    const lineBuckets = new Map();
    for (const item of tc.items) {
      if (!item.str || !item.str.trim()) continue;
      const yKey = Math.round((item.transform?.[5] || 0) / 3) * 3;
      if (!lineBuckets.has(yKey)) lineBuckets.set(yKey, []);
      lineBuckets.get(yKey).push({ x: item.transform?.[4] || 0, str: item.str });
    }
    const sortedYs = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const lineStr = lineBuckets
        .get(y)
        .sort((a, b) => a.x - b.x)
        .map(it => it.str)
        .join(' ');
      pageTexts.push(lineStr);
    }
  }

  // 主動釋放 PDF 物件參考
  await pdfDoc.destroy();

  return parseDbsStatementText(pageTexts.join('\n'), {
    ...meta,
    fileName: file.name,
    contentHash,
    source: 'browser_local_pdf_unlock',
  });
}

/**
 * 帳單寫入與去重（依 contentHash、pdfFileId 與 month 防止重複匯入，並保留修正紀錄 revisions）
 */
export function upsertStatementWithDedup(existingStatements = [], incoming, reason = 'statement_import') {
  const list = existingStatements.map(s => ({ ...s, revisions: [...(s.revisions || [])] }));

  // 1. 檢查內容雜湊完全重複（同月份且完全一致則略過）
  if (incoming.contentHash) {
    const exactDup = list.find(
      s => s.contentHash && s.contentHash === incoming.contentHash && s.month === incoming.month
    );
    if (exactDup && exactDup.endingPointsBalance === incoming.endingPointsBalance && exactDup.newPointsEarned === incoming.newPointsEarned) {
      return { statements: list, status: 'duplicate_skipped', statement: exactDup };
    }
  }

  // 2. 同月份合併（保留舊版快照到 revisions，新解鎖的官方欄位覆蓋待確認欄位）
  const idx = list.findIndex(s => s.month === incoming.month);
  if (idx !== -1) {
    const prev = list[idx];
    const snapshot = {
      archivedAt: new Date().toISOString(),
      reason,
      prevEndingPointsBalance: prev.endingPointsBalance,
      prevNewPointsEarned: prev.newPointsEarned,
      prevTotalSpend: prev.totalSpend,
      prevSource: prev.source,
    };

    const merged = {
      ...prev,
      ...Object.fromEntries(
        Object.entries(incoming).filter(([, v]) => v !== null && v !== undefined && v !== '')
      ),
      oneOffLargeItems: (incoming.oneOffLargeItems && incoming.oneOffLargeItems.length > 0)
        ? incoming.oneOffLargeItems
        : (prev.oneOffLargeItems || []),
      revisions: [...(prev.revisions || []), snapshot],
    };
    list[idx] = merged;
    list.sort((a, b) => a.month.localeCompare(b.month));
    return { statements: list, status: 'updated_with_revision', statement: merged };
  }

  // 3. 新增月份帳單
  const created = {
    ...incoming,
    revisions: incoming.revisions || [],
  };
  list.push(created);
  list.sort((a, b) => a.month.localeCompare(b.month));
  return { statements: list, status: 'inserted', statement: created };
}
