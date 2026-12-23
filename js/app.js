/* ============================================================
   app.js — 周易摇卦交互逻辑
   ============================================================ */

// ── DOM 引用 ──
const tossArea = document.getElementById('tossArea');
const hexSection = document.getElementById('hexSection');
const origLines = document.getElementById('origLines');
const origName = document.getElementById('origName');
const origNameSub = document.getElementById('origNameSub');
const origDesc = document.getElementById('origDesc');
const changeLines = document.getElementById('changeLines');
const changeName = document.getElementById('changeName');
const changeNameSub = document.getElementById('changeNameSub');
const changeDesc = document.getElementById('changeDesc');
const reading = document.getElementById('reading');
const readingText = document.getElementById('readingText');
const castBtn = document.getElementById('castBtn');
const saveBtn = document.getElementById('saveBtn');
const historyBtn = document.getElementById('historyBtn');
const historyPanel = document.getElementById('historyPanel');
const historyList = document.getElementById('historyList');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const detailModal = document.getElementById('detailModal');
const modalClose = document.getElementById('modalClose');
const modalTitle = document.getElementById('modalTitle');
const modalSubtitle = document.getElementById('modalSubtitle');
const modalBody = document.getElementById('modalBody');
const actionBar = document.getElementById('actionBar');

let isAnimating = false;
let lastResult = null;

// ── 动画开关（用户偏好，localStorage 记忆，默认开） ──
const ANIM_KEY = 'yijingAnimEnabled';
let animEnabled = localStorage.getItem(ANIM_KEY) !== '0';

function applyAnimPreference() {
  document.body.classList.toggle('no-anim', !animEnabled);
  const tgl = document.getElementById('animToggle');
  if (tgl) {
    tgl.classList.toggle('on', animEnabled);
    tgl.setAttribute('aria-checked', String(animEnabled));
    tgl.querySelector('.tgl-label').textContent = animEnabled ? '动画 开' : '动画 关';
  }
}

function toggleAnim() {
  animEnabled = !animEnabled;
  localStorage.setItem(ANIM_KEY, animEnabled ? '1' : '0');
  applyAnimPreference();
  document.dispatchEvent(new CustomEvent('animchange', { detail: { enabled: animEnabled } }));
}

applyAnimPreference();

// ── 工具函数 ──

/** 掷三枚铜钱，0=字(阴/2分), 1=花(阳/3分) */
function tossThree() {
  return [
    Math.random() < 0.5 ? 0 : 1,
    Math.random() < 0.5 ? 0 : 1,
    Math.random() < 0.5 ? 0 : 1
  ];
}

/** 计算一爻结果 */
function judge(coins) {
  const sum = coins.reduce((a,b)=>a+b, 0); // 0-3
  // 字=0(2分), 花=1(3分) → 6-9
  const score = coins.map(c=>c===0?2:3).reduce((a,b)=>a+b, 0);
  const isMoving = (score===6 || score===9);
  // 阴=1, 阳=0（符合传统六爻流派）
  const value = (score===6||score===8) ? 1 : 0;
  const label = score===6 ? '老阴' : score===7 ? '少阳' : score===8 ? '少阴' : '老阳';
  const sub = score===6 ? '__ 变阳' : score===7 ? '--' : score===8 ? '__' : '-- 变阴';
  return { coins, score, value, moving: isMoving, label, sub };
}

/** 从爻位查卦（bits[0]=初爻=bit0, 用 VALUE_TO_IDX 查表还原为文王序idx） */
function lookup(bits) {
  const lowerVal = bits.slice(0,3).reduce((acc,b,i)=>acc+(b<<i), 0);
  const upperVal = bits.slice(3,6).reduce((acc,b,i)=>acc+(b<<i), 0);
  const lower = VALUE_TO_IDX[lowerVal];
  const upper = VALUE_TO_IDX[upperVal];
  const data = (HEX[upper] && HEX[upper][lower]) ? HEX[upper][lower] : null;
  return { upper, lower, data };
}

/** 全名：天火同人 / 乾为天 */
function getFullName(upper, lower) {
  const up = T_NATURE[upper];
  const lo = T_NATURE[lower];
  const data = HEX[upper]?.[lower];
  if (!data) return '未知';
  const n = data.name;
  if (upper === lower) return `${up}为${n}`;
  return `${up}${lo}${n}`;
}

/** 五行颜色 */
function getElementColor(nature) {
  const map = { '天':'#d4a843','泽':'#5b9bd5','火':'#e74c3c','雷':'#27ae60',
    '风':'#1abc9c','水':'#3498db','山':'#8b7355','地':'#b8956a' };
  return map[nature] || '#7a7466';
}

// ── 纳甲排盘 ──

/** 八卦三爻 [初爻, 二爻, 三爻]，阴=1阳=0（标准文王序：乾☰=000 兑☱=001 离☲=010 震☳=011 巽☴=100 坎☵=101 艮☶=110 坤☷=111） */
const TRIGRAM_BITS_TABLE = [
  [0,0,0], // 乾 ☰
  [0,0,1], // 兑 ☱（上爻阴）
  [0,1,0], // 离 ☲（中爻阴）
  [0,1,1], // 震 ☳（上二爻阴）
  [1,0,0], // 巽 ☴（初爻阴）
  [1,0,1], // 坎 ☵（初、上爻阴）
  [1,1,0], // 艮 ☶（初二爻阴）
  [1,1,1], // 坤 ☷
];
/** 二进制值(初爻=bit0) -> 文王序idx 的查表：value = b0*1 + b1*2 + b2*4（阴=1阳=0） */
const VALUE_TO_IDX = [0,4,2,6,1,5,3,7]; // value 0->乾0, 1->巽4, 2->离2, 3->艮6, 4->兑1, 5->坎5, 6->震3, 7->坤7

function trigramBits(idx) {
  return TRIGRAM_BITS_TABLE[idx];
}

