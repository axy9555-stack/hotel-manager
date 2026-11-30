/* 房态看板 */
(function () {
  'use strict';
  var S = window.HMStore, R = window.HMRooms;

  function card(cls, label, value, unit, note) {
    return '<div class="card ' + cls + '"><div class="label">' + label + '</div>' +
      '<div class="value">' + value + (unit ? '<small>' + unit + '</small>' : '') + '</div>' +
      '<div class="note">' + (note || '&nbsp;') + '</div></div>';
  }

  function render(el) {
    var st = R.stats();
    var html = '<div class="cards">' +
      card('c-rate', '入住率', (st.occupancyRate * 100).toFixed(1), '%', '在住 ' + st.occupied + ' / 可售 ' + (st.total - st.outOfOrder) + ' 间') +
      card('c-occ', '在住间数', st.occupied, '间') +
      card('c-vc', '空净', st.vacantClean, '间', '可售') +
      card('c-vd', '空脏待清洁', st.vacantDirty, '间') +
      card('c-rsv', '已预订', st.reserved, '间') +
      card('c-off', '维修/停用', st.maintenance + st.outOfOrder, '间', '维修 ' + st.maintenance + ' · 停用 ' + st.outOfOrder) +
      '</div>';

    html += '<div class="panel"><div class="panel-head"><span>房态图</span><span class="legend">' +
      R.STATUSES.map(function (s) { return '<span><i class="' + R.STATUS_CLASS[s] + '"></i>' + s + '</span>'; }).join('') +
      '</span></div><div class="panel-body">';
    var floors = {};
    R.list().forEach(function (r) { (floors[r.floor] = floors[r.floor] || []).push(r); });
    Object.keys(floors).sort(function (a, b) { return a - b; }).forEach(function (f) {
      html += '<div class="floor" data-floor="' + f + '"><div class="floor-label">' + f + ' 层<small>' + floors[f].length + ' 间</small></div><div class="floor-rooms">' +
        floors[f].map(function (r) {
          var t = R.typeById(r.typeId) || { short: '', name: '' };
          var tip = r.no + ' ' + t.name + ' · ' + r.status + (r.note ? '（' + r.note + '）' : '');
          return '<a class="room ' + R.STATUS_CLASS[r.status] + '" href="#/rooms?no=' + r.no + '" title="' + S.esc(tip) + '">' +
            '<div class="no">' + r.no + '</div><div class="tp">' + S.esc(t.short) + '</div></a>';
        }).join('') + '</div></div>';
    });
    html += '</div></div>';
    el.innerHTML = html;
  }

  window.HMDashboard = { render: render };
})();
