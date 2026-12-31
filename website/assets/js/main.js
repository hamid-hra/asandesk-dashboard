/* ==========================================================================
   آسان دسک (AsanDesk) — Clean Minimal Vanilla JS
   - تشخیص خودکار سیستم‌عامل (لینوکس / ویندوز / مک / اندروید)
   - دانلود خودکار در صفحه تشکر (/download/thanks/)
   - تولید کد رندوم برای ماکاپ وایت‌مد
   - نمایش انیمیشن ارتباطات لحظه‌ای و تصادفی روی نقشه ایران
   ========================================================================== */
(function () {
  'use strict';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  /* ------------------------------------------------------------------------
     ۱. منوی موبایل
     ------------------------------------------------------------------------ */
  var menuBtn = $('[data-menu-toggle]');
  var drawer = $('[data-mobile-drawer]');
  if (menuBtn && drawer) {
    var burgerSvg = menuBtn.innerHTML;
    var closeSvg = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
    var backdrop = document.createElement('div');
    backdrop.className = 'mobile-drawer-backdrop';
    document.body.appendChild(backdrop);
    function setDrawer(open) {
      drawer.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
      document.body.classList.toggle('drawer-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'بستن منو' : 'باز کردن منو');
      menuBtn.innerHTML = open ? closeSvg : burgerSvg;
    }
    menuBtn.addEventListener('click', function () {
      setDrawer(!drawer.classList.contains('open'));
    });
    backdrop.addEventListener('click', function () { setDrawer(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('open')) setDrawer(false);
    });
  }

  /* ------------------------------------------------------------------------
     ۲. توست و کپی سریع
     ------------------------------------------------------------------------ */
  var toastTimer = null;
  function showToast(msg) {
    var t = $('#copy-toast');
    if (!t) return;
    t.textContent = msg || 'کپی شد';
    t.classList.add('open');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('open');
    }, 2000);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-copy]');
    if (!btn) return;
    var text = btn.getAttribute('data-copy') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () {});
    }
    showToast(btn.getAttribute('data-copy-msg') || 'کپی شد');
  });

  /* ------------------------------------------------------------------------
     ۳. تشخیص خودکار سیستم‌عامل برای دکمه دانلود صفحه اصلی
     ------------------------------------------------------------------------ */
  function detectOS() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var plat = (navigator.platform || '').toLowerCase();
    if (navigator.userAgentData && navigator.userAgentData.platform) {
      plat = navigator.userAgentData.platform.toLowerCase();
    }
    if (ua.indexOf('android') !== -1) return 'android';
    if (/iphone|ipad|ipod/.test(ua)) return 'android';
    if (plat.indexOf('mac') !== -1 || ua.indexOf('macintosh') !== -1) return 'mac';
    if (plat.indexOf('linux') !== -1 || ua.indexOf('linux') !== -1 || ua.indexOf('ubuntu') !== -1 || ua.indexOf('x11') !== -1) return 'linux';
    return 'win';
  }

  var OS_INFO = {
    win: {
      label: 'دانلود نسخه ویندوز',
      shortLabel: 'دانلود نسخه ویندوز',
      title: 'آسان دسک نسخه ویندوز ۶۴ بیتی (۱.۵.۵.۲)',
      file: 'AsanDesk-1.5.5.2-win64.exe',
      url: 'https://asandesk.ir/download/win/',
      query: 'win',
      icon: '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.55L10.35 4.55V11.6H3V5.55ZM11.35 4.41L21 3V11.6H11.35V4.41ZM3 12.6H10.35V19.66L3 18.65V12.6ZM11.35 12.6H21V21L11.35 19.79V12.6Z"/></svg>'
    },
    linux: {
      label: 'دانلود نسخه لینوکس',
      shortLabel: 'دانلود نسخه لینوکس',
      title: 'آسان دسک نسخه لینوکس — اوبونتو / دبین (۱.۵.۵.۲)',
      file: 'asandesk-1.5.5.2-x86_64.deb',
      url: 'https://asandesk.ir/download/linux/',
      query: 'linux',
      icon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'
    },
    win32: {
      label: 'دانلود نسخه ویندوز ۳۲ بیتی',
      shortLabel: 'دانلود نسخه ویندوز ۳۲ بیتی',
      title: 'آسان دسک نسخه ویندوز ۳۲ بیتی (۱.۵.۵.۲)',
      file: 'AsanDesk-1.5.5.2-win32.exe',
      url: 'https://asandesk.ir/download/win32/',
      query: 'win32',
      icon: '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.55L10.35 4.55V11.6H3V5.55ZM11.35 4.41L21 3V11.6H11.35V4.41ZM3 12.6H10.35V19.66L3 18.65V12.6ZM11.35 12.6H21V21L11.35 19.79V12.6Z"/></svg>'
    },
    mac: {
      label: 'دانلود نسخه مک',
      shortLabel: 'دانلود نسخه مک',
      title: 'آسان دسک نسخه مک (۱.۵.۵.۲)',
      file: 'AsanDesk-1.5.5.2-mac.dmg',
      url: 'https://asandesk.ir/download/mac/',
      query: 'mac',
      icon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
    },
    android: {
      label: 'دانلود نسخه موبایل (اندروید)',
      shortLabel: 'دانلود نسخه اندروید',
      title: 'آسان دسک نسخه اندروید',
      file: 'AsanDesk-android.apk',
      url: 'https://asandesk.ir/download/android/',
      query: 'android',
      icon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>'
    }
  };

  var detectedKey = detectOS();
  var detectedInfo = OS_INFO[detectedKey] || OS_INFO.win;
  $$('[data-os-download-btn]').forEach(function (btn) {
    var base = btn.getAttribute('data-thanks-base') || 'download/thanks/';
    btn.setAttribute('href', base + '?os=' + detectedInfo.query);
    btn.innerHTML = detectedInfo.icon + '<span>' + detectedInfo.label + '</span>';
  });

  /* ------------------------------------------------------------------------
     ۴. صفحه تشکر بعد از دانلود (/download/thanks/) + دانلود خودکار
     ------------------------------------------------------------------------ */
  var thanksTitle = $('#thanks-platform-title');
  var thanksLink = $('#thanks-direct-link');
  var thanksBtnLabel = $('#thanks-btn-label');
  var thanksFile = $('#thanks-file-name');
  if (thanksTitle && thanksLink) {
    var params = new URLSearchParams(window.location.search);
    var osParam = params.get('os') || detectedKey || 'win';
    var info = OS_INFO[osParam] || OS_INFO.win;
    thanksTitle.textContent = info.title;
    thanksLink.setAttribute('href', info.url);
    if (thanksBtnLabel) thanksBtnLabel.textContent = info.shortLabel;
    if (thanksFile) thanksFile.textContent = info.file;

    // شروع خودکار دانلود بعد از باز شدن صفحه تشکر
    setTimeout(function () {
      var autoLink = document.createElement('a');
      autoLink.href = info.url;
      autoLink.rel = 'noopener';
      autoLink.style.display = 'none';
      document.body.appendChild(autoLink);
      autoLink.click();
      setTimeout(function () {
        if (autoLink.parentNode) autoLink.parentNode.removeChild(autoLink);
      }, 1500);
    }, 650);
  }

  /* ------------------------------------------------------------------------
     ۵. تعامل‌های ماکاپ محیط نرم‌افزار آسان دسک (کد ثابت رند 123 456 789)
     ------------------------------------------------------------------------ */
  var otpText = $('#mockup-otp-text');
  var otpEye = $('#mockup-otp-eye');
  var otpRefresh = $('#mockup-otp-refresh');
  var otpCopy = $('#mockup-otp-copy');
  if (otpText && otpEye) {
    var otpVisible = false;
    function genOtp() {
      var chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      var out = '';
      for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    }
    var currentOtp = 'as48k9';
    function renderOtp() {
      otpText.textContent = otpVisible ? currentOtp : '••••••';
      otpEye.setAttribute('aria-label', otpVisible ? 'پنهان کردن رمز' : 'نمایش رمز');
    }
    otpEye.addEventListener('click', function () {
      otpVisible = !otpVisible;
      renderOtp();
    });
    if (otpRefresh) {
      otpRefresh.addEventListener('click', function () {
        currentOtp = genOtp();
        otpVisible = true;
        renderOtp();
        showToast('رمز یک‌بارمصرف جدید ساخته شد');
      });
    }
    if (otpCopy) {
      otpCopy.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(currentOtp).catch(function () {});
        }
        showToast('رمز یک‌بارمصرف کپی شد');
      });
    }
    renderOtp();
  }

  // فرم اتصال تعاملی داخل ماکاپ
  var mockForm = $('#mockup-connect-form');
  var mockInput = $('#mockup-peer-input');
  var mockFileBtn = $('#mockup-file-btn');
  if (mockForm) {
    mockForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = mockInput ? mockInput.value.trim() : '';
      showToast(code ? 'برای اتصال واقعی به ' + code + '، آسان دسک را دانلود یا نسخه وب را باز کنید' : 'برای اتصال واقعی، آسان دسک را دانلود یا نسخه وب را باز کنید');
    });
  }
  if (mockFileBtn) {
    mockFileBtn.addEventListener('click', function () {
      showToast('انتقال فایل مستقیم در نسخه دسکتاپ آسان دسک در دسترس است');
    });
  }

  // تب‌های فیلتر «دستگاه‌های شما» داخل ماکاپ
  var mockTabs = $$('[data-lm-tab]');
  var mockDevs = $$('#mockup-dev-grid .lm-dev');
  if (mockTabs.length && mockDevs.length) {
    mockTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var cat = tab.getAttribute('data-lm-tab') || 'all';
        mockTabs.forEach(function (t) { t.classList.toggle('active', t === tab); });
        mockDevs.forEach(function (card) {
          var cats = (card.getAttribute('data-lm-cat') || 'all').split(' ');
          card.style.display = cats.indexOf(cat) !== -1 ? '' : 'none';
        });
      });
    });
  }

  var mockReload = $('#mockup-reload-btn');
  if (mockReload) {
    mockReload.addEventListener('click', function () {
      showToast('اتصال با سرور rd.asandesk.ir برقرار است');
    });
  }

  // تعامل‌های ماکاپ اپلیکیشن اندروید (موبایل)
  var amTabs = $$('[data-am-tab]');
  var amScreens = $$('[data-am-screen]');
  function setAmTab(name) {
    amTabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-am-tab') === name); });
    amScreens.forEach(function (sc) { sc.classList.toggle('active', sc.getAttribute('data-am-screen') === name); });
  }
  if (amTabs.length && amScreens.length) {
    amTabs.forEach(function (t) {
      t.addEventListener('click', function () {
        setAmTab(t.getAttribute('data-am-tab') || 'share');
      });
    });
    $$('[data-am-goto]').forEach(function (b) {
      b.addEventListener('click', function () {
        setAmTab(b.getAttribute('data-am-goto') || 'connect');
      });
    });
  }
  var amOtpText = $('#am-otp-text');
  var amOtpEye = $('#am-otp-eye');
  var amOtpRefresh = $('#am-otp-refresh');
  if (amOtpText && amOtpEye) {
    var amVis = false;
    var amOtpVal = 'as48k9';
    amOtpEye.addEventListener('click', function () {
      amVis = !amVis;
      amOtpText.textContent = amVis ? amOtpVal : '••••••';
    });
    if (amOtpRefresh) {
      amOtpRefresh.addEventListener('click', function () {
        var chars = 'abcdefghjkmnpqrstuvwxyz23456789';
        var o = '';
        for (var i = 0; i < 6; i++) o += chars[Math.floor(Math.random() * chars.length)];
        amOtpVal = o;
        amVis = true;
        amOtpText.textContent = amOtpVal;
        showToast('رمز یک‌بارمصرف جدید ساخته شد');
      });
    }
  }
  var amForm = $('#am-connect-form');
  var amPeer = $('#am-peer-input');
  if (amForm) {
    amForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = amPeer ? amPeer.value.trim() : '';
      showToast(code ? 'برای اتصال به ' + code + '، نسخه موبایل یا وب آسان دسک را باز کنید' : 'برای اتصال واقعی، اپلیکیشن یا نسخه وب آسان دسک را باز کنید');
    });
  }

  /* ------------------------------------------------------------------------
     ۶. انیمیشن ارتباطات لحظه‌ای و ناپدیدشونده روی نقشه ایران
     ------------------------------------------------------------------------ */
  var mapOverlay = $('#iran-ephemeral-layer');
  if (mapOverlay) {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    // مختصات دقیق شهرهای ایران روی نقشه نانو بنانا (viewBox 1000 x 562)
    var CITIES = [
      { name: 'تبریز', x: 315, y: 118 },
      { name: 'ارومیه', x: 274, y: 132 },
      { name: 'رشت', x: 388, y: 146 },
      { name: 'ساری', x: 472, y: 168 },
      { name: 'تهران', x: 446, y: 205 },
      { name: 'مشهد', x: 642, y: 175 },
      { name: 'کرمانشاه', x: 325, y: 235 },
      { name: 'همدان', x: 378, y: 228 },
      { name: 'قم', x: 442, y: 242 },
      { name: 'اصفهان', x: 468, y: 295 },
      { name: 'یزد', x: 540, y: 318 },
      { name: 'اهواز', x: 392, y: 335 },
      { name: 'شیراز', x: 488, y: 392 },
      { name: 'بوشهر', x: 448, y: 408 },
      { name: 'کرمان', x: 608, y: 365 },
      { name: 'زاهدان', x: 682, y: 400 },
      { name: 'بندرعباس', x: 590, y: 448 },
      { name: 'گرگان', x: 518, y: 158 }
    ];

    function spawnConnection() {
      var i = Math.floor(Math.random() * CITIES.length);
      var j = Math.floor(Math.random() * CITIES.length);
      if (i === j) j = (i + 5) % CITIES.length;
      var p1 = CITIES[i];
      var p2 = CITIES[j];

      var mx = (p1.x + p2.x) / 2;
      var my = (p1.y + p2.y) / 2;
      var dx = p2.x - p1.x;
      var dy = p2.y - p1.y;
      var dist = Math.hypot(dx, dy) || 1;
      var nx = -dy / dist;
      var ny = dx / dist;
      var off = Math.min(72, dist * 0.24) * (Math.random() > 0.5 ? 1 : -1);
      var cx = mx + nx * off;
      var cy = my + ny * off;

      var g = document.createElementNS(SVG_NS, 'g');

      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M ' + p1.x + ' ' + p1.y + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + p2.x + ' ' + p2.y);
      path.setAttribute('stroke-width', '2.4');
      path.setAttribute('pathLength', '100');
      path.setAttribute('class', 'ephemeral-arc');

      function makeDot(city) {
        var wrap = document.createElementNS(SVG_NS, 'g');
        wrap.setAttribute('class', 'ephemeral-node');
        var halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('cx', city.x);
        halo.setAttribute('cy', city.y);
        halo.setAttribute('r', '9');
        halo.setAttribute('fill', 'rgba(38, 163, 121, 0.22)');
        var dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', city.x);
        dot.setAttribute('cy', city.y);
        dot.setAttribute('r', '4.2');
        dot.setAttribute('fill', '#26A379');
        dot.setAttribute('stroke', '#FFFFFF');
        dot.setAttribute('stroke-width', '1.8');
        wrap.appendChild(halo);
        wrap.appendChild(dot);
        return wrap;
      }

      g.appendChild(path);
      g.appendChild(makeDot(p1));
      g.appendChild(makeDot(p2));
      mapOverlay.appendChild(g);

      setTimeout(function () {
        if (g.parentNode) g.parentNode.removeChild(g);
      }, 3300);
    }

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      var mapTimer = null;
      var mapVisible = false;
      function startMapAnim() {
        if (mapTimer || document.hidden) return;
        spawnConnection();
        mapTimer = setInterval(function () {
          if (!document.hidden && mapVisible) spawnConnection();
        }, 1250);
      }
      function stopMapAnim() {
        if (mapTimer) { clearInterval(mapTimer); mapTimer = null; }
      }
      if ('IntersectionObserver' in window) {
        var obs = new IntersectionObserver(function (entries) {
          mapVisible = entries.some(function (en) { return en.isIntersecting; });
          if (mapVisible) startMapAnim();
          else stopMapAnim();
        }, { rootMargin: '120px 0px' });
        obs.observe(mapOverlay);
      } else {
        mapVisible = true;
        startMapAnim();
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopMapAnim();
        else if (mapVisible) startMapAnim();
      });
    }
  }

  /* ------------------------------------------------------------------------
     ۷. آکاردئون و جستجوی سوالات متداول
     ------------------------------------------------------------------------ */
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('.accordion-trigger');
    if (!trigger) return;
    var item = trigger.closest('.accordion-item');
    if (!item) return;
    var willOpen = !item.classList.contains('open');
    item.classList.toggle('open', willOpen);
    trigger.setAttribute('aria-expanded', String(willOpen));
  });

  var faqSearch = $('#faq-search-input');
  var faqList = $('#faq-accordion-list');
  var faqEmpty = $('#faq-empty-state');
  if (faqSearch && faqList) {
    faqSearch.addEventListener('input', function () {
      var q = faqSearch.value.trim().toLowerCase();
      var count = 0;
      $$('.accordion-item', faqList).forEach(function (item) {
        var match = !q || item.textContent.toLowerCase().indexOf(q) !== -1;
        item.style.display = match ? '' : 'none';
        if (match) count += 1;
      });
      if (faqEmpty) faqEmpty.style.display = count === 0 ? 'block' : 'none';
    });
  }
})();