/** 五行生克定六亲，返回 LIUQIN_NAMES 索引 */
function getLiuQin(selfWx, otherWx) {
  const SHENG = {0:2, 2:1, 1:3, 3:4, 4:0}; // 金生水→木→火→土→金
  const KE    = {0:1, 1:4, 4:2, 2:3, 3:0}; // 金克木→土→水→火→金
  if (selfWx === otherWx) return 1; // 兄弟
  if (SHENG[otherWx] === selfWx) return 0; // 父母（生我）
  if (SHENG[selfWx] === otherWx) return 4; // 子孙（我生）
  if (KE[otherWx] === selfWx) return 2; // 官鬼（克我）
  if (KE[selfWx] === otherWx) return 3; // 妻财（我克）
  return 1;
}

/** 纳甲排盘计算 */
function computeNayja(upper, lower) {
  const lb = trigramBits(lower), ub = trigramBits(upper);
  const lines = [lb[0], lb[1], lb[2], ub[0], ub[1], ub[2]];
  const not = x => 1 - x;

  for (let p = 0; p < 8; p++) {
    const t = trigramBits(p);
    const patterns = [
      {type:'八纯', t:[t[0],t[1],t[2],t[0],t[1],t[2]], shi:5, ying:2},
      {type:'一世', t:[not(t[0]),t[1],t[2],t[0],t[1],t[2]], shi:0, ying:3},
      {type:'二世', t:[not(t[0]),not(t[1]),t[2],t[0],t[1],t[2]], shi:1, ying:4},
      {type:'三世', t:[not(t[0]),not(t[1]),not(t[2]),t[0],t[1],t[2]], shi:2, ying:5},
      {type:'四世', t:[not(t[0]),not(t[1]),not(t[2]),not(t[0]),t[1],t[2]], shi:3, ying:0},
      {type:'五世', t:[not(t[0]),not(t[1]),not(t[2]),not(t[0]),not(t[1]),t[2]], shi:4, ying:1},
      {type:'游魂', t:[not(t[0]),not(t[1]),not(t[2]),t[0],not(t[1]),t[2]], shi:3, ying:0},
      {type:'归魂', t:[t[0],t[1],t[2],t[0],not(t[1]),t[2]], shi:2, ying:5},
    ];
    for (const pat of patterns) {
      if (pat.t.every((v,i) => v === lines[i])) {
        const dizhi = [...NAJIA_INNER[lower], ...NAJIA_OUTER[upper]];
        const wxMap = {'金':0,'木':1,'水':2,'火':3,'土':4};
        const selfWx = wxMap[T_WUXING[p]];
        const liuqin = dizhi.map(d => getLiuQin(selfWx, DIZHI_WUXING[d]));
        return {
          palace: p, palaceName: T_NAME[p], palaceIcon: T_ICON[p],
          palaceElement: T_WUXING[p], type: pat.type,
          shi: pat.shi, ying: pat.ying, dizhi, liuqin
        };
      }
    }
  }
  return null;
}

/** 分字配色 HTML */
function coloredNameHTML(name, upper, lower) {
  const up = T_NATURE[upper];
  const lo = T_NATURE[lower];
  const n = name;
  if (upper === lower) {
    return `<span style="color:${getElementColor(up)}">${up}</span><span>为</span><span style="color:${getElementColor(up)}">${n}</span>`;
  }
  return `<span style="color:${getElementColor(up)}">${up}</span><span style="color:${getElementColor(lo)}">${lo}</span><span style="color:${getElementColor(up)}">${n}</span>`;
}

/** 渲染卦爻（DOM 从上到下 = 上爻→初爻；动画按爻位自下而上逐爻点亮） */
function renderHexagramColored(container, bits, moving, upper, lower, animate = false) {
  container.innerHTML = '';
  const up = T_NATURE[upper];
  const lo = T_NATURE[lower];
  // DOM 顺序：i 从 5（上爻）到 0（初爻），flex 纵向排列即视觉从上到下
  for (let i = bits.length - 1; i >= 0; i--) {
    const div = document.createElement('div');
    // 阴=1, 阳=0
    div.className = 'line ' + (bits[i] === 0 ? 'yang' : 'yin');
    if (moving[i]) div.classList.add('moving');
    if (animate) div.classList.add('draw-in');
    const color = i >= 3 ? getElementColor(up) : getElementColor(lo);
    if (bits[i] === 0) {
      div.style.background = color;
    } else {
      // 阴爻的两段横杠颜色也用卦色，与阳爻一致
      div.style.setProperty('--line-yin', color);
    }
    // 动画延迟：初爻(i=0)先亮，依次到上爻(i=5)，每爻间隔 180ms
    if (animate) {
      const delay = i * 180; // i=0 → 0ms, i=5 → 900ms
      div.style.animationDelay = delay + 'ms';
    }
    container.appendChild(div);
  }
}

/** 设置卦名区 */
function setHexagramInfo(nameEl, subEl, descEl, data, upper, lower) {
  if (!data) {
    nameEl.innerHTML = '未知';
    subEl.textContent = '';
    descEl.textContent = '';
    return;
  }
  nameEl.innerHTML = coloredNameHTML(data.name, upper, lower);
  subEl.textContent = T_ICON[upper] + ' ' + T_NAME[upper] + '上' + T_NAME[lower] + '下 ' + T_ICON[lower];
  descEl.textContent = data.desc;
}

// ── 详情弹窗 ──

