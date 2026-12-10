/* 模拟数据层 —— 所有注入的演示内容集中在此，一键可清除 */
(function () {
  var KEY = 'recruit_demo_data_v1';

  // 默认模拟数据：photo 为图片路径，video 为视频路径（可选）
  var SEED = {
    photos: {
      'cover-security': '../assets/cover-security.png',
      'cover-factory': '../assets/cover-factory.png',
      'cover-restaurant': '../assets/cover-restaurant.png'
    },
    videos: {}
  };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
  }
  function enabled() {
    var d = load();
    return d ? d.on !== false : true;
  }
  function data() {
    var d = load();
    if (!d) return JSON.parse(JSON.stringify(SEED));
    return d;
  }

  // 把某个 slot 渲染成图片/视频
  function renderSlot(el, src, type) {
    el.innerHTML = '';
    var media;
    if (type === 'video') {
      media = document.createElement('video');
      media.src = src;
      media.muted = true;
      media.loop = true;
      media.playsInline = true;
      media.autoplay = true;
    } else {
      media = document.createElement('img');
      media.src = src;
    }
    media.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
    el.appendChild(media);
  }

  // 还原成原稿占位（用元素上记录的占位 HTML）
  function restoreSlot(el) {
    var ph = el.getAttribute('data-demo-placeholder');
    el.innerHTML = ph || '';
  }

  function apply() {
    var on = enabled();
    var d = data();
    var slots = document.querySelectorAll('[data-demo-photo]');
    slots.forEach(function (el) {
      if (!el.getAttribute('data-demo-placeholder')) {
        el.setAttribute('data-demo-placeholder', el.innerHTML);
      }
      if (on) {
        var key = el.getAttribute('data-demo-photo');
        var src = (d.photos && d.photos[key]) || null;
        var vtype = el.getAttribute('data-demo-media') || 'photo';
        if (vtype === 'video' && d.videos && d.videos[key]) src = d.videos[key];
        if (src) renderSlot(el, src, vtype); else restoreSlot(el);
      } else {
        restoreSlot(el);
      }
    });
    document.documentElement.setAttribute('data-demo', on ? 'on' : 'off');
  }

  // 全局 API
  window.DemoData = {
    isOn: enabled,
    data: data,
    apply: apply,
    clear: function () {
      var d = data(); d.on = false; save(d); apply();
    },
    restore: function () {
      var d = data(); d.on = true; save(d); apply();
    },
    toggle: function () {
      enabled() ? this.clear() : this.restore();
    },
    // 更新某个插槽的媒体路径（photo 或 video）
    set: function (key, src, type) {
      var d = data();
      if (type === 'video') { d.videos = d.videos || {}; d.videos[key] = src; }
      else { d.photos = d.photos || {}; d.photos[key] = src; }
      save(d); apply();
    }
  };

  // 页面加载后应用；DOMContentLoaded 兜底
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) apply();
  });
})();
