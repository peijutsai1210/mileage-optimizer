/**
 * Mileage Optimizer — Luxury Editorial SVG Chart Library
 * Palette: Warm Ivory #F8F7F3, Deep Forest #17483C, Champagne Gold #C4A77D, Sage #A8B9AE, Charcoal #303633
 */

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function fmtK(n) {
  const num = Number(n) || 0;
  if (Math.abs(num) >= 10000) return `${(num / 10000).toFixed(1)}萬`;
  if (Math.abs(num) >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(Math.round(num));
}

export function renderProgressRing(pct = 0, centerTop = '0%', centerSub = '已達目標') {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 56;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return `
    <svg class="ring-svg" viewBox="0 0 140 140" role="img" aria-label="目標完成進度 ${clamped}%">
      <circle cx="70" cy="70" r="${r}" fill="none" stroke="rgba(248,247,243,0.22)" stroke-width="10"/>
      <circle cx="70" cy="70" r="${r}" fill="none" stroke="#C4A77D" stroke-width="10"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 70 70)"/>
      <text x="70" y="67" text-anchor="middle" fill="#F8F7F3" font-size="24" font-weight="600" font-family="var(--font-serif)">${esc(centerTop)}</text>
      <text x="70" y="88" text-anchor="middle" fill="rgba(248,247,243,0.78)" font-size="11">${esc(centerSub)}</text>
    </svg>
  `;
}

export function renderMonthlySpendBarChart(series = []) {
  if (!series.length) {
    return `<div class="chart-empty">尚無信用卡帳單歷史資料；匯入星展 PDF 或連結私人 Google Sheets 後即自動繪製每月消費結構圖。</div>`;
  }
  const items = series.slice(-13);
  const maxVal = Math.max(...items.map(d => Math.max(d.totalSpend, d.domesticSpend + d.foreignSpend)), 50000);
  const W = 720;
  const H = 250;
  const padL = 56;
  const padR = 18;
  const padT = 22;
  const padB = 42;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const step = chartW / items.length;
  const barW = Math.max(14, Math.min(34, step * 0.58));

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const y = padT + chartH * (1 - f);
    const val = Math.round(maxVal * f);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(48,54,51,0.09)" stroke-dasharray="${f === 0 ? '' : '3 3'}"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#68706C" font-size="10">${fmtK(val)}</text>
    `;
  }).join('');

  const bars = items.map((d, i) => {
    const cx = padL + step * i + step / 2;
    const x = cx - barW / 2;
    const domH = (d.domesticSpend / maxVal) * chartH;
    const fxH = (d.foreignSpend / maxVal) * chartH;
    const otherH = Math.max(0, ((d.totalSpend - d.domesticSpend - d.foreignSpend) / maxVal) * chartH);
    const yDom = padT + chartH - domH;
    const yFx = yDom - fxH;
    const yOther = yFx - otherH;
    const shortM = d.month.slice(2);
    const outlierDot = d.isOutlier
      ? `<circle cx="${cx.toFixed(1)}" cy="${Math.max(10, yOther - 8).toFixed(1)}" r="4" fill="#B86B4B"><title>含一次性大額消費或大額退款</title></circle>`
      : '';
    return `
      <g class="chart-bar-group">
        <title>${esc(d.month)}｜總正向消費 NT$${d.totalSpend.toLocaleString()}（國內 NT$${d.domesticSpend.toLocaleString()}／海外 NT$${d.foreignSpend.toLocaleString()}）${d.refundAmount < 0 ? `｜退款 NT$${d.refundAmount.toLocaleString()}` : ''}</title>
        <rect x="${x.toFixed(1)}" y="${yDom.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, domH).toFixed(1)}" rx="2" fill="#17483C"/>
        <rect x="${x.toFixed(1)}" y="${yFx.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, fxH).toFixed(1)}" rx="2" fill="#C4A77D"/>
        ${otherH > 1 ? `<rect x="${x.toFixed(1)}" y="${yOther.toFixed(1)}" width="${barW.toFixed(1)}" height="${otherH.toFixed(1)}" rx="2" fill="#A8B9AE"/>` : ''}
        ${outlierDot}
        <text x="${cx.toFixed(1)}" y="${H - 18}" text-anchor="middle" fill="#4B534F" font-size="10">${esc(shortM)}</text>
      </g>
    `;
  }).join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="每月星展信用卡消費長條圖">
        ${gridLines}
        ${bars}
      </svg>
      <div class="chart-legend">
        <span><i class="swatch" style="background:#17483C"></i>國內消費 (NT$18/點)</span>
        <span><i class="swatch" style="background:#C4A77D"></i>海外消費 (NT$15/點)</span>
        <span><i class="swatch" style="background:#A8B9AE"></i>年費／手續費</span>
        <span><i class="swatch dot" style="background:#B86B4B"></i>一次性大額支出／退款標記</span>
      </div>
    </div>
  `;
}

export function renderMonthlyPointsChart(series = []) {
  if (!series.length) {
    return `<div class="chart-empty">尚無月度點數資料。</div>`;
  }
  const items = series.slice(-13);
  const maxPts = Math.max(...items.map(d => Math.max(d.effectiveNewPts, d.normalizedPts)), 5000);
  const W = 720;
  const H = 235;
  const padL = 54;
  const padR = 20;
  const padT = 22;
  const padB = 38;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const step = chartW / Math.max(1, items.length - 1);

  const grid = [0, 0.5, 1].map(f => {
    const y = padT + chartH * (1 - f);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(48,54,51,0.09)" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#68706C" font-size="10">${fmtK(maxPts * f)}</text>
    `;
  }).join('');

  const ptsRaw = items.map((d, i) => {
    const x = items.length === 1 ? padL + chartW / 2 : padL + step * i;
    const y = padT + chartH - (d.effectiveNewPts / maxPts) * chartH;
    return { x, y, d };
  });

  const ptsNorm = items.map((d, i) => {
    const x = items.length === 1 ? padL + chartW / 2 : padL + step * i;
    const y = padT + chartH - (d.normalizedPts / maxPts) * chartH;
    return { x, y, d };
  });

  const lineRaw = ptsRaw.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const lineNorm = ptsNorm.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaRaw = `${lineRaw} L${ptsRaw[ptsRaw.length - 1].x.toFixed(1)},${(padT + chartH).toFixed(1)} L${ptsRaw[0].x.toFixed(1)},${(padT + chartH).toFixed(1)} Z`;

  const dots = ptsRaw.map(p => `
    <g>
      <title>${esc(p.d.month)}｜${p.d.isOfficialPoints ? '官方實際新增' : '帳本推算新增'}：${p.d.effectiveNewPts.toLocaleString()} 點（常態化：${p.d.normalizedPts.toLocaleString()} 點）</title>
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${p.d.isOfficialPoints ? '#17483C' : '#F8F7F3'}" stroke="#17483C" stroke-width="2"/>
      <text x="${p.x.toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="#4B534F" font-size="10">${esc(p.d.month.slice(2))}</text>
    </g>
  `).join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="每月新增飛行積金趨勢圖">
        ${grid}
        <path d="${areaRaw}" fill="rgba(23,72,60,0.08)"/>
        <path d="${lineRaw}" fill="none" stroke="#17483C" stroke-width="2.4"/>
        <path d="${lineNorm}" fill="none" stroke="#C4A77D" stroke-width="2" stroke-dasharray="5 4"/>
        ${dots}
      </svg>
      <div class="chart-legend">
        <span><i class="swatch" style="background:#17483C"></i>當月總新增積金（實心點＝官方確認，空心點＝帳本推算）</span>
        <span><i class="swatch dashed" style="border-color:#C4A77D"></i>剔除一次性大額支出後之常態積金</span>
      </div>
    </div>
  `;
}

export function renderForecast36mChart(forecast, historicalSeries = []) {
  const { conservative, base, optimistic } = forecast.scenarios;
  const target = forecast.targetMiles || 300000;
  const histSlice = historicalSeries.slice(-6);
  // 推回歷史累積曲線（以目前起始餘額倒推過去 6 個月，讓使用者看清「已確認歷史 vs 未來 36 個月預測」分界線）
  const histPoints = [];
  let backCum = forecast.startingMiles;
  for (let i = histSlice.length - 1; i >= 0; i--) {
    histPoints.unshift({ ym: histSlice[i].month, miles: Math.max(0, Math.round(backCum)), isActual: true });
    backCum -= histSlice[i].effectiveNewPts;
  }

  const allMonths = [
    ...histPoints.map(h => h.ym),
    ...base.timeline.map(t => t.ym),
  ];
  const histLen = histPoints.length;
  const totalCols = Math.max(2, allMonths.length);

  const maxY = Math.max(
    target * 1.15,
    optimistic.timeline[optimistic.timeline.length - 1]?.cumulativeMiles || target,
    350000
  );

  const W = 780;
  const H = 290;
  const padL = 62;
  const padR = 24;
  const padT = 26;
  const padB = 42;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const xAt = idx => padL + (idx / (totalCols - 1)) * chartW;
  const yAt = val => padT + chartH - (Math.min(val, maxY) / maxY) * chartH;

  // 背景區分「歷史區」與「未來 36 個月預測區」
  const splitX = histLen > 0 ? xAt(histLen - 1) : padL;

  const grid = [0, 100000, 200000, 300000, Math.round(maxY / 50000) * 50000].filter((v, i, a) => v <= maxY && a.indexOf(v) === i).map(v => {
    const y = yAt(v);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(48,54,51,0.08)" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#68706C" font-size="10">${fmtK(v)}</text>
    `;
  }).join('');

  const targetY = yAt(target);
  const startIdx = Math.max(0, histLen - 1);

  const buildPath = (timeline) => {
    const pts = [{ x: xAt(startIdx), y: yAt(forecast.startingMiles) }];
    timeline.forEach((t, i) => {
      pts.push({ x: xAt(histLen + i), y: yAt(t.cumulativeMiles) });
    });
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  };

  const histPath = histPoints.length >= 2
    ? histPoints.map((h, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(h.miles).toFixed(1)}`).join(' ')
    : '';

  const xLabels = allMonths
    .map((ym, i) => ({ ym, i }))
    .filter((_, i) => i === 0 || i === startIdx || (i - startIdx > 0 && (i - startIdx) % 6 === 0) || i === allMonths.length - 1)
    .map(it => `<text x="${xAt(it.i).toFixed(1)}" y="${H - 15}" text-anchor="middle" fill="#4B534F" font-size="10">${esc(it.ym.slice(2))}</text>`)
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="歷史累積與未來 36 個月三情境里程預測曲線">
        <rect x="${splitX.toFixed(1)}" y="${padT}" width="${Math.max(0, W - padR - splitX).toFixed(1)}" height="${chartH}" fill="rgba(196,167,125,0.07)"/>
        ${grid}
        <line x1="${splitX.toFixed(1)}" y1="${padT}" x2="${splitX.toFixed(1)}" y2="${padT + chartH}" stroke="rgba(23,72,60,0.35)" stroke-dasharray="4 4"/>
        <text x="${(splitX + 6).toFixed(1)}" y="${padT + 14}" fill="#17483C" font-size="10" font-weight="600">未來 36 個月預測區 →</text>
        ${histLen > 1 ? `<text x="${Math.max(padL + 6, splitX - 8).toFixed(1)}" y="${padT + 14}" text-anchor="end" fill="#5D6662" font-size="10">← 歷史實際／帳本</text>` : ''}

        <!-- Target 300k Line -->
        <line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${W - padR}" y2="${targetY.toFixed(1)}" stroke="#B86B4B" stroke-width="1.6" stroke-dasharray="6 4"/>
        <rect x="${W - padR - 148}" y="${(targetY - 19).toFixed(1)}" width="146" height="17" rx="3" fill="#B86B4B"/>
        <text x="${W - padR - 75}" y="${(targetY - 7).toFixed(1)}" text-anchor="middle" fill="#F8F7F3" font-size="10" font-weight="600">雙人門檻 ${target.toLocaleString()} 哩</text>

        ${histPath ? `<path d="${histPath}" fill="none" stroke="#303633" stroke-width="3"/>` : ''}
        <path d="${buildPath(conservative.timeline)}" fill="none" stroke="#7F9488" stroke-width="2" stroke-dasharray="6 4"/>
        <path d="${buildPath(base.timeline)}" fill="none" stroke="#17483C" stroke-width="3"/>
        <path d="${buildPath(optimistic.timeline)}" fill="none" stroke="#C4A77D" stroke-width="2.4" stroke-dasharray="3 3"/>

        <circle cx="${xAt(startIdx).toFixed(1)}" cy="${yAt(forecast.startingMiles).toFixed(1)}" r="5" fill="#17483C" stroke="#F8F7F3" stroke-width="2"/>
        ${xLabels}
      </svg>
      <div class="chart-legend">
        <span><i class="swatch" style="background:#303633"></i>歷史軌跡</span>
        <span><i class="swatch" style="background:#17483C"></i>Base Case 基準（達標：${esc(base.targetReachMonth || '—')}）</span>
        <span><i class="swatch dashed" style="border-color:#7F9488"></i>Conservative 保守（達標：${esc(conservative.targetReachMonth || '—')}）</span>
        <span><i class="swatch dashed" style="border-color:#C4A77D"></i>Optimistic 樂觀（達標：${esc(optimistic.targetReachMonth || '—')}）</span>
      </div>
    </div>
  `;
}

export function renderDonutRatio(title, labelA, pctA, labelB, pctB, colorA = '#17483C', colorB = '#C4A77D') {
  const r = 42;
  const c = 2 * Math.PI * r;
  const pA = Math.max(0, Math.min(100, Number(pctA) || 0));
  const lenA = (pA / 100) * c;
  return `
    <div class="donut-card">
      <div class="donut-title">${esc(title)}</div>
      <div class="donut-body">
        <svg viewBox="0 0 110 110" class="donut-svg">
          <circle cx="55" cy="55" r="${r}" fill="none" stroke="${colorB}" stroke-width="14"/>
          <circle cx="55" cy="55" r="${r}" fill="none" stroke="${colorA}" stroke-width="14"
            stroke-dasharray="${lenA.toFixed(1)} ${(c - lenA).toFixed(1)}" transform="rotate(-90 55 55)"/>
          <text x="55" y="59" text-anchor="middle" fill="#303633" font-size="14" font-weight="700">${pA.toFixed(0)}%</text>
        </svg>
        <div class="donut-stats">
          <div><i class="swatch" style="background:${colorA}"></i>${esc(labelA)}：<strong>${pA.toFixed(1)}%</strong></div>
          <div><i class="swatch" style="background:${colorB}"></i>${esc(labelB)}：<strong>${(Number(pctB) || 0).toFixed(1)}%</strong></div>
        </div>
      </div>
    </div>
  `;
}

export function renderRouteFeesComparisonChart(routes = []) {
  const valid = routes.filter(r => r.totalCashFees2P > 0 && !r.isFirstClass);
  const maxFee = Math.max(...valid.map(r => r.totalCashFees2P), 45000);
  return `
    <div class="hbar-list">
      ${valid.map(r => {
        const w = Math.max(8, Math.round((r.totalCashFees2P / maxFee) * 100));
        const isHighTax = r.destination === 'LHR' || r.category === 'STAR_ALLIANCE';
        const color = r.destination === 'LHR' ? '#B86B4B' : r.category === 'EVA_DIRECT' ? '#17483C' : r.category === 'EVA_ONE_STOP' ? '#3B6E5F' : '#C4A77D';
        return `
          <div class="hbar-row">
            <div class="hbar-label">
              <strong>${esc(r.destination)} ${esc(r.cityZh)}</strong>
              <small>${esc(r.categoryLabel)}・${(r.milesRoundTrip2P / 1000).toFixed(0)}k 哩</small>
            </div>
            <div class="hbar-track">
              <div class="hbar-fill" style="width:${w}%;background:${color}"></div>
            </div>
            <div class="hbar-val ${isHighTax ? 'text-warn' : ''}">NT$${r.totalCashFees2P.toLocaleString()}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