function showDetail(data, upper, lower) {
  if (!data) return;
  modalTitle.innerHTML = coloredNameHTML(data.name, upper, lower);
  modalSubtitle.textContent = T_ICON[upper] + ' ' + T_NAME[upper] + '上' + T_NAME[lower] + '下 ' + T_ICON[lower];
  const detail = data.detail || data.desc;
  const lines = data.lines;
  let html = '';
  if (detail) {
    // 如果包含 \n 则分段
    const parts = detail.split('\n');
    parts.forEach(p => {
      if (p.startsWith('【')) {
        const m = p.match(/【(.+?)】\s*(.*)/);
        if (m) {
          html += `<div class="modal-section"><h5>${m[1]}</h5><p>${m[2]}</p></div>`;
        } else {
          html += `<p>${p}</p>`;
        }
      } else {
        html += `<p>${p}</p>`;
      }
    });
  }
  if (lines && lines.length) {
    html += `<div class="modal-section"><h5>䷁ 爻辞</h5><p>${lines.join('\n')}</p></div>`;
  }
  modalBody.innerHTML = html;
  detailModal.classList.add('show');
}

function hideModal() {
  detailModal.classList.remove('show');
}

// ── 高岛易断弹窗 ──

function showTakashima(upper, lower, movingBits) {
  const data = TAKASHIMA[upper]?.[lower];
  if (!data) {
    // 没有高岛数据时降级
    modalTitle.innerHTML = coloredNameHTML(HEX[upper]?.[lower]?.name || '未知', upper, lower);
    modalSubtitle.textContent = '高岛易断 · 暂无对应断辞';
    modalBody.innerHTML = '<p style="color:#7a7466">该卦高岛易断数据尚缺。</p>';
    detailModal.classList.add('show');
    return;
  }
  const hexName = HEX[upper]?.[lower]?.name || '未知';
  modalTitle.innerHTML = coloredNameHTML(hexName, upper, lower);
  modalSubtitle.innerHTML = '<span class="emoji">📜</span> 高岛易断 · <span style="color:#a89f8d">高岛嘉右卫门</span>';

  let html = `<div class="modal-section"><h5>断辞</h5><p>${data.judgment}</p></div>`;

  // 动爻解读
  const movingPositions = [];
  movingBits.forEach((m,i) => { if (m) movingPositions.push(i); });

  if (movingPositions.length > 0) {
    html += `<div class="modal-section"><h5><span class="emoji">⚡</span> 动爻断（${movingPositions.map(i => POS_NAMES[i]).join('、')}）</h5>`;
    movingPositions.forEach(i => {
      if (data.lines && data.lines[i]) {
        html += `<p style="margin-bottom:.4rem">${data.lines[i]}</p>`;
      }
    });
    html += `</div>`;
  } else if (data.still) {
    // 六爻全静
    html += `<div class="modal-section"><h5><span class="emoji">⚖</span> 六爻皆静</h5><p>${data.still}</p></div>`;
  } else if (data.lines) {
    // 没有静爻专文，给一个总体提示
    html += `<div class="modal-section"><h5><span class="emoji">⚖</span> 六爻皆静</h5><p>此卦无动爻，宜以卦辞断之。守正而行，可获平安。</p></div>`;
  }

  html += `<div class="modal-section" style="border-top:1px solid rgba(255,255,255,.04);padding-top:.8rem">
    <p style="font-size:.75rem;color:#4d4840;line-height:1.6">
      《高岛易断》为日本明治时期易学家高岛嘉右卫门（1832-1914）所著，
      以"高岛流"断卦法闻名于世。其法重动爻、察时势、通经义，本书断辞节选自其核心要义。
    </p>
  </div>`;

  modalBody.innerHTML = html;
  detailModal.classList.add('show');
}

// ── 纳甲排盘弹窗 ──

