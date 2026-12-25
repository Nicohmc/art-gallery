'use strict';
// 讀取 data/works.json，提供給 museum.js，並負責「放大看」視窗與雲端影片播放器
(() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let items = [];
  const player = x => `<iframe src="https://drive.google.com/file/d/${esc(x.video)}/preview" title="${esc(x.name)}" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
  function detail(x) {
    const media = x.video ? `<div class="detail-video" style="aspect-ratio:${x.w}/${x.h};--ar:${x.w / x.h}">${player(x)}</div>` : `<a class="detail-image" href="${esc(x.image)}" target="_blank" rel="noopener" title="開新分頁看大圖"><img src="${esc(x.image)}" alt="${esc(x.name)}"></a>`;
    $('detailContent').innerHTML = `<div class="detail-big${x.video ? ' is-video' : ''}">${media}<div><p class="detail-room">${esc(x.category)}</p><h2>${esc(x.name)}</h2>${x.english ? `<p class="english">${esc(x.english)}</p>` : ''}<p>${esc(x.description)}</p></div></div>`;
    $('detailDialog').showModal(); $('detailDialog').scrollTop = 0;
  }
  window.PG = { ready: false, items: () => items, esc, detail, player };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-detail]'); if (b) { const x = items.find(i => i.id === b.dataset.detail); if (x) detail(x); }
    if (e.target.closest('[data-close]') || e.target === $('detailDialog')) $('detailDialog').close();
  });
  $('detailDialog').addEventListener('close', () => { $('detailContent').innerHTML = ''; }); // 關閉視窗就停止播放
  fetch('data/works.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(r.status); return r.json(); })
    .then(list => { items = list; PG.ready = true; dispatchEvent(new CustomEvent('pg:ready')); })
    .catch(() => { $('mVeil').textContent = '無法讀取展品資料。請用本機伺服器或網站網址開啟，不要直接雙擊 HTML。'; });
})();