/* ==========================================================================
   ویجت چت هوش مصنوعی آسان دسک (اتصال امن از طریق پروکسی هم‌دامنه + همگام‌سازی نام و شماره)
   هشدار امنیتی: کلید API هرگز در این فایل قرار نمی‌گیرد!
   کلید فقط روی سرور هاست (خارج از public_html در asandesk-secrets/ai-config.php)
   نگه‌داری می‌شود و این ویجت فقط با پروکسی هم‌دامنه (/api/chat.php) صحبت می‌کند.
   ========================================================================== */
(function () {
  'use strict';

  var metaEndpoint = document.querySelector('meta[name="asandesk-chat-endpoint"]');
  var siteBasePath = '';
  var scriptBaseEndpoint = '/api/chat.php';
  try {
    var curScript = document.currentScript || document.querySelector('script[src*="assets/js/main.js"]');
    if (curScript && curScript.src) {
      var u = new URL(curScript.src, window.location.href);
      siteBasePath = u.pathname.replace(/\/assets\/js\/main\.js.*$/, '');
      scriptBaseEndpoint = siteBasePath + '/api/chat.php';
    }
  } catch (e) {}
  var CHAT_API_URL =
    (typeof window.ASANDESK_CHAT_ENDPOINT === 'string' && window.ASANDESK_CHAT_ENDPOINT.trim()) ||
    (metaEndpoint && metaEndpoint.getAttribute('content')) ||
    scriptBaseEndpoint;
  var CHAT_KEY = 'asandesk_ai_chat_v3';
  var PROFILE_KEY = 'asandesk_ai_visitor_v1';

  var widget = document.getElementById('ai-chat-widget');
  if (!widget) return;

  var launcher = document.getElementById('chat-launcher-btn');
  var panel = document.getElementById('chat-panel');
  var closeBtn = document.getElementById('chat-close-btn');
  var resetBtn = document.getElementById('chat-reset-btn');
  var msgList = document.getElementById('chat-messages');
  var form = document.getElementById('chat-form');
  var input = document.getElementById('chat-input');
  var prompts = document.getElementById('chat-prompts');
  var sendBtn = form ? form.querySelector('button[type="submit"]') : null;

  // یکدست‌سازی عنوان هدر چت (ساده و دوستانه)
  var headerTexts = panel.querySelectorAll('.chat-header-brand > div > div');
  if (headerTexts.length >= 2) {
    headerTexts[0].textContent = 'پشتیبانی آسان دسک';
    headerTexts[1].textContent = 'پاسخگویی سریع و آنلاین';
  }

  // دکمه بزرگ‌نمایی یک‌کلیکی در هدر چت
  var headerBtnsWrap = resetBtn ? resetBtn.parentElement : null;
  var expandBtn = null;
  var isExpanded = false;
  if (headerBtnsWrap) {
    expandBtn = document.createElement('button');
    expandBtn.id = 'chat-expand-btn';
    expandBtn.type = 'button';
    expandBtn.className = 'chat-expand-btn';
    expandBtn.setAttribute('aria-label', 'بزرگ‌نمایی پنجره چت');
    expandBtn.setAttribute('title', 'بزرگ‌نمایی / کوچک‌نمایی');
    expandBtn.innerHTML = '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
    headerBtnsWrap.insertBefore(expandBtn, resetBtn);
    expandBtn.addEventListener('click', function () {
      isExpanded = !isExpanded;
      panel.classList.toggle('expanded', isExpanded);
      panel.style.width = '';
      panel.style.height = '';
      expandBtn.setAttribute('aria-label', isExpanded ? 'کوچک‌نمایی پنجره چت' : 'بزرگ‌نمایی پنجره چت');
    });
  }

  // دستگیره کشیدنی گوشه بالا-راست کادر چت برای بزرگ و کوچک کردن آزادانه
  var resizeHandle = document.createElement('div');
  resizeHandle.className = 'chat-resize-handle';
  resizeHandle.setAttribute('title', 'برای تغییر اندازه بکشید');
  resizeHandle.setAttribute('aria-hidden', 'true');
  panel.appendChild(resizeHandle);

  (function initResize() {
    var dragging = false;
    var startX = 0, startY = 0, startW = 0, startH = 0;
    resizeHandle.addEventListener('pointerdown', function (e) {
      if (window.innerWidth <= 640) return;
      dragging = true;
      isExpanded = false;
      panel.classList.remove('expanded');
      panel.classList.add('resizing');
      startX = e.clientX;
      startY = e.clientY;
      var rect = panel.getBoundingClientRect();
      startW = rect.width;
      startH = rect.height;
      if (resizeHandle.setPointerCapture) resizeHandle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      // ویجت در پایین-چپ قرار دارد؛ کشیدن به سمت راست عرض را بیشتر و کشیدن به بالا ارتفاع را بیشتر می‌کند
      var nextW = Math.max(330, Math.min(Math.min(760, window.innerWidth - 32), startW + (e.clientX - startX)));
      var nextH = Math.max(420, Math.min(Math.min(760, window.innerHeight - 96), startH + (startY - e.clientY)));
      panel.style.width = Math.round(nextW) + 'px';
      panel.style.height = Math.round(nextH) + 'px';
    });
    window.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('resizing');
    });
  })();

  // ربات کوچولوی دست و پا دار بالای دکمه «سوال دارید؟» (اگر در HTML نبود اضافه می‌شود)
  var botStage = widget.querySelector('.chat-bot-stage');
  if (!botStage) {
    botStage = document.createElement('button');
    botStage.type = 'button';
    botStage.className = 'chat-bot-stage';
    botStage.setAttribute('data-open-chat', '');
    botStage.setAttribute('aria-label', 'باز کردن گفت‌وگو با پشتیبانی آسان دسک');
    botStage.innerHTML =
      '<span class="chat-bot-walker">' +
        '<span class="chat-bot-bubble" aria-hidden="true">سلام!</span>' +
        '<img src="' + siteBasePath + '/assets/images/asandesk-bot-mascot.png" alt="ربات پشتیبانی آسان دسک" class="chat-bot-img" />' +
      '</span>';
    widget.insertBefore(botStage, launcher);
  }
  var botImg = botStage.querySelector('img');
  if (botImg) {
    botImg.addEventListener('error', function () { botStage.style.display = 'none'; });
  }

  var greeting = {
    role: 'assistant',
    text: 'سلام! در خدمت شما هستم. هر سوالی درباره دانلود، نصب، دریافت کد، دسترسی دائمی یا نسخه وب دارید بپرسید.',
    time: 'الان'
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatInline(line) {
    var tokens = [];
    function hold(html) {
      var idx = tokens.length;
      tokens.push(html);
      return '\u0000T' + idx + '\u0000';
    }
    var out = escapeHtml(line);
    // لینک‌های مارک‌داون [متن](https://...)
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (_, label, url) {
      return hold('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
    });
    // کدهای درون‌خطی؛ اگر داخل بک‌تیک فقط لینک بود، آن را قابل کلیک می‌کنیم
    out = out.replace(/`([^`]+)`/g, function (_, code) {
      var trimmedCode = code.trim();
      if (/^https?:\/\/[^\s<]+$/.test(trimmedCode)) {
        return hold('<a href="' + trimmedCode + '" target="_blank" rel="noopener noreferrer" class="ltr">' + trimmedCode + '</a>');
      }
      return hold('<code>' + code + '</code>');
    });
    // لینک‌های مستقیم بدون مارک‌داون
    out = out.replace(/(https?:\/\/[^\s)<>"'،؛]+)/g, function (url) {
      var cleanUrl = url.replace(/[.,;:!?]+$/, '');
      var trail = url.slice(cleanUrl.length);
      return hold('<a href="' + cleanUrl + '" target="_blank" rel="noopener noreferrer" class="ltr">' + cleanUrl + '</a>') + trail;
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,،؛!?:]|$)/g, '$1<em>$2</em>');
    out = out.replace(/\u0000T(\d+)\u0000/g, function (_, i) { return tokens[Number(i)] || ''; });
    return out;
  }

  function isTableRow(line) {
    var t = line.trim();
    return t.indexOf('|') !== -1 && (t.startsWith('|') || t.split('|').length >= 3);
  }

  function isTableSeparator(line) {
    var t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    if (!t) return false;
    var cells = t.split('|');
    return cells.length >= 2 && cells.every(function (c) { return /^\s*:?-{2,}:?\s*$/.test(c); });
  }

  function parseTableCells(line) {
    var t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return t.split('|').map(function (c) { return c.trim(); });
  }

  function renderMarkdownSafe(md) {
    var lines = String(md || '').split(/\r?\n/);
    var html = [];
    var inUl = false;
    var inOl = false;
    var inCode = false;
    var codeBuf = [];
    function closeLists() {
      if (inUl) { html.push('</ul>'); inUl = false; }
      if (inOl) { html.push('</ol>'); inOl = false; }
    }
    for (var i = 0; i < lines.length; i++) {
      var rawLine = lines[i];
      var trimmed = rawLine.trim();
      if (/^```/.test(trimmed)) {
        closeLists();
        if (!inCode) {
          inCode = true;
          codeBuf = [];
        } else {
          html.push('<pre class="chat-md-pre ltr"><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
          inCode = false;
          codeBuf = [];
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(rawLine);
        continue;
      }
      if (!trimmed) { closeLists(); continue; }
      if (/^[-*_]{3,}$/.test(trimmed)) {
        closeLists();
        html.push('<hr class="chat-md-hr" />');
        continue;
      }
      // پشتیبانی کامل از جدول‌های Markdown
      if (isTableRow(trimmed) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        closeLists();
        var headers = parseTableCells(trimmed);
        i += 2; // رد کردن ردیف جداکننده
        var rows = [];
        while (i < lines.length && lines[i].trim() && isTableRow(lines[i]) && !isTableSeparator(lines[i])) {
          rows.push(parseTableCells(lines[i]));
          i += 1;
        }
        i -= 1;
        var thead = '<thead><tr>' + headers.map(function (h) { return '<th>' + formatInline(h) + '</th>'; }).join('') + '</tr></thead>';
        var tbody = '<tbody>' + rows.map(function (r) {
          return '<tr>' + headers.map(function (_, colIdx) {
            return '<td>' + formatInline(r[colIdx] || '') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody>';
        html.push('<div class="chat-md-table-wrap"><table class="chat-md-table">' + thead + tbody + '</table></div>');
        continue;
      }
      var hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        closeLists();
        html.push('<div class="chat-md-h">' + formatInline(hMatch[1]) + '</div>');
        continue;
      }
      var ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) { html.push('</ol>'); inOl = false; }
        if (!inUl) { html.push('<ul>'); inUl = true; }
        html.push('<li>' + formatInline(ulMatch[1]) + '</li>');
        continue;
      }
      var olMatch = trimmed.match(/^[0-9۰-۹]+[.)]\s+(.+)$/);
      if (olMatch) {
        if (inUl) { html.push('</ul>'); inUl = false; }
        if (!inOl) { html.push('<ol>'); inOl = true; }
        html.push('<li>' + formatInline(olMatch[1]) + '</li>');
        continue;
      }
      closeLists();
      html.push('<p>' + formatInline(trimmed) + '</p>');
    }
    if (inCode && codeBuf.length) {
      html.push('<pre class="chat-md-pre ltr"><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>');
    }
    closeLists();
    return html.join('');
  }

  function formatTime(iso) {
    try {
      var d = iso ? new Date(iso) : new Date();
      return d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return 'الان';
    }
  }

  function loadProfile() {
    try {
      var raw = localStorage.getItem(PROFILE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && p.phone && p.name) return p;
      }
    } catch (e) {}
    return null;
  }

  function saveProfile(p) {
    try {
      if (p) localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
      else localStorage.removeItem(PROFILE_KEY);
    } catch (e) {}
  }

  function loadMessages() {
    try {
      var raw = localStorage.getItem(CHAT_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [greeting];
  }

  function saveMessages(list) {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(list.slice(-50))); } catch (e) {}
  }

  var profile = loadProfile();
  var messages = loadMessages();
  var isSending = false;
  var syncedOnce = false;

  // ساخت نوار پروفایل کاربر + فرم ورود نام و شماره موبایل به صورت پویا داخل پنل چت
  var userBar = document.createElement('div');
  userBar.className = 'chat-user-bar';
  userBar.style.display = 'none';
  panel.insertBefore(userBar, msgList);

  var onboardEl = document.createElement('div');
  onboardEl.className = 'chat-onboard';
  onboardEl.innerHTML =
    '<div class="chat-onboard-title">چت آنلاین پشتیبانی</div>' +
    '<p class="chat-onboard-sub">برای شروع گفت‌وگو، نام و شماره تماس خود را وارد کنید.</p>' +
    '<form id="chat-onboard-form" class="chat-onboard-form">' +
      '<label><span>نام و نام خانوادگی</span><input id="chat-visitor-name" type="text" required minlength="2" maxlength="80" placeholder="مثلاً: علی رضایی" autocomplete="name" /></label>' +
      '<label><span>شماره موبایل</span><input id="chat-visitor-phone" type="tel" dir="ltr" required inputmode="tel" maxlength="20" placeholder="09123456789" autocomplete="tel" /></label>' +
      '<div id="chat-onboard-err" class="chat-onboard-err" style="display:none;"></div>' +
      '<button id="chat-onboard-submit" type="submit" class="chat-onboard-btn">شروع گفت‌وگو</button>' +
    '</form>';
  panel.insertBefore(onboardEl, msgList);

  var onboardForm = onboardEl.querySelector('#chat-onboard-form');
  var nameInput = onboardEl.querySelector('#chat-visitor-name');
  var phoneInput = onboardEl.querySelector('#chat-visitor-phone');
  var onboardErr = onboardEl.querySelector('#chat-onboard-err');
  var onboardSubmit = onboardEl.querySelector('#chat-onboard-submit');

  function mapServerMessages(serverMsgs, visitorName) {
    if (!Array.isArray(serverMsgs) || serverMsgs.length === 0) {
      return [{
        role: 'assistant',
        text: 'سلام ' + (visitorName ? visitorName + ' عزیز' : '') + '! در خدمت شما هستم. هر سوالی درباره دانلود، نصب، دریافت کد، دسترسی دائمی یا نسخه وب دارید بپرسید.',
        time: formatTime()
      }];
    }
    return serverMsgs.map(function (m) {
      return {
        role: m.role === 'user' ? 'user' : (m.role === 'staff' ? 'staff' : 'assistant'),
        text: m.text || '',
        staffName: m.staffName || '',
        time: formatTime(m.createdAt)
      };
    });
  }

  function updateViewMode() {
    var identified = Boolean(profile && profile.phone && profile.name);
    onboardEl.style.display = identified ? 'none' : 'flex';
    userBar.style.display = identified ? 'flex' : 'none';
    msgList.style.display = identified ? 'flex' : 'none';
    if (form) form.style.display = identified ? 'flex' : 'none';
    if (prompts) prompts.style.display = (identified && messages.length <= 2) ? 'flex' : 'none';

    if (identified) {
      userBar.innerHTML =
        '<div class="chat-user-info"><strong>' + escapeHtml(profile.name) + '</strong><span class="ltr">' + escapeHtml(profile.phone) + '</span></div>' +
        '<button type="button" class="chat-switch-btn" id="chat-switch-user">تغییر شماره</button>';
      var sw = userBar.querySelector('#chat-switch-user');
      if (sw) sw.addEventListener('click', switchVisitor);
    }
  }

  function switchVisitor() {
    if (isSending) return;
    var oldName = profile ? profile.name : '';
    var oldPhone = profile ? profile.phone : '';
    profile = null;
    syncedOnce = false;
    saveProfile(null);
    messages = [greeting];
    try { localStorage.removeItem(CHAT_KEY); } catch (e) {}
    if (nameInput) nameInput.value = oldName;
    if (phoneInput) phoneInput.value = oldPhone;
    if (onboardErr) onboardErr.style.display = 'none';
    updateViewMode();
    if (nameInput) nameInput.focus();
  }

  function render() {
    updateViewMode();
    if (!profile) return;
    msgList.innerHTML = '';
    messages.forEach(function (m) {
      var isUser = m.role === 'user';
      var isStaff = m.role === 'staff';
      var wrap = document.createElement('div');
      wrap.className = 'chat-msg ' + (isUser ? 'chat-msg--user' : (isStaff ? 'chat-msg--agent chat-msg--staff' : 'chat-msg--agent'));
      var bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      if (isUser) {
        bubble.textContent = m.text;
      } else {
        bubble.className += ' chat-md';
        var prefix = isStaff ? '<div class="chat-staff-badge">پشتیبان آسان دسک' + (m.staffName ? ' (' + escapeHtml(m.staffName) + ')' : '') + '</div>' : '';
        bubble.innerHTML = prefix + renderMarkdownSafe(m.text);
      }
      var time = document.createElement('span');
      time.className = 'chat-time';
      time.textContent = m.time || '';
      wrap.appendChild(bubble);
      wrap.appendChild(time);
      msgList.appendChild(wrap);
    });
    if (prompts) prompts.style.display = messages.length <= 2 ? 'flex' : 'none';
    msgList.scrollTop = msgList.scrollHeight;
  }

  async function postProxy(payload) {
    var res = await fetch(CHAT_API_URL, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify(payload)
    });
    var data = await res.json().catch(function () { return {}; });
    return { ok: res.ok, status: res.status, data: data };
  }

  async function syncHistoryFromServer() {
    if (!profile || syncedOnce) return;
    syncedOnce = true;
    try {
      var res = await postProxy({
        action: 'history',
        phone: profile.phone,
        name: profile.name,
        sessionToken: profile.sessionToken || '',
        page: location.pathname
      });
      if (res.ok && res.data && res.data.ok) {
        if (res.data.visitor) {
          profile = {
            name: res.data.visitor.name || profile.name,
            phone: res.data.visitor.phone || profile.phone,
            sessionToken: res.data.sessionToken || profile.sessionToken || ''
          };
          saveProfile(profile);
        }
        messages = mapServerMessages(res.data.messages, profile.name);
        saveMessages(messages);
        render();
      }
    } catch (e) {}
  }

  if (onboardForm) {
    onboardForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      var vName = (nameInput.value || '').trim();
      var vPhone = (phoneInput.value || '').trim();
      if (onboardErr) onboardErr.style.display = 'none';
      if (vName.length < 2) {
        onboardErr.textContent = 'لطفاً نام خود را وارد کنید (حداقل ۲ حرف).';
        onboardErr.style.display = 'block';
        return;
      }
      if (!vPhone) {
        onboardErr.textContent = 'لطفاً شماره موبایل خود را وارد کنید.';
        onboardErr.style.display = 'block';
        return;
      }
      onboardSubmit.disabled = true;
      onboardSubmit.textContent = 'در حال اتصال...';
      try {
        var res = await postProxy({
          action: 'session',
          name: vName,
          phone: vPhone,
          page: location.pathname
        });
        if (!res.ok || !res.data || !res.data.ok) {
          onboardErr.textContent = (res.data && res.data.error) || 'ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.';
          onboardErr.style.display = 'block';
          return;
        }
        profile = {
          name: (res.data.visitor && res.data.visitor.name) || vName,
          phone: (res.data.visitor && res.data.visitor.phone) || vPhone,
          sessionToken: res.data.sessionToken || ''
        };
        syncedOnce = true;
        saveProfile(profile);
        messages = mapServerMessages(res.data.messages, profile.name);
        saveMessages(messages);
        render();
        if (input) input.focus();
      } catch (err) {
        onboardErr.textContent = 'خطا در اتصال به سرور. لطفاً دوباره تلاش کنید.';
        onboardErr.style.display = 'block';
      } finally {
        onboardSubmit.disabled = false;
        onboardSubmit.textContent = 'شروع گفت‌وگو';
      }
    });
  }

  async function sendMessage(text) {
    var clean = (text || '').trim();
    if (!clean || isSending || !profile) return;

    isSending = true;
    if (sendBtn) sendBtn.disabled = true;
    if (input) input.disabled = true;

    messages.push({ role: 'user', text: clean, time: formatTime() });
    saveMessages(messages);
    render();

    var typingEl = document.createElement('div');
    typingEl.className = 'chat-msg chat-msg--agent';
    typingEl.innerHTML = '<div class="chat-bubble chat-typing"><span></span><span></span><span></span></div>';
    msgList.appendChild(typingEl);
    msgList.scrollTop = msgList.scrollHeight;

    var replyText = '';
    try {
      var res = await postProxy({
        action: 'chat',
        name: profile.name,
        phone: profile.phone,
        sessionToken: profile.sessionToken || '',
        message: clean,
        page: location.pathname
      });
      if (res.ok && res.data && res.data.reply) {
        replyText = String(res.data.reply);
        if (res.data.sessionToken && res.data.sessionToken !== profile.sessionToken) {
          profile.sessionToken = res.data.sessionToken;
          saveProfile(profile);
        }
      } else if (res.data && res.data.error) {
        replyText = String(res.data.error);
      }
    } catch (e) {}

    if (typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
    if (!replyText) {
      replyText = 'در حال حاضر ارتباط با سرور برقرار نشد. لطفاً چند ثانیه دیگر دوباره تلاش کنید یا در پیام‌رسان بله (https://ble.ir/asandesk_bot) با پشتیبانی در ارتباط باشید.';
    }

    messages.push({ role: 'assistant', text: replyText, time: formatTime() });
    saveMessages(messages);
    isSending = false;
    if (sendBtn) sendBtn.disabled = false;
    if (input) {
      input.disabled = false;
      input.focus();
    }
    render();
  }

  function setChatOpen(open) {
    panel.classList.toggle('open', open);
    widget.classList.toggle('chat-is-open', open);
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      render();
      if (profile) {
        syncHistoryFromServer();
        if (input) input.focus();
      } else if (nameInput) {
        nameInput.focus();
      }
    }
  }

  launcher.addEventListener('click', function () {
    setChatOpen(!panel.classList.contains('open'));
  });
  if (closeBtn) closeBtn.addEventListener('click', function () {
    setChatOpen(false);
  });
  // باز کردن چت از دکمه‌های داخل صفحات (مثل بخش سوالات متداول)
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-open-chat]')) {
      setChatOpen(true);
    }
  });
  if (resetBtn) {
    resetBtn.setAttribute('title', 'تغییر شماره یا شروع مجدد');
    resetBtn.addEventListener('click', switchVisitor);
  }
  Array.from(document.querySelectorAll('[data-chat-prompt]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      sendMessage(btn.getAttribute('data-chat-prompt'));
    });
  });
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    var val = input.value;
    input.value = '';
    sendMessage(val);
  });

  render();
})();