function showNayja(upper, lower) {
  const nayja = computeNayja(upper, lower);
  const hexData = HEX[upper]?.[lower];
  if (!nayja || !hexData) {
    modalTitle.textContent = '纳甲排盘';
    modalSubtitle.textContent = '无法排盘';
    modalBody.innerHTML = '<p style="color:#7a7466">缺少排盘数据</p>';
    detailModal.classList.add('show');
    return;
  }

  modalTitle.innerHTML = coloredNameHTML(hexData.name, upper, lower);
  modalSubtitle.innerHTML = `<span class="emoji">🔮</span> 纳甲排盘 · ${nayja.palaceIcon}${nayja.palaceName}宫（${nayja.palaceElement}）· ${nayja.type}卦`;

  // 占卜时间 + 八字
  let baziHtml = '';
  if (lastResult && lastResult.castBazi) {
    const t = lastResult.castTime || '';
    const b = formatBaziCompact(lastResult.castBazi);
    baziHtml = `<div class="nayja-bazi"><span class="nayja-time"><span class="emoji">⏱</span> ${t}</span><span class="nayja-bazi-line">起卦时间八字：<strong>${b}</strong></span></div>`;
  }

  const lb = trigramBits(lower), ub = trigramBits(upper);
  const lineBits = [lb[0], lb[1], lb[2], ub[0], ub[1], ub[2]];

  let html = baziHtml;
  html += `<div class="nayja-table-wrap"><table class="nayja-table">
    <tr><th>爻位</th><th>爻</th><th>地支</th><th>五行</th><th>六亲</th></tr>`;

  for (let i = 5; i >= 0; i--) {
    const pos = POS_NAMES[i];
    // 阴=1, 阳=0
    const yang = lineBits[i] === 0;
    const lineHTML = yang ? '<span style="color:#d4a843">─────</span>' : '<span style="color:#6b6b9a">── ──</span>';
    const dz = DIZHI[nayja.dizhi[i]];
    const wx = WUXING_NAMES[DIZHI_WUXING[nayja.dizhi[i]]];
    const wxColor = ['#d4a843','#27ae60','#3498db','#e74c3c','#8b7355'][DIZHI_WUXING[nayja.dizhi[i]]];
    const lqIdx = nayja.liuqin[i];
    const lq = LIUQIN_NAMES[lqIdx];
    const lqColor = LIUQIN_COLORS[lqIdx];

    let mark = '';
    if (i === nayja.shi) mark = ' <span class="nayja-shi">[世]</span>';
    if (i === nayja.ying) mark = ' <span class="nayja-ying">[应]</span>';

    html += `<tr>
      <td class="nayja-pos">${pos}${mark}</td>
      <td>${lineHTML}</td>
      <td class="nayja-dz">${dz}</td>
      <td class="nayja-wx" style="color:${wxColor}">${wx}</td>
      <td class="nayja-lq" style="color:${lqColor}">${lq}</td>
    </tr>`;
  }

  html += `</table></div>`;

  html += `<div class="modal-section" style="margin-top:.8rem">
    <p style="font-size:.9rem;color:#7a7466;line-height:1.8">
      此卦入 <b style="color:#f0c75e">${nayja.palaceName}宫</b>（五行${nayja.palaceElement}），为<b style="color:#f0c75e">${nayja.type}卦</b>。
      世爻在 <b style="color:#d4a843">${POS_NAMES[nayja.shi]}</b>（代表问卦者），
      应爻在 <b style="color:#7ab8a0">${POS_NAMES[nayja.ying]}</b>（代表对方/所问之事）。
    </p>
  </div>

  <!-- 纳甲入门说明 -->
  <details style="margin-top:1rem;background:rgba(255,255,255,.02);border-radius:3px;padding:.6rem 1rem;cursor:pointer">
    <summary style="font-size:.82rem;color:#a89f8d;font-weight:600"><span class="emoji">📘</span> 怎么看纳甲排盘？</summary>
    <div style="font-size:.9rem;color:#7a7466;line-height:1.8;margin-top:.5rem">
      <p><b style="color:#d4a843">┃ 地支</b> 每爻配一个地支（子丑寅卯…），由卦所属的宫位和爻位决定。</p>
      <p><b style="color:#d4a843">┃ 五行</b> 地支各自对应五行（金木水火土），决定爻的"气场"。</p>
      <p><b style="color:#d4a843">┃ 六亲</b> 以宫卦的五行为"我"，与各爻五行比较得出：
        <span style="color:#3498db">父母</span>（生我）、<span style="color:#27ae60">兄弟</span>（同我）、
        <span style="color:#e74c3c">官鬼</span>（克我）、<span style="color:#f39c12">妻财</span>（我克）、
        <span style="color:#1abc9c">子孙</span>（我生）。</p>
      <p><b style="color:#d4a843">┃ 世应</b> <b style="color:#d4a843">世爻</b>代表问卦者自己，<b style="color:#7ab8a0">应爻</b>代表对方或所问之事。看世应的五行关系，可判断双方的生克状态。</p>
      <p style="margin-top:.4rem;color:#4d4840;font-size:.7rem"><span class="emoji">💡</span> <b>入门用法</b>：先看世爻的六亲是什么（比如"妻财"问财运好、"官鬼"问事业需谨慎），再看应爻与之对比，最后看有没有动爻改变格局。</p>
    </div>
  </details>`;

  // 复制排盘按钮
  html += `<button id="copyNayjaBtn" class="copy-btn" style="margin-top:1rem"><span class="emoji">🤖</span> 复制排盘给AI（含本卦+变卦）</button>`;

  modalBody.innerHTML = html;

  // 复制排盘事件
  const nayjaCopyBtn = document.getElementById('copyNayjaBtn');
  if (nayjaCopyBtn) {
    nayjaCopyBtn.addEventListener('mouseenter', () => { nayjaCopyBtn.style.background = 'rgba(212,168,67,.12)'; });
    nayjaCopyBtn.addEventListener('mouseleave', () => { nayjaCopyBtn.style.background = 'transparent'; });
    nayjaCopyBtn.addEventListener('click', () => {
      // 始终从 lastResult 读取本卦+变卦，不依赖弹窗的 upper/lower 参数
      const parts = [];
      if (lastResult) {
        const origNayja = computeNayja(lastResult.origUpper, lastResult.origLower);
        if (origNayja) {
          parts.push(formatNayjaText(origNayja, lastResult.origUpper, lastResult.origLower, '本卦', lastResult, true));
        }
        const hasChange = lastResult.changeUpper !== lastResult.origUpper || lastResult.changeLower !== lastResult.origLower;
        if (hasChange) {
          const chgNayja = computeNayja(lastResult.changeUpper, lastResult.changeLower);
          if (chgNayja) {
            parts.push(formatNayjaText(chgNayja, lastResult.changeUpper, lastResult.changeLower, '变卦', lastResult, false));
          }
        }
      }
      const text = parts.join('\n\n');
      copyToClipboard(text, nayjaCopyBtn, '<span class="emoji">✅</span> 已复制！', '<span class="emoji">🤖</span> 复制排盘给AI（含本卦+变卦）', 2000);
    });
  }

  detailModal.classList.add('show');
}

// ── 保存与历史 ──

function saveToHistory(result) {
  const history = JSON.parse(localStorage.getItem('yijingHistory') || '[]');
  const time = new Date().toLocaleString('zh-CN', { hour12: false });
  history.unshift({
    origBits: result.origBits,
    changeBits: result.changeBits,
    movingBits: result.movingBits,
    origName: result.origFullName,
    changeName: result.changeFullName,
    time,
    castTime: result.castTime || time,
    castBazi: result.castBazi ? { pillars: result.castBazi.pillars } : null
  });
  if (history.length > 50) history.pop();
  localStorage.setItem('yijingHistory', JSON.stringify(history));
  renderHistory();
}

function renderHistory() {
  const history = JSON.parse(localStorage.getItem('yijingHistory') || '[]');
  if (history.length === 0) {
    historyList.innerHTML = '<p style="font-size:.9rem;color:#8a8274"><span class="emoji">📋</span> 暂无记录</p>';
    return;
  }
  historyList.innerHTML = history.map((item, i) => {
    const baziStr = item.castBazi ? formatBaziCompact(item.castBazi) : '';
    return `<div class="history-item" data-idx="${i}">
      <span><span class="h-name">${item.origName}</span> → ${item.changeName}</span>
      <span class="h-time">${item.time}${baziStr ? ' | ' + baziStr : ''}</span>
    </div>`;
  }).join('');
  historyList.querySelectorAll('.history-item').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.idx);
      const history = JSON.parse(localStorage.getItem('yijingHistory') || '[]');
      const item = history[idx];
      if (item) restoreFromHistory(item);
    });
  });
}

function restoreFromHistory(item) {
  const origResult = lookup(item.origBits);
  const changeResult = lookup(item.changeBits);
  renderHexagramColored(origLines, item.origBits, item.movingBits, origResult.upper, origResult.lower);
  renderHexagramColored(changeLines, item.changeBits, new Array(6).fill(0), changeResult.upper, changeResult.lower);
  setHexagramInfo(origName, origNameSub, origDesc, origResult.data, origResult.upper, origResult.lower);
  setHexagramInfo(changeName, changeNameSub, changeDesc, changeResult.data, changeResult.upper, changeResult.lower);
  const movingPositions = item.movingBits.map((m,i)=>m?POS_NAMES[i]:null).filter(Boolean);
  let html = `<p><span class="emoji">📜</span> 历史记录 · <strong style="color:#d4a843">${item.origName}</strong> 卦`;
  if (movingPositions.length) html += `，<strong style="color:#ff4757">${movingPositions.join('、')}</strong> 动，变 <strong style="color:#d4a843">${item.changeName}</strong> 卦`;
  html += '。</p>';
  readingText.innerHTML = html;
  reading.style.display = 'block';
  reading.classList.add('show');
  hexSection.style.display = 'block';
  historyPanel.classList.remove('show');
  // 更新 lastResult
  lastResult = {
    origBits: item.origBits,
    movingBits: item.movingBits,
    changeBits: item.changeBits,
    origFullName: item.origName,
    changeFullName: item.changeName,
    origUpper: origResult.upper,
    origLower: origResult.lower,
    changeUpper: changeResult.upper,
    changeLower: changeResult.lower,
    castTime: item.castTime || item.time,
    castBazi: item.castBazi || null
  };
}

// ── 从 URL hash 恢复 ──

function loadFromHash() {
  const hash = window.location.hash.replace('#', '').trim();
  if (!hash || hash.length !== 6 || !/^[01]+$/.test(hash)) return;
  const bits = hash.split('').map(Number);
  const result = lookup(bits);
  const movingBits = [0,0,0,0,0,0];
  renderHexagramColored(origLines, bits, movingBits, result.upper, result.lower);
  setHexagramInfo(origName, origNameSub, origDesc, result.data, result.upper, result.lower);
  changeName.textContent = '';
  changeNameSub.textContent = '';
  changeLines.innerHTML = '';
  changeDesc.textContent = '';
  readingText.innerHTML = `<p><span class="emoji">🔗</span> 分享的卦象 · <strong style="color:#d4a843">${getFullName(result.upper, result.lower)}</strong></p><p style="margin-top:.6rem">${result.data.desc}</p>`;
  reading.style.display = 'block';
  reading.classList.add('show');
  hexSection.style.display = 'block';
  actionBar.style.display = 'flex';
  lastResult = {
    origBits: bits, movingBits, changeBits: bits,
    origFullName: getFullName(result.upper, result.lower),
    changeFullName: getFullName(result.upper, result.lower),
    origUpper: result.upper, origLower: result.lower,
    changeUpper: result.upper, changeLower: result.lower,
    castTime: new Date().toLocaleString('zh-CN', { hour12: false }),
    castBazi: getCurrentBazi()
  };
}

// ── 主事件：摇卦 ──

castBtn.addEventListener('click', async function(e){
  if(isAnimating) return;
  isAnimating = true;

  // 点击涟漪效果（先放涟漪再换文案，避免 innerHTML 把涟漪节点清掉导致 remove() 报错）
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  const rect = this.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  ripple.style.width = ripple.style.height = size + 'px';
  ripple.style.left = (e.clientX - rect.left - size/2) + 'px';
  ripple.style.top = (e.clientY - rect.top - size/2) + 'px';
  this.appendChild(ripple);
  setTimeout(()=>{ if (ripple.parentNode) ripple.remove(); }, 600);

  this.disabled = true;
  // 用独立 label span 承载文案，不整体替换 innerHTML（防止误删涟漪/其他子节点）
  this.innerHTML = '<span class="spinner"></span><span class="btn-label"><span class="emoji">🪙</span> 投掷中…</span>';

  hexSection.style.display = 'none';
  reading.classList.remove('show');
  reading.style.display = 'none';
  actionBar.style.display = 'none';
  historyPanel.classList.remove('show');

  tossArea.innerHTML = '';
  const allResults = [];

  for(let i=0; i<6; i++){
    const coins = tossThree();
    const res = judge(coins);
    allResults.push(res);

    const row = document.createElement('div');
    row.className = 'toss-row';

    const pos = document.createElement('span');
    pos.className = 'pos';
    pos.textContent = POS_NAMES[i];
    row.appendChild(pos);

    const coinWrap = document.createElement('div');
    coinWrap.className = 'coins';
    coins.forEach((c, ci)=>{
      const d = document.createElement('div');
      d.className = 'coin ' + (c===0?'tzi':'fa');
      if (animEnabled) {
        d.classList.add('tossing');
        // 每枚铜钱错开翻转时间，更有物理感
        d.style.animationDelay = (ci * 90) + 'ms';
      }
      d.textContent = c===0 ? '字' : '花';
      coinWrap.appendChild(d);
    });
    row.appendChild(coinWrap);

    const resultDiv = document.createElement('div');
    resultDiv.className = 'toss-result' + (res.moving?' moving':' still');
    resultDiv.innerHTML = `<div class="verdict">${res.label}</div><div class="sub">${res.sub}${res.moving?' · 动爻':''}</div>`;
    row.appendChild(resultDiv);

    // 动爻行加特殊边框
    if (res.moving) row.classList.add('moving-row');

    tossArea.appendChild(row);

    await new Promise(r=>requestAnimationFrame(()=>{
      setTimeout(()=>{ row.classList.add('visible'); r(); }, 80);
    }));
  }

  const origBits = allResults.map(r=>r.value);
  const movingBits = allResults.map(r=>r.moving?1:0);
  const changeBits = origBits.map((v,i)=> movingBits[i] ? (1-v) : v);

  const origResult = lookup(origBits);
  const changeResult = lookup(changeBits);

  renderHexagramColored(origLines, origBits, movingBits, origResult.upper, origResult.lower, animEnabled);
  renderHexagramColored(changeLines, changeBits, new Array(6).fill(0), changeResult.upper, changeResult.lower, animEnabled);

  setHexagramInfo(origName, origNameSub, origDesc, origResult.data, origResult.upper, origResult.lower);
  setHexagramInfo(changeName, changeNameSub, changeDesc, changeResult.data, changeResult.upper, changeResult.lower);

  // 解读
  const movingPositions = [];
  movingBits.forEach((m,i)=>{ if(m) movingPositions.push(POS_NAMES[i]); });
  const origFull = getFullName(origResult.upper, origResult.lower);
  const changeFull = getFullName(changeResult.upper, changeResult.lower);

  let readingHtml = `<p><span class="emoji">🪙</span> 摇得 <strong style="color:#d4a843">${origFull}</strong> 卦`;
  if(movingPositions.length>0){
    readingHtml += `，<strong style="color:#ff4757">${movingPositions.join('、')}</strong> 动`;
    readingHtml += `，变 <strong style="color:#d4a843">${changeFull}</strong> 卦`;
  } else {
    readingHtml += `，<span style="color:#7a7466">六爻皆静，本卦即变卦</span>`;
  }
  readingHtml += '。</p>';
  readingHtml += `<p style="margin-top:.6rem">${origFull}：${origResult.data.desc}</p>`;
  if(movingPositions.length>0 && origResult.data.name !== changeResult.data.name){
    readingHtml += `<p style="margin-top:.6rem;padding-top:.6rem;border-top:1px solid rgba(255,255,255,.05)">${changeFull}：${changeResult.data.desc}</p>`;
  }

  if(movingPositions.length>0){
    const movingInfo = allResults.map((r,i)=>{
      if(r.moving) return `${POS_NAMES[i]}(${r.label})`;
      return null;
    }).filter(Boolean).join('、');
    readingHtml += `<p style="margin-top:.6rem;font-size:.8rem;color:#7a7466">动爻变化：${movingInfo}</p>`;
  }

  readingText.innerHTML = readingHtml;
  reading.style.display = 'block';
  setTimeout(()=>reading.classList.add('show'), 50);

  hexSection.style.display = 'block';
  actionBar.style.display = 'flex';
  hexSection.scrollIntoView({behavior:'smooth',block:'start'});

  lastResult = {
    origBits, movingBits, changeBits, allResults,
    origFullName: origFull,
    changeFullName: changeFull,
    origUpper: origResult.upper,
    origLower: origResult.lower,
    changeUpper: changeResult.upper,
    changeLower: changeResult.lower,
    origResult, changeResult,
    castTime: new Date().toLocaleString('zh-CN', { hour12: false }),
    castBazi: getCurrentBazi()
  };

  const lbl = castBtn.querySelector('.btn-label');
  if (lbl) lbl.innerHTML = '<span class="emoji">🪙</span> 再摇一卦';
  castBtn.disabled = false;
  isAnimating = false;
});

// ── 详情按钮 ──
document.querySelectorAll('.hex-detail-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!lastResult) return;
    const box = btn.dataset.box;
    if (box === 'orig') {
      showDetail(HEX[lastResult.origUpper][lastResult.origLower], lastResult.origUpper, lastResult.origLower);
    } else {
      showDetail(HEX[lastResult.changeUpper][lastResult.changeLower], lastResult.changeUpper, lastResult.changeLower);
    }
  });
});

// ── 高岛易断按钮 ──
document.querySelectorAll('.takashima-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!lastResult) return;
    const box = btn.dataset.box;
    if (box === 'orig') {
      showTakashima(lastResult.origUpper, lastResult.origLower, lastResult.movingBits);
    } else {
      showTakashima(lastResult.changeUpper, lastResult.changeLower, new Array(6).fill(0));
    }
  });
});

// ── 纳甲排盘按钮 ──
document.querySelectorAll('.nayja-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!lastResult) return;
    const box = btn.dataset.box;
    if (box === 'orig') {
      showNayja(lastResult.origUpper, lastResult.origLower);
    } else {
      showNayja(lastResult.changeUpper, lastResult.changeLower);
    }
  });
});

origName.addEventListener('click', () => {
  if (lastResult) showDetail(HEX[lastResult.origUpper][lastResult.origLower], lastResult.origUpper, lastResult.origLower);
});
changeName.addEventListener('click', () => {
  if (lastResult) showDetail(HEX[lastResult.changeUpper][lastResult.changeLower], lastResult.changeUpper, lastResult.changeLower);
});

modalClose.addEventListener('click', hideModal);
detailModal.addEventListener('click', e => { if(e.target===detailModal) hideModal(); });

// ── 保存 ──
saveBtn.addEventListener('click', () => {
  if (!lastResult) return;
  saveToHistory(lastResult);
  saveBtn.innerHTML = '<span class="emoji">✅</span> 已保存';
  setTimeout(() => saveBtn.innerHTML = '<span class="emoji">💾</span> 保存此卦', 1500);
});



// ── 历史 ──
historyBtn.addEventListener('click', () => {
  historyPanel.classList.toggle('show');
  renderHistory();
});
clearHistoryBtn.addEventListener('click', () => {
  if (confirm('确定清空所有摇卦记录？')) {
    localStorage.removeItem('yijingHistory');
    renderHistory();
    historyPanel.classList.remove('show');
  }
});

/** 安全复制到剪贴板（兼容 file:// 协议；done/reset 文案可含 emoji span，用 innerHTML） */
function copyToClipboard(text, btnEl, doneText, resetText, timeoutMs) {
  const ms = timeoutMs || 2000;
  btnEl.innerHTML = doneText;
  // 用 textarea 方案最稳妥，file:// 和 https 都支持
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed'; ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) { /* ignore */ }
  document.body.removeChild(ta);
  setTimeout(() => { btnEl.innerHTML = resetText; }, ms);
}

// ── 复制解读文本（AI友好） ──
document.getElementById('copyReadingBtn').addEventListener('click', () => {
  const text = readingText.innerText || readingText.textContent;
  if (!text) return;
  copyToClipboard(text.trim(), document.getElementById('copyReadingBtn'), '<span class="emoji">✅</span> 已复制！', '<span class="emoji">🤖</span> 复制解读文本给AI', 2000);
});
// 点击解读区域也行
document.getElementById('readingText').addEventListener('click', () => {
  document.getElementById('copyReadingBtn').click();
});

// ── 复制纳甲排盘（从 reading 区域，始终正确） ──
document.getElementById('copyNayjaReadingBtn').addEventListener('click', () => {
  if (!lastResult) return;
  const parts = [];

  // 本卦纳甲
  const origNayja = computeNayja(lastResult.origUpper, lastResult.origLower);
  if (origNayja) {
    parts.push(formatNayjaText(origNayja, lastResult.origUpper, lastResult.origLower, '本卦', lastResult, true));
  }

  // 变卦存在且不同 → 追加变卦纳甲
  const hasChange = lastResult.changeUpper !== lastResult.origUpper || lastResult.changeLower !== lastResult.origLower;
  if (hasChange) {
    const chgNayja = computeNayja(lastResult.changeUpper, lastResult.changeLower);
    if (chgNayja) {
      parts.push(formatNayjaText(chgNayja, lastResult.changeUpper, lastResult.changeLower, '变卦', lastResult, false));
    }
  }

  const btn = document.getElementById('copyNayjaReadingBtn');
  const text = parts.join('\n\n');
  if (text) {
    copyToClipboard(text, btn, '<span class="emoji">✅</span> 已复制！', '<span class="emoji">🤖</span> 复制纳甲排盘给AI', 2000);
  }
});

/** 格式化纳甲排盘为 AI 友好文本（withTime=true 时才输出占卜时间行，避免本卦+变卦重复） */
function formatNayjaText(nayja, upper, lower, label, bazi, withTime = false) {
  const hexData = HEX[upper]?.[lower];
  if (!nayja || !hexData) return '';
  const lb = trigramBits(lower), ub = trigramBits(upper);
  const lineBits = [lb[0], lb[1], lb[2], ub[0], ub[1], ub[2]];
  let lines = [];
  const fullName = getFullName(upper, lower);
  const tag = label ? `【纳甲排盘 · ${label}】` : '【纳甲排盘】';
  // 占卜时间 + 八字（仅开头出现一次）
  if (withTime && bazi) {
    const t = bazi.castTime || '';
    const b = bazi.castBazi ? formatBaziCompact(bazi.castBazi) : '';
    lines.push(`占卜时间：${t} ｜ 起卦时间八字：${b}`);
  }
  // 第二行：卦名 + 宫位
  lines.push(`${tag}${fullName} — ${nayja.palaceName}宫（${nayja.palaceElement}）· ${nayja.type}卦`);
  lines.push(`世爻在${POS_NAMES[nayja.shi]}（代表问卦者），应爻在${POS_NAMES[nayja.ying]}（代表对方/所问之事）。`);
  lines.push('');
  // 表头
  lines.push('爻位 │ 爻 │ 地支 │ 五行 │ 六亲');
  lines.push('─────┼───┼────┼────┼────');
  // 每爻
  for (let i = 5; i >= 0; i--) {
    const pos = POS_NAMES[i];
    // 阴=1, 阳=0
    const yang = lineBits[i] === 0;
    const lineStr = yang ? '⚊' : '⚋';
    const dz = DIZHI[nayja.dizhi[i]];
    const wx = WUXING_NAMES[DIZHI_WUXING[nayja.dizhi[i]]];
    const lq = LIUQIN_NAMES[nayja.liuqin[i]];
    let mark = '';
    if (i === nayja.shi) mark = ' ⚑世';
    if (i === nayja.ying && i !== nayja.shi) mark = ' ⚐应';
    if (i === nayja.shi && i === nayja.ying) mark = ' ⚑⚐世应';
    lines.push(`${pos} │ ${lineStr} │ ${dz} │ ${wx} │ ${lq}${mark}`);
  }
  return lines.join('\n');
}

// ── 初始化 ──
renderHistory();

// ===== 八字计算 =====
const TIAN_GAN = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
// 天干五行索引: 金0 木1 水2 火3 土4
const GAN_WUXING = [1,1,3,3,4,4,0,0,2,2];

// 节气近似日期 [月][日]
const JIE_QI = [
  { m:2, d:4 },  { m:3, d:6 },  { m:4, d:5 },  { m:5, d:6 },
  { m:6, d:6 },  { m:7, d:7 },  { m:8, d:7 },  { m:9, d:8 },
  { m:10,d:8 },  { m:11,d:7 },  { m:12,d:7 },  { m:1, d:6 },
];

/** 年干 → 月干起始 (五虎遁) */
function getMonthStartStem(yearStem) {
  return (yearStem % 5) * 2 + 2;
}

/** 日干 → 时干起始 (五鼠遁) */
function getHourStartStem(dayStem) {
  return (dayStem % 5) * 2;
}

/** 年柱 */
function calcYearPillar(year) {
  const stem = ((year - 4) % 10 + 10) % 10;
  const branch = ((year - 4) % 12 + 12) % 12;
  return { stem, branch, gan: TIAN_GAN[stem], zhi: DIZHI[branch] };
}

/** 月柱 (节气月) */
function calcMonthPillar(year, month, day) {
  let prevJie = -1;
  for (let i = 0; i < JIE_QI.length; i++) {
    const jq = JIE_QI[i];
    let jqMonth = jq.m, jqDay = jq.d;
    if (jq.m === 1) jqMonth = 13;
    let m = month;
    if (m === 1) m = 13;
    if (m > jqMonth || (m === jqMonth && day >= jqDay)) {
      prevJie = i;
    }
  }
  const monthBranch = prevJie === -1 ? 11 : (prevJie + 2) % 12;
  const yearPillar = calcYearPillar(year);
  const startStem = getMonthStartStem(yearPillar.stem);
  const stem = (startStem + (monthBranch - 2 + 12) % 12) % 10;
  return { stem, branch: monthBranch, gan: TIAN_GAN[stem], zhi: DIZHI[monthBranch] };
}

/** 日柱 (基准 2000-01-01 = 戊午) */
function calcDayPillar(year, month, day) {
  const base = new Date(2000, 0, 1);
  const target = new Date(year, month - 1, day);
  const diff = Math.round((target - base) / 86400000);
  const stem = ((4 + diff) % 10 + 10) % 10;
  const branch = ((6 + diff) % 12 + 12) % 12;
  return { stem, branch, gan: TIAN_GAN[stem], zhi: DIZHI[branch] };
}

/** 时柱 */
function calcHourPillar(dayStem, hour) {
  const branch = (hour >= 23 || hour < 1) ? 0 : Math.floor((hour + 1) / 2);
  const stem = (getHourStartStem(dayStem) + branch) % 10;
  return { stem, branch, gan: TIAN_GAN[stem], zhi: DIZHI[branch] };
}

/** 计算完整八字 */
function calcBazi(year, month, day, hour) {
  const yp = calcYearPillar(year);
  const mp = calcMonthPillar(year, month, day);
  const dp = calcDayPillar(year, month, day);
  const hp = calcHourPillar(dp.stem, hour);
  return { pillars: [yp, mp, dp, hp] };
}

/** 当前时间的八字 */
function getCurrentBazi() {
  const now = new Date();
  return calcBazi(now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours());
}

/** 八字 → 紧凑字串 (例: 丙午 午月 戊午 己未) 不显示月/日/时标注 */
function formatBaziCompact(bazi) {
  return bazi.pillars.map(p => p.gan + p.zhi).join(' ');
}

/** 八字 → 带柱名 (例: 丙午 午 戊午 己未) 月柱不显示月名因为节气月 */
function formatBaziLabeled(bazi) {
  return bazi.pillars.map((p, i) => `${['年','月','日','时'][i]}${p.gan}${p.zhi}`).join(' ');
}

// ── 实时时间+八字显示 ──
function updateTimeBazi() {
  const el = document.getElementById('tbTime');
  const el2 = document.getElementById('tbBazi');
  if (!el || !el2) return;
  const now = new Date();
  el.textContent = now.toLocaleString('zh-CN', { hour12: false });
  const bazi = getCurrentBazi();
  el2.innerHTML = `<span class="emoji">⏱</span> 起卦时间八字：<strong>${formatBaziCompact(bazi)}</strong>`;
}

updateTimeBazi();
setInterval(updateTimeBazi, 1000);
loadFromHash();

// ── 动画开关绑定 ──
const animToggle = document.getElementById('animToggle');
if (animToggle) animToggle.addEventListener('click', toggleAnim);

// ── 背景大铜钱：鼠标视差 + 空闲自由流动（关动画/减少动态时静止） ──
(function(){
  const layer = document.getElementById('coinBgLayer');
  if (!layer) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 目标偏移与当前偏移
  let tx = 0, ty = 0, trot = 0;      // 目标
  let cx = 0, cy = 0, crot = 0;     // 当前（缓动跟随）
  let raf = null;
  let lastMove = 0;                 // 上次鼠标移动时间戳
  let driftPhase = Math.random() * Math.PI * 2;  // 自由流动相位（随机起点）

  const IDLE_MS = 2600;      // 超过此时长无鼠标移动 → 进入自由流动
  const MOUSE_RANGE = 42;    // 鼠标视差幅度（px），比之前 18 更明显
  const DRIFT_RANGE = 26;    // 自由流动幅度（px）

  function apply() {
    layer.style.transform =
      `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0) rotate(${crot.toFixed(2)}deg)`;
  }

  function loop(ts) {
    const idle = (ts - lastMove) > IDLE_MS;
    if (idle && animEnabled && !reduced) {
      // 自由流动：缓慢的李萨如漂移，沉稳不晃眼
      driftPhase += 0.006;
      tx = Math.sin(driftPhase) * DRIFT_RANGE;
      ty = Math.cos(driftPhase * 0.8) * DRIFT_RANGE * 0.7;
      trot = Math.sin(driftPhase * 0.5) * 3;
    }
    // 缓动跟随
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;
    crot += (trot - crot) * 0.06;
    apply();

    // 持续运行：自由流动需要每帧更新；鼠标模式下到位后也保持（因为可能随时回到流动）
    raf = requestAnimationFrame(loop);
  }

  function start() { if (!raf) raf = requestAnimationFrame(loop); }
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = null; } cx=cy=crot=0; apply(); }

  window.addEventListener('mousemove', (e) => {
    lastMove = performance.now();
    if (!animEnabled || reduced) return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;   // -1 ~ 1
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    tx = nx * MOUSE_RANGE;
    ty = ny * MOUSE_RANGE * 0.8;
    trot = nx * 4;
    start();
  }, { passive: true });

  // 开关切到「关」时静止归位；切到「开」时恢复流动
  document.addEventListener('animchange', (e) => {
    if (!e.detail.enabled) { stop(); }
    else { start(); }
  });

  // 初始启动（若动画开启）
  if (animEnabled && !reduced) start();
})();
