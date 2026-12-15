(function () {
  var root = document.getElementById('support-assistant-root');
  if (!root) return;

  var PROXY = root.dataset.proxyUrl || '/apps/support/query';
  var ACCENT = root.dataset.accent || '#1a1a1a';
  var TEXTCOLOR = root.dataset.textColor || '#ffffff';
  var GREETING = root.dataset.greeting || 'Hi! Ask about your order or our policies.';
  var POPUP = root.dataset.popup || '';
  var ICON = root.dataset.icon || 'bubble';
  var POSITION = root.dataset.position === 'left' ? 'left' : 'right';
  var BRAND = root.dataset.brandName || 'Support';
  var LOGO = root.dataset.logo || '';
  var CUSTOMER = root.dataset.customerName || '';
  var SUGGESTIONS = [];
  // WhatsApp handoff is a paid feature. The number is served by /config only
  // when the shop's plan includes handoff, so it is never present in the page
  // for shops without it. Empty until config answers, so a failed or slow call
  // cannot leak the feature.
  var WHATSAPP = '';
  function waReady() { return !!WHATSAPP; }
  // A route to a human that does not depend on the shop's plan. Empty until
  // /config answers, and the button stays hidden unless the merchant set one.
  var SUPPORT_EMAIL = '';
  // 'fallback' — only offered once the assistant has failed; 'always' — a
  // button in the row as well. Defaults to fallback: a permanent invitation to
  // email instead invites shoppers past the assistant entirely, and the
  // merchant would see that in their monthly numbers without seeing why.
  var HANDOFF = 'fallback';
  // Photo evidence is a paid feature; off until /config says otherwise, so a
  // slow or failed call never offers something the shop cannot use.
  var PHOTOS_ENABLED = false;
  // Named after things this shop actually sells. Empty until /config answers —
  // a generic prompt beats one naming products the shop does not carry.
  var PRODUCT_EXAMPLES = [];

  // Best sellers with photos, for the welcome screen. An empty panel gives a
  // shopper nothing to react to; real products from this shop say the
  // assistant knows the catalogue before anyone has typed a word.
  var FEATURED = [];

  // Which buttons the merchant wants offered (set in the app under Settings).
  // Everything is on until /config says otherwise: a slow or failed call
  // should leave the widget as capable as it was, not blank out its buttons.
  var ACTIONS = {
    faq: true, product: true, collections: true,
    order: true, return: true, cancel: true, reorder: true
  };

  function productPrompt() {
    if (PRODUCT_EXAMPLES.length >= 2) {
      return 'What are you looking for? For example: "' + PRODUCT_EXAMPLES[0] +
        '" or "' + PRODUCT_EXAMPLES[1] + '".';
    }
    if (PRODUCT_EXAMPLES.length === 1) {
      return 'What are you looking for? For example: "' + PRODUCT_EXAMPLES[0] + '".';
    }
    return 'What are you looking for? Describe it and I will find it for you.';
  }

  var ICONS = {
    bubble: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    headset: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    robot: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 16h.01M16 16h.01"/>',
    question: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'
  };

  // launcher
  var launcher = el('button', 'sa-launcher');
  launcher.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="' + TEXTCOLOR + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[ICON] || ICONS.bubble) + '</svg>';
  launcher.style.background = ACCENT;
  launcher.style[POSITION] = '20px';

  // popup teaser bubble
  var pop = null;
  if (POPUP) {
    pop = el('div', 'sa-popup', POPUP);
    pop.style[POSITION] = '88px';
    var popClose = el('button', 'sa-popup-close', '×');
    pop.appendChild(popClose);
    popClose.addEventListener('click', function (e) { e.stopPropagation(); pop.remove(); pop = null; });
    pop.addEventListener('click', open);
  }

  var panel = el('div', 'sa-panel');
  panel.style[POSITION] = '20px';
  // The merchant already picks these two in the theme editor, and they already
  // pair them on the launcher — so the panel can use the same pairing without
  // any risk of unreadable text on an unusual colour.
  panel.style.setProperty('--sa-accent', ACCENT);
  panel.style.setProperty('--sa-text', TEXTCOLOR);
  // How much of the panel the colour covers, chosen by the merchant in the
  // theme editor. Anything unrecognised falls back to the fade, which is the
  // one that reads acceptably with any accent.
  var STYLES = { gradient: 1, solid: 1, plain: 1 };
  var PANEL_STYLE = STYLES[root.dataset.panelStyle] ? root.dataset.panelStyle : 'gradient';
  panel.classList.add('sa-bg-' + PANEL_STYLE);
  panel.innerHTML =
    '<div class="sa-header">' +
      '<div class="sa-ident">' +
        // A merchant logo replaces the initial when one is set. The alt is
        // empty because the name sits right beside it — announcing the brand
        // twice is noise to a screen reader.
        (LOGO
          ? '<img class="sa-avatar sa-logo" src="' + escapeHtml(LOGO) + '" alt="">'
          // Reversed against the header, which now carries the accent itself —
          // an accent-on-accent initial was simply invisible.
          : '<span class="sa-avatar" style="background:' + TEXTCOLOR + ';color:' + ACCENT + '">' +
            escapeHtml((BRAND || '?').charAt(0).toUpperCase()) + '</span>') +
        '<span class="sa-brandname">' + escapeHtml(BRAND) + '</span>' +
      '</div>' +
      '<div class="sa-hactions">' +
        '<button class="sa-hist-btn" aria-label="Chat history">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 106 5.3L3 8"/><path d="M12 7v5l4 2"/></svg></button>' +
        '<button class="sa-new-btn" aria-label="New chat">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z"/></svg></button>' +
        '<button class="sa-expand" aria-label="Expand">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>' +
        '<button class="sa-close" aria-label="Close">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
          '<path d="M5 12h14"/></svg></button>' +
      '</div>' +
    '</div>' +
    '<div class="sa-body"></div>' +
    '<div class="sa-history"></div>' +
    // Wrapped so the fade that hints at more buttons can sit still while the
    // row itself scrolls underneath it.
    '<div class="sa-quickwrap"><div class="sa-quick">' +
      '<button data-q="faq">Ask a question</button>' +
      '<button data-q="find">Find a product</button>' +
      '<button data-q="order">Track my order</button>' +
      '<button data-q="return">Return an item</button>' +
      '<button data-q="cancel">Cancel an order</button>' +
      '<button data-q="reorder">Buy again</button>' +
      '<button data-q="wa" class="sa-wa-quick" style="display:none">WhatsApp us</button>' +
      '<button data-q="human" class="sa-human-quick" style="display:none">Talk to our team</button>' +
    '</div></div>' +
    '<div class="sa-inputbar">' +
      '<input type="text" placeholder="Ask anything…">' +
      '<button class="sa-send" style="background:' + ACCENT + ';color:' + TEXTCOLOR + '" aria-label="Send">' +
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div>';

  document.body.appendChild(launcher);
  if (pop) document.body.appendChild(pop);
  document.body.appendChild(panel);

  // Footer. Two separate things live here, and only one of them is ours to
  // hide.
  //
  // "AI powered" is a disclosure: the shopper is talking to a model, not to a
  // person in the back office, and they are entitled to know that before they
  // trust an answer about shipping or a return. It stays on every plan.
  //
  // "Powered by Zappy" is our badge, and paying for Pro removes it.
  var brandFoot = el('div', 'sa-brand');
  var aiMark = el('span', 'sa-ai', '✦ AI powered');
  var byMark = el('span', 'sa-by', '· Powered by Zappy');
  brandFoot.appendChild(aiMark);
  brandFoot.appendChild(byMark);
  panel.appendChild(brandFoot);
  (function loadConfig() {
    var configUrl = PROXY.replace(/\/query$/, '/config');
    fetch(configUrl, { method: 'GET' })
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        // The merchant has paused the assistant from the app's Settings page.
        // Everything is taken off the page rather than hidden, so a shopper
        // cannot reach the chat through a stray keyboard focus, and nothing
        // further is set up. Only an explicit false pauses: a config read that
        // fails or answers without the field leaves the widget running.
        if (cfg && cfg.enabled === false) {
          if (launcher.parentNode) launcher.parentNode.removeChild(launcher);
          if (panel.parentNode) panel.parentNode.removeChild(panel);
          if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
          return;
        }
        if (cfg && cfg.branding === false) byMark.style.display = 'none';
        if (cfg && cfg.suggestions && cfg.suggestions.length) {
          SUGGESTIONS = cfg.suggestions.filter(function (q) {
            return typeof q === 'string' && q.trim();
          });
          // The panel may already be open — config can resolve after the
          // shopper clicks the launcher, which used to lose the chips.
          if (greeted) showSuggestions();
        }
        if (cfg && cfg.photos === true) PHOTOS_ENABLED = true;
        if (cfg && cfg.productExamples && cfg.productExamples.length) {
          PRODUCT_EXAMPLES = cfg.productExamples.filter(function (t) {
            return typeof t === 'string' && t.trim();
          });
        }
        if (cfg && cfg.featured && cfg.featured.length) {
          FEATURED = cfg.featured.filter(function (p) { return p && p.image && p.title; });
          // Config can land after the shopper has already opened the panel, so
          // the welcome screen is redrawn rather than left as the empty version.
          if (greeted) refreshWelcome();
        }
        if (cfg && cfg.actions && typeof cfg.actions === 'object') {
          for (var k in ACTIONS) {
            if (typeof cfg.actions[k] === 'boolean') ACTIONS[k] = cfg.actions[k];
          }
          applyActions();
        }
        if (cfg && cfg.handoff === 'always') HANDOFF = 'always';
        if (cfg && typeof cfg.supportEmail === 'string' && cfg.supportEmail) {
          SUPPORT_EMAIL = cfg.supportEmail;
          var humanBtn = panel.querySelector('.sa-human-quick');
          if (humanBtn && HANDOFF === 'always') humanBtn.style.display = '';
        }
        if (cfg && typeof cfg.whatsapp === 'string' && cfg.whatsapp) {
          WHATSAPP = cfg.whatsapp.replace(/[^0-9]/g, '');
          var waQuick = panel.querySelector('.sa-wa-quick');
          // Both channels follow the same rule — a shopper should not have to
          // learn that one of them behaves differently from the other.
          if (waQuick && WHATSAPP && HANDOFF === 'always') waQuick.style.display = '';
        }
        // Config decides two of the buttons, so the row's width is only
        // settled once it has answered.
        updateQuickFade();
      })
      .catch(function () {});
  })();

  var body = panel.querySelector('.sa-body');
  var textInput = panel.querySelector('.sa-inputbar input');
  var sendBtn = panel.querySelector('.sa-send');
  var histView = panel.querySelector('.sa-history');
  var mode = 'faq';
  var greeted = false;
  var lastEmail = '';

  /* ---- Chat history -------------------------------------------------------
   * Kept in the shopper's own browser. Nothing is sent to the server, so a
   * shared or public device does not leak past conversations to the store,
   * and the shopper can clear it with normal browser data controls.
   */
  var HKEY = 'zappy-chat-history-v1';
  var MAX_SESSIONS = 20;
  var sessions = loadSessions();
  var current = null;
  var restoring = false;

  function loadSessions() {
    try {
      var raw = JSON.parse(window.localStorage.getItem(HKEY));
      return Object.prototype.toString.call(raw) === '[object Array]' ? raw : [];
    } catch (e) { return []; }
  }
  function saveSessions() {
    try {
      sessions = sessions.slice(-MAX_SESSIONS);
      window.localStorage.setItem(HKEY, JSON.stringify(sessions));
    } catch (e) { /* private mode or quota — history is best-effort */ }
  }
  function record(who, text) {
    if (restoring || !text) return;
    if (!current) {
      current = { startedAt: new Date().toISOString(), messages: [] };
      sessions.push(current);
    }
    current.messages.push({ who: who, text: text });
    saveSessions();
  }

  function fmtDateTime(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) +
        ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function showHistory() {
    histView.innerHTML = '';
    var head = el('div', 'sa-hist-head');
    var back = el('button', 'sa-hist-back', '← Back');
    back.addEventListener('click', hideHistory);
    head.appendChild(back);
    histView.appendChild(head);
    histView.appendChild(el('div', 'sa-hist-title', 'Chat history'));

    var past = sessions.filter(function (s) { return s.messages && s.messages.length; });
    if (!past.length) {
      histView.appendChild(el('div', 'sa-hist-empty', 'No previous chats yet.'));
    } else {
      past.slice().reverse().forEach(function (s) {
        var item = el('button', 'sa-hist-item');
        item.appendChild(el('div', 'sa-hist-when', fmtDateTime(s.startedAt)));
        var last = s.messages[s.messages.length - 1];
        item.appendChild(el('div', 'sa-hist-prev', last ? last.text : ''));
        item.addEventListener('click', function () { openSession(s); });
        histView.appendChild(item);
      });
    }
    panel.classList.add('sa-showhist');
  }
  function hideHistory() { panel.classList.remove('sa-showhist'); }

  function openSession(s) {
    body.innerHTML = '';
    restoring = true;
    s.messages.forEach(function (m) {
      if (m.who === 'user') user(m.text); else bot(m.text);
    });
    restoring = false;
    current = s;
    greeted = true;
    hideHistory();
    showSuggestions();
  }

  function newChat() {
    current = null;
    body.innerHTML = '';
    greeted = false;
    hideHistory();
    open();
  }

  // The welcome panel stands in for the first bot message. It is cleared the
  // moment a real conversation starts so it never sits above the transcript.
  function showWelcome() {
    var wrap = el('div', 'sa-welcome');
    var hi = CUSTOMER ? 'Hi ' + CUSTOMER + '!' : 'Hi there!';
    wrap.appendChild(el('div', 'sa-welcome-title', hi));
    wrap.appendChild(el('div', 'sa-welcome-sub', GREETING));
    if (FEATURED.length >= 2) wrap.appendChild(productFan());
    body.appendChild(wrap);
    // The branded colour block belongs to the opening screen only. Once real
    // messages start it clears, so no bubble ever has to stay readable on a
    // colour the merchant chose for a button.
    panel.classList.add('sa-greeting');
  }

  /**
   * Three of the shop's best sellers, fanned like a hand of cards.
   *
   * Tapping one opens that product rather than asking the assistant about it:
   * the shopper is looking at the photo, so they want the product page, and
   * routing it through the model would cost the shop an answer from its
   * monthly allowance to tell them what they can already see.
   */
  function productFan() {
    var items = FEATURED.slice(0, 3);
    var fan = el('div', 'sa-fan' + (items.length < 3 ? ' sa-fan-pair' : ''));
    // Paint the edges first and the middle card last, so the centre sits in
    // front and the deck reads as one object rather than three drifting apart.
    // With only two products there is no middle — indexing a third here used
    // to drop a card and leave a lone tilted photo.
    var order = items.length === 3
      ? [0, 2, 1]
      : items.map(function (_, i) { return i; });
    order.forEach(function (i) {
      var p = items[i];
      if (!p) return;
      var card = el('a', 'sa-fan-card sa-fan-' + i);
      card.href = p.url;
      card.target = '_top';
      card.setAttribute('aria-label', p.title);
      // The photo sits in its own clipping box so it can scale on hover
      // without growing the card or spilling over its rounded corners.
      var frame = el('span', 'sa-fan-frame');
      var img = el('span', 'sa-fan-img');
      img.style.backgroundImage = 'url("' + String(p.image).replace(/"/g, '') + '")';
      frame.appendChild(img);
      card.appendChild(frame);
      card.appendChild(el('span', 'sa-fan-title', p.title));
      fan.appendChild(card);
    });
    return fan;
  }

  /** Redraw the welcome block in place once config has caught up. */
  function refreshWelcome() {
    var existing = body.querySelector('.sa-welcome');
    if (!existing) return;           // a real conversation has started
    if (body.querySelector('.sa-fan')) return;
    if (FEATURED.length < 2) return;
    existing.appendChild(productFan());
    showSuggestions();
  }
  function clearWelcome() {
    var w = body.querySelector('.sa-welcome');
    if (w) w.remove();
    panel.classList.remove('sa-greeting');
  }

  function open() {
    panel.classList.add('sa-open');
    if (pop) { pop.remove(); pop = null; }
    if (!greeted) {
      showWelcome();
      showSuggestions();
      greeted = true;
    }
    // Only now does the row have a width to measure against.
    updateQuickFade();
  }

  /**
   * Render the saved-question chips at the bottom of the transcript. Called
   * again after every answer so the shopper can keep picking from the
   * knowledge base instead of having to think of wording themselves — and
   * re-called when /config resolves, since it may land after the panel opens.
   */
  function showSuggestions() {
    var old = body.querySelector('.sa-suggests');
    if (old) old.remove();

    if (!SUGGESTIONS.length) return;

    // The fan above already shows these products, with their photos and names,
    // and repeating them as text chips only pushed the questions off screen.
    // The fan is the product surface; these chips stay questions.
    var opening = !!body.querySelector('.sa-welcome');
    var wrap = el('div', 'sa-suggests');
    SUGGESTIONS.slice(0, opening && FEATURED.length >= 2 ? 2 : 4).forEach(function (q) {
      var chip = el('button', 'sa-suggest', q);
      chip.addEventListener('click', function () {
        wrap.remove();
        mode = 'faq';
        user(q);
        post({ intent: 'faq', message: q });
      });
      wrap.appendChild(chip);
    });
    body.appendChild(wrap);
    // On the opening screen the greeting is the point — scrolling to the
    // bottom pushed it out of sight behind the chips just added.
    body.scrollTop = opening ? 0 : body.scrollHeight;
  }
  function close() { panel.classList.remove('sa-open'); }

  launcher.addEventListener('click', function () {
    panel.classList.contains('sa-open') ? close() : open();
  });
  panel.querySelector('.sa-close').addEventListener('click', close);
  panel.querySelector('.sa-hist-btn').addEventListener('click', function () {
    this.blur();
    panel.classList.contains('sa-showhist') ? hideHistory() : showHistory();
  });
  panel.querySelector('.sa-new-btn').addEventListener('click', function () {
    this.blur();
    newChat();
  });
  panel.querySelector('.sa-expand').addEventListener('click', function () {
    panel.classList.toggle('sa-expanded');
    body.scrollTop = body.scrollHeight;
  });

  /**
   * Show only the buttons this shop has turned on.
   *
   * "Find a product" covers two ways of finding one — searching and browsing
   * collections — so it stays as long as either is on, and the step after the
   * tap adapts to which.
   */
  function applyActions() {
    panel.querySelectorAll('.sa-quick button').forEach(function (b) {
      var q = b.dataset.q;
      // Both of these are driven by their own config, not by this setting.
      if (q === 'wa' || q === 'human') return;
      var on = q === 'find' ? (ACTIONS.product || ACTIONS.collections) : ACTIONS[q] !== false;
      b.style.display = on ? '' : 'none';
    });
    updateQuickFade();
  }

  /* ---- The quick-action row scrolls sideways --------------------------
   * Eight buttons wrapped onto three lines and took half the panel. The fade
   * at the right edge is the only sign that the row continues, so it has to
   * appear exactly when it does — and go when the row has been scrolled to
   * the end, or when the merchant has turned enough buttons off that it fits.
   */
  var quickWrap = panel.querySelector('.sa-quickwrap');
  var quickRow = panel.querySelector('.sa-quick');

  /**
   * Arrows for anyone driving with a mouse.
   *
   * A fade says the row continues, but it does not say it can be moved — with
   * three buttons showing and five more past the edge, someone with no
   * touchscreen has no reason to try dragging a row of buttons. They are
   * hidden from assistive tech and from the tab order: keyboard users reach
   * the buttons themselves, and focusing one scrolls it into view already.
   */
  var CHEV = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>';

  function navButton(dir) {
    var b = el('button', 'sa-quick-nav sa-quick-' + (dir < 0 ? 'prev' : 'next'));
    b.type = 'button';
    b.innerHTML = CHEV;
    b.setAttribute('aria-hidden', 'true');
    b.tabIndex = -1;
    b.addEventListener('click', function () {
      // Most of a screenful, so a tap always lands on a fresh set of buttons
      // but never skips one clean past the edge.
      //
      // Assigned rather than scrollBy(): the animation comes from CSS
      // scroll-behavior, so where that is unsupported the row still moves
      // instead of silently doing nothing.
      var step = dir * Math.max(120, quickRow.clientWidth * 0.7);
      var max = quickRow.scrollWidth - quickRow.clientWidth;
      quickRow.scrollLeft = Math.max(0, Math.min(max, quickRow.scrollLeft + step));
      // Recomputed here rather than left to the scroll event alone: this is
      // the one case where the arrow that was just clicked may need to
      // disappear, and it should not depend on an event to do it.
      updateQuickFade();
    });
    return b;
  }

  var quickPrev = quickWrap ? quickWrap.appendChild(navButton(-1)) : null;
  var quickNext = quickWrap ? quickWrap.appendChild(navButton(1)) : null;

  function updateQuickFade() {
    if (!quickWrap || !quickRow) return;
    var more = quickRow.scrollWidth - quickRow.clientWidth - quickRow.scrollLeft > 2;
    var back = quickRow.scrollLeft > 2;
    quickWrap.classList.toggle('sa-more', more);
    quickWrap.classList.toggle('sa-back', back);
  }

  quickRow.addEventListener('scroll', updateQuickFade);
  window.addEventListener('resize', updateQuickFade);
  // The row is inside a panel that starts hidden, so it has no width to
  // measure until the panel opens — and the expand button changes that width.
  if (window.ResizeObserver) {
    new ResizeObserver(updateQuickFade).observe(quickRow);
  }

  function startProductSearch() {
    mode = 'product';
    textInput.placeholder = 'What are you looking for?';
    bot(productPrompt());
    textInput.focus();
  }

  function startCollectionBrowse() {
    mode = 'faq';
    user('Browse categories');
    post({ intent: 'collections' });
  }

  /**
   * Two ways in: describe it, or tap through the store's categories. When the
   * merchant has turned one of them off, go straight to the other rather than
   * asking a question with one answer.
   */
  function showFindChoice() {
    if (!ACTIONS.collections) return startProductSearch();
    if (!ACTIONS.product) return startCollectionBrowse();

    bot('How would you like to find it?');
    var wrap = el('div', 'sa-suggests');
    var b1 = el('button', 'sa-suggest', '🔍 Tell me what you want');
    var b2 = el('button', 'sa-suggest', '🗂️ Browse categories');
    b1.addEventListener('click', function () { wrap.remove(); startProductSearch(); });
    b2.addEventListener('click', function () { wrap.remove(); startCollectionBrowse(); });
    wrap.appendChild(b1); wrap.appendChild(b2);
    body.appendChild(wrap); body.scrollTop = body.scrollHeight;
  }

  panel.querySelectorAll('.sa-quick button').forEach(function (b) {
    b.addEventListener('click', function () {
      b.blur();
      var q = b.dataset.q;
      if (q === 'order') { showOrderChoice(); }
      else if (q === 'return') { showReturnStart(); }
      else if (q === 'cancel') { showCancelStart(); }
      else if (q === 'reorder') { showReorderStart(); }
      else if (q === 'wa') { if (waReady()) openWhatsApp('Hi, I need help.'); }
      else if (q === 'human') { offerHuman(); }
      else if (q === 'find') { showFindChoice(); }
      else { mode = 'faq'; textInput.placeholder = 'Ask anything…'; textInput.focus(); }
    });
  });

  sendBtn.addEventListener('click', sendText);
  textInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendText(); });

  /**
   * Build a form rendered as a card inside the transcript (rather than docked
   * at the bottom), so collecting details reads as part of the conversation.
   * `fields` is a list of {name, type, placeholder, value}.
   */
  function formCard(opts) {
    var card = el('form', 'sa-formcard');
    var head = el('div', 'sa-fc-head');
    head.appendChild(el('div', 'sa-fc-icon', opts.icon || '📦'));
    var htext = el('div', 'sa-fc-htext');
    htext.appendChild(el('div', 'sa-fc-title', opts.title));
    htext.appendChild(el('div', 'sa-fc-sub', opts.subtitle));
    head.appendChild(htext);
    card.appendChild(head);

    opts.fields.forEach(function (f) {
      var input = el('input', 'sa-fc-input');
      input.name = f.name;
      input.type = f.type || 'text';
      input.placeholder = f.placeholder;
      if (f.value) input.value = f.value;
      input.required = true;
      card.appendChild(input);
    });

    var actions = el('div', 'sa-fc-actions');
    var cancel = el('button', 'sa-fc-cancel', 'Cancel');
    cancel.type = 'button';
    var submit = el('button', 'sa-fc-submit', opts.cta);
    submit.type = 'submit';
    submit.style.background = ACCENT;
    submit.style.color = TEXTCOLOR;
    actions.appendChild(cancel);
    actions.appendChild(submit);
    card.appendChild(actions);

    // While the card is asking for details, the quick actions and saved
    // questions below it are noise — and one of them repeats the card's own
    // submit button.
    panel.classList.add('sa-forming');
    var sug = body.querySelector('.sa-suggests');
    if (sug) sug.remove();
    function done() { panel.classList.remove('sa-forming'); card.remove(); }

    cancel.addEventListener('click', function () { done(); showSuggestions(); });
    card.addEventListener('submit', function (e) {
      e.preventDefault();
      var values = {};
      var ok = true;
      opts.fields.forEach(function (f) {
        var v = card[f.name].value.trim();
        if (!v) ok = false;
        values[f.name] = v;
      });
      if (!ok) return;
      done();
      opts.onSubmit(values);
    });

    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
    return card;
  }

  function showOrderNumberForm() {
    formCard({
      icon: '📦',
      title: 'Track my order',
      subtitle: 'Please provide your information.',
      cta: 'Track my order',
      fields: [
        { name: 'orderName', placeholder: 'Order number' },
        { name: 'email', type: 'email', placeholder: 'Email used at checkout', value: lastEmail }
      ],
      onSubmit: function (v) {
        lastEmail = v.email;
        user('Track order ' + v.orderName);
        post({ intent: 'order', orderName: v.orderName, email: v.email });
      }
    });
  }

  function showEmailForm() {
    formCard({
      icon: '📧',
      title: 'Find my orders',
      subtitle: 'We’ll look up orders placed with this email.',
      cta: 'Find my orders',
      fields: [
        { name: 'email', type: 'email', placeholder: 'Email used at checkout', value: lastEmail }
      ],
      onSubmit: function (v) {
        lastEmail = v.email;
        user(v.email);
        post({ intent: 'orders_by_email', email: v.email });
      }
    });
  }

  function sendText() {
    var v = textInput.value.trim(); if (!v) return;
    user(v); textInput.value = '';
    post({ intent: mode, message: v });
  }

  function post(payload) {
    var typing = bot('', true);
    fetch(PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) {
        // A gateway timeout or crash arrives as an HTML page, and r.json()
        // throws with nothing to show for it. Say what actually came back —
        // the shopper still sees the same apology, but the store now has
        // something to act on.
        return r.text().then(function (raw) {
          try {
            return JSON.parse(raw);
          } catch (e) {
            console.error('[zappy] ' + r.status + ' from ' + PROXY + ': ' + raw.slice(0, 200));
            throw e;
          }
        });
      })
      .then(function (data) {
        typing.remove();
        var row = bot(data.text || 'Sorry, something went wrong.');
        if (data.kind === 'order_status' && data.timeline && data.timeline.length) {
          renderTimeline(data.timeline, data.trackingUrl);
        }
        if (data.kind === 'order_list' && data.orders && data.orders.length) renderOrderList(data.orders);
        if (data.kind === 'recommend' && data.products && data.products.length) renderProducts(data.products);
        if (data.kind === 'collections' && data.collections && data.collections.length) renderCollections(data.collections);
        // Only answers the model actually composed are worth rating. An order
        // lookup either found the order or did not — a thumbs-down there tells
        // the merchant nothing they can fix.
        if (data.logId) askRating(row, data.logId);
        // When the assistant could not help, offer a person. WhatsApp first
        // where the shop has it — it is the faster route — and the support
        // email otherwise, so no shop is left without one.
        var stuck = data.kind === 'unresolved' || data.kind === 'limit' ||
          data.kind === 'recommend_locked' || data.kind === 'error';
        if (stuck) {
          if (waReady()) offerWhatsApp(payload.message || 'my question');
          else if (SUPPORT_EMAIL) offerHuman(payload.message || '');
        }
        // Offer the saved questions again so the next question is one tap.
        showSuggestions();
      })
      .catch(function () {
        typing.remove(); bot('Sorry, I could not reach support right now.');
        if (waReady()) offerWhatsApp(payload.message || 'my question');
      });
  }

  /* ---- Returns ------------------------------------------------------------
   * Two steps: find the order, then pick items and a reason. The request is
   * recorded for the merchant to action — nothing is refunded automatically.
   */
  var RETURN_URL = PROXY.replace(/\/query$/, '/return');

  function postReturn(payload) {
    var typing = bot('', true);
    return fetch(RETURN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) { typing.remove(); return data; })
      .catch(function () {
        typing.remove();
        bot('Sorry, I could not reach the store right now. Please try again.');
        return null;
      });
  }

  function showReturnStart() {
    bot('I can start a return for you. Which order is it for?');
    formCard({
      icon: '↩️',
      title: 'Return an item',
      subtitle: 'Find your order first.',
      cta: 'Find order',
      fields: [
        { name: 'orderName', placeholder: 'Order number' },
        { name: 'email', type: 'email', placeholder: 'Email used at checkout', value: lastEmail }
      ],
      onSubmit: function (v) {
        lastEmail = v.email;
        user('Return from order ' + v.orderName);
        postReturn({ action: 'lookup', orderName: v.orderName, email: v.email })
          .then(function (data) {
            if (!data) return;
            if (data.kind !== 'return_items') { bot(data.text || 'Sorry, something went wrong.'); showSuggestions(); return; }
            bot(data.text);
            showReturnItems(data, v.orderName, v.email);
          });
      }
    });
  }

  /**
   * Shrink a photo in the browser before it is uploaded. Phone cameras produce
   * several megabytes; the store only needs enough detail to see the damage,
   * and the server caps what it will accept anyway.
   */
  function compressImage(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read failed')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('decode failed')); };
        img.onload = function () {
          var w = img.width, h = img.height;
          if (w > h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
          else if (h >= w && h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  var MAX_PHOTOS = 2;

  /** Photo picker shown when the shopper says something arrived damaged. */
  function photoPicker(photos) {
    var wrap = el('div', 'sa-photos');
    var strip = el('div', 'sa-photo-strip');
    var input = el('input', 'sa-photo-input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;

    var addBtn = el('button', 'sa-photo-add', '📷 Add photo');
    addBtn.type = 'button';
    var hint = el('div', 'sa-photo-hint', 'Photos help the store see the damage. Up to ' + MAX_PHOTOS + '.');

    function redraw() {
      strip.innerHTML = '';
      photos.forEach(function (src, i) {
        var thumb = el('div', 'sa-photo-thumb');
        thumb.style.backgroundImage = 'url(' + src + ')';
        var rm = el('button', 'sa-photo-rm', '×');
        rm.type = 'button';
        rm.setAttribute('aria-label', 'Remove photo');
        rm.addEventListener('click', function () { photos.splice(i, 1); redraw(); });
        thumb.appendChild(rm);
        strip.appendChild(thumb);
      });
      addBtn.style.display = photos.length >= MAX_PHOTOS ? 'none' : '';
    }

    addBtn.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || [], 0, MAX_PHOTOS - photos.length);
      addBtn.disabled = true;
      Promise.all(files.map(function (f) { return compressImage(f, 900, 0.65).catch(function () { return null; }); }))
        .then(function (results) {
          results.forEach(function (src) { if (src) photos.push(src); });
          addBtn.disabled = false;
          input.value = '';
          redraw();
        });
    });

    wrap.appendChild(strip);
    wrap.appendChild(addBtn);
    wrap.appendChild(hint);
    wrap.appendChild(input);
    redraw();
    return wrap;
  }

  function showReturnItems(data, orderName, email) {
    panel.classList.add('sa-forming');
    var card = el('form', 'sa-formcard');

    var head = el('div', 'sa-fc-head');
    head.appendChild(el('div', 'sa-fc-icon', '↩️'));
    var htext = el('div', 'sa-fc-htext');
    htext.appendChild(el('div', 'sa-fc-title', 'Choose items'));
    htext.appendChild(el('div', 'sa-fc-sub', 'Select what you want to return from ' + data.orderName + '.'));
    head.appendChild(htext);
    card.appendChild(head);

    var list = el('div', 'sa-ret-items');
    data.items.forEach(function (it) {
      var row = el('label', 'sa-ret-item');
      var cb = el('input', 'sa-ret-check');
      cb.type = 'checkbox';
      cb.value = it.lineItemId;
      row.appendChild(cb);

      if (it.image) {
        var img = el('span', 'sa-ret-img');
        img.style.backgroundImage = 'url(' + it.image + ')';
        row.appendChild(img);
      }

      var info = el('span', 'sa-ret-info');
      info.appendChild(el('span', 'sa-ret-title', it.title));
      if (it.variantTitle) info.appendChild(el('span', 'sa-ret-variant', it.variantTitle));
      row.appendChild(info);

      // Only offer a quantity picker where there is a choice to make.
      if (it.quantity > 1) {
        var qty = el('select', 'sa-ret-qty');
        for (var n = 1; n <= it.quantity; n++) {
          var opt = el('option', '', String(n));
          opt.value = String(n);
          qty.appendChild(opt);
        }
        qty.setAttribute('data-for', it.lineItemId);
        row.appendChild(qty);
      }

      list.appendChild(row);
    });
    card.appendChild(list);

    var reason = el('select', 'sa-fc-input');
    var ph = el('option', '', 'Why are you returning this?');
    ph.value = '';
    reason.appendChild(ph);
    (data.reasons || []).forEach(function (r) {
      var o = el('option', '', r);
      o.value = r;
      reason.appendChild(o);
    });
    card.appendChild(reason);

    // Photos only make sense for damage, so the picker appears with that reason
    // rather than asking every shopper for one.
    var photos = [];
    if (PHOTOS_ENABLED) {
      var picker = photoPicker(photos);
      picker.style.display = 'none';
      card.appendChild(picker);
      reason.addEventListener('change', function () {
        var wantsPhotos = /damag|defect|wrong item/i.test(reason.value);
        picker.style.display = wantsPhotos ? '' : 'none';
        if (!wantsPhotos) photos.length = 0;
      });
    }

    var note = el('input', 'sa-fc-input');
    note.type = 'text';
    note.placeholder = 'Anything else we should know? (optional)';
    card.appendChild(note);

    var err = el('div', 'sa-fc-err');
    err.style.display = 'none';
    card.appendChild(err);

    var actions = el('div', 'sa-fc-actions');
    var cancel = el('button', 'sa-fc-cancel', 'Cancel');
    cancel.type = 'button';
    var submit = el('button', 'sa-fc-submit', 'Request return');
    submit.type = 'submit';
    submit.style.background = ACCENT;
    submit.style.color = TEXTCOLOR;
    actions.appendChild(cancel);
    actions.appendChild(submit);
    card.appendChild(actions);

    function done() { panel.classList.remove('sa-forming'); card.remove(); }
    cancel.addEventListener('click', function () { done(); showSuggestions(); });

    card.addEventListener('submit', function (e) {
      e.preventDefault();
      var chosen = [];
      card.querySelectorAll('.sa-ret-check').forEach(function (cb) {
        if (!cb.checked) return;
        var sel = card.querySelector('.sa-ret-qty[data-for="' + cb.value + '"]');
        chosen.push({ lineItemId: cb.value, quantity: sel ? Number(sel.value) : 1 });
      });
      if (!chosen.length) { err.textContent = 'Choose at least one item.'; err.style.display = ''; return; }
      if (!reason.value) { err.textContent = 'Choose a reason for the return.'; err.style.display = ''; return; }

      done();
      user('Return ' + chosen.length + ' item' + (chosen.length > 1 ? 's' : ''));
      postReturn({
        action: 'submit',
        orderName: orderName,
        email: email,
        items: chosen,
        reason: reason.value,
        note: note.value,
        photos: photos,
      }).then(function (res) {
        if (!res) return;
        bot(res.text || 'Your request has been sent.');
        showSuggestions();
      });
    });

    var sug = body.querySelector('.sa-suggests');
    if (sug) sug.remove();
    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
  }

  /* ---- Cancel and buy-again ----------------------------------------------
   * Both start from the same order lookup. Cancelling is recorded for the
   * merchant; buying again needs nothing from them and goes straight to a cart.
   */
  var ACTION_URL = PROXY.replace(/\/query$/, '/order-action');

  function postAction(payload) {
    var typing = bot('', true);
    return fetch(ACTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) { typing.remove(); return data; })
      .catch(function () {
        typing.remove();
        bot('Sorry, I could not reach the store right now. Please try again.');
        return null;
      });
  }

  function orderLookupCard(opts) {
    formCard({
      icon: opts.icon,
      title: opts.title,
      subtitle: opts.subtitle,
      cta: opts.cta,
      fields: [
        { name: 'orderName', placeholder: 'Order number' },
        { name: 'email', type: 'email', placeholder: 'Email used at checkout', value: lastEmail }
      ],
      onSubmit: function (v) {
        lastEmail = v.email;
        user(opts.userLine(v.orderName));
        opts.onFound(v);
      }
    });
  }

  function showCancelStart() {
    bot('I can ask the store to cancel an order. Which one?');
    orderLookupCard({
      icon: '🚫',
      title: 'Cancel an order',
      subtitle: 'Find your order first.',
      cta: 'Find order',
      userLine: function (n) { return 'Cancel order ' + n; },
      onFound: function (v) {
        postAction({ action: 'cancel_lookup', orderName: v.orderName, email: v.email })
          .then(function (data) {
            if (!data) return;
            if (data.kind !== 'cancel_confirm') { bot(data.text || 'Sorry, something went wrong.'); showSuggestions(); return; }
            bot(data.text);
            showCancelReason(data, v.orderName, v.email);
          });
      }
    });
  }

  function showCancelReason(data, orderName, email) {
    panel.classList.add('sa-forming');
    var card = el('form', 'sa-formcard');

    var head = el('div', 'sa-fc-head');
    head.appendChild(el('div', 'sa-fc-icon', '🚫'));
    var htext = el('div', 'sa-fc-htext');
    htext.appendChild(el('div', 'sa-fc-title', 'Cancel ' + data.orderName));
    htext.appendChild(el('div', 'sa-fc-sub', 'The store will confirm by email.'));
    head.appendChild(htext);
    card.appendChild(head);

    var reason = el('select', 'sa-fc-input');
    var ph = el('option', '', 'Why are you cancelling?');
    ph.value = '';
    reason.appendChild(ph);
    (data.reasons || []).forEach(function (r) {
      var o = el('option', '', r);
      o.value = r;
      reason.appendChild(o);
    });
    card.appendChild(reason);

    var note = el('input', 'sa-fc-input');
    note.type = 'text';
    note.placeholder = 'Anything else we should know? (optional)';
    card.appendChild(note);

    var err = el('div', 'sa-fc-err');
    err.style.display = 'none';
    card.appendChild(err);

    var actions = el('div', 'sa-fc-actions');
    var cancelBtn = el('button', 'sa-fc-cancel', 'Never mind');
    cancelBtn.type = 'button';
    var submit = el('button', 'sa-fc-submit', 'Request cancellation');
    submit.type = 'submit';
    submit.style.background = ACCENT;
    submit.style.color = TEXTCOLOR;
    actions.appendChild(cancelBtn);
    actions.appendChild(submit);
    card.appendChild(actions);

    function done() { panel.classList.remove('sa-forming'); card.remove(); }
    cancelBtn.addEventListener('click', function () { done(); showSuggestions(); });

    card.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!reason.value) { err.textContent = 'Choose a reason.'; err.style.display = ''; return; }
      done();
      user(reason.value);
      postAction({
        action: 'cancel_submit',
        orderName: orderName,
        email: email,
        reason: reason.value,
        note: note.value,
      }).then(function (res) {
        if (!res) return;
        bot(res.text || 'Your request has been sent.');
        showSuggestions();
      });
    });

    var sug = body.querySelector('.sa-suggests');
    if (sug) sug.remove();
    body.appendChild(card);
    body.scrollTop = body.scrollHeight;
  }

  function showReorderStart() {
    bot('I can put a past order back in your cart. Which one?');
    orderLookupCard({
      icon: '🛒',
      title: 'Buy again',
      subtitle: 'Find the order you want to repeat.',
      cta: 'Find order',
      userLine: function (n) { return 'Buy order ' + n + ' again'; },
      onFound: function (v) {
        postAction({ action: 'reorder', orderName: v.orderName, email: v.email })
          .then(function (data) {
            if (!data) return;
            bot(data.text || 'Sorry, something went wrong.');
            if (data.kind === 'reorder' && data.cartUrl) {
              var go = el('button', 'sa-cart-btn', '🛒 Go to cart');
              go.style.background = ACCENT;
              go.style.color = TEXTCOLOR;
              go.addEventListener('click', function () { window.top.location.href = data.cartUrl; });
              body.appendChild(go);
            }
            showSuggestions();
          });
      }
    });
  }

  function showOrderChoice() {
    bot('How would you like to track your order?');
    var wrap = el('div', 'sa-suggests');
    var b1 = el('button', 'sa-suggest', '🔢 I have my order number');
    var b2 = el('button', 'sa-suggest', '📧 Find my orders by email');
    b1.addEventListener('click', function () { wrap.remove(); showOrderNumberForm(); });
    b2.addEventListener('click', function () { wrap.remove(); showEmailForm(); });
    wrap.appendChild(b1); wrap.appendChild(b2);
    body.appendChild(wrap); body.scrollTop = body.scrollHeight;
  }

  function renderOrderList(orders) {
    var wrap = el('div', 'sa-products');
    orders.forEach(function (o) {
      var card = el('button', 'sa-order-item');
      card.innerHTML = '<div class="sa-oi-left"><div class="sa-oi-name">' + escapeHtml(o.name) + '</div>' +
        '<div class="sa-oi-date">' + fmtDate(o.createdAt) + '</div></div>' +
        '<div class="sa-oi-status">' + escapeHtml((o.fulfillmentStatus || '').toLowerCase()) + ' ›</div>';
      card.addEventListener('click', function () {
        user('Check ' + o.name);
        post({ intent: 'order', orderName: o.name, email: lastEmail });
      });
      wrap.appendChild(card);
    });
    body.appendChild(wrap); body.scrollTop = body.scrollHeight;
  }

  function renderTimeline(steps, trackingUrl) {
    var card = el('div', 'sa-timeline');
    var row = el('div', 'sa-tl-row');
    steps.forEach(function (s, i) {
      var col = el('div', 'sa-tl-step' + (s.done ? ' sa-tl-done' : '') + (s.current ? ' sa-tl-current' : ''));
      var dot = el('div', 'sa-tl-dot', s.done ? '✓' : '');
      var lbl = el('div', 'sa-tl-label', s.label);
      var dt = el('div', 'sa-tl-date', s.date ? fmtDate(s.date) : '');
      if (i > 0) col.appendChild(el('div', 'sa-tl-line' + (s.done ? ' sa-tl-line-done' : '')));
      col.appendChild(dot); col.appendChild(lbl); col.appendChild(dt);
      row.appendChild(col);
    });
    card.appendChild(row);
    if (trackingUrl) {
      var link = el('a', 'sa-tl-track', 'Track package →');
      link.href = trackingUrl; link.target = '_blank'; link.rel = 'noopener';
      card.appendChild(link);
    }
    body.appendChild(card); body.scrollTop = body.scrollHeight;
  }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch (e) { return ''; }
  }

  function renderProducts(products) {
    var wrap = el('div', 'sa-products');
    products.forEach(function (p) {
      var card = el('a', 'sa-card'); card.href = p.url; card.target = '_top';
      var imgHtml = p.image
        ? '<div class="sa-card-img" style="background-image:url(' + p.image + ')"></div>'
        : '<div class="sa-card-img sa-card-noimg">' + escapeHtml((p.title || '?').charAt(0).toUpperCase()) + '</div>';
      card.innerHTML = imgHtml +
        '<div class="sa-card-info"><div class="sa-card-title">' + escapeHtml(p.title) + '</div>' +
        '<div class="sa-card-price">' + escapeHtml(p.price || '') + '</div></div>';
      wrap.appendChild(card);
    });
    body.appendChild(wrap); body.scrollTop = body.scrollHeight;
  }

  /* ---- Was that answer any good? -----------------------------------------
   * The merchant otherwise only sees our own opinion of whether we answered.
   * One tap from the shopper is the only honest measure, so it is asked
   * quietly, once, under the answer — never as a popup or a required step.
   */
  var FEEDBACK_URL = PROXY.replace(/\/query$/, '/feedback');

  function askRating(row, logId) {
    if (!row || !logId) return;
    var wrap = el('div', 'sa-rate');
    wrap.appendChild(el('span', 'sa-rate-q', 'Was this helpful?'));

    function send(rating) {
      // Replace the buttons immediately: the shopper has done their part, and
      // waiting on the network to say thank you would be strange.
      wrap.innerHTML = '';
      wrap.appendChild(el('span', 'sa-rate-done', rating === 'up' ? 'Thanks! 🙏' : 'Thanks — we’ll work on that.'));
      fetch(FEEDBACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: logId, rating: rating }),
      }).catch(function () { /* a lost rating is not worth telling anyone about */ });
    }

    [['up', '👍'], ['down', '👎']].forEach(function (pair) {
      var b = el('button', 'sa-rate-btn', pair[1]);
      b.type = 'button';
      b.setAttribute('aria-label', pair[0] === 'up' ? 'This answer helped' : 'This answer did not help');
      b.addEventListener('click', function () { send(pair[0]); });
      wrap.appendChild(b);
    });

    row.appendChild(wrap);
    body.scrollTop = body.scrollHeight;
  }

  /**
   * The store's categories as tappable cards. Tapping one asks for its
   * products rather than sending the shopper out of the chat — leaving the
   * conversation is what the widget exists to avoid.
   */
  function renderCollections(collections) {
    var wrap = el('div', 'sa-products');
    collections.forEach(function (c) {
      var card = el('button', 'sa-card sa-col-card');
      var imgHtml = c.image
        ? '<div class="sa-card-img" style="background-image:url(' + encodeURI(c.image) + ')"></div>'
        : '<div class="sa-card-img sa-card-noimg">' + escapeHtml((c.title || '?').charAt(0).toUpperCase()) + '</div>';
      card.innerHTML = imgHtml +
        '<div class="sa-card-info"><div class="sa-card-title">' + escapeHtml(c.title) + '</div>' +
        '<div class="sa-card-price">' + escapeHtml(String(c.count || '')) + ' items</div></div>';
      card.addEventListener('click', function () {
        user(c.title);
        post({ intent: 'collection_products', handle: c.handle });
      });
      wrap.appendChild(card);
    });
    body.appendChild(wrap); body.scrollTop = body.scrollHeight;
  }

  /**
   * Hand the shopper to a person.
   *
   * The address is shown rather than only linked: plenty of people are not
   * signed in to a mail client in the browser, and a mailto: that opens
   * nothing is a dead end. Tapping it still composes a message for anyone who
   * does have one.
   */
  function offerHuman(question) {
    if (!SUPPORT_EMAIL) return;
    bot('You can reach our team at ' + SUPPORT_EMAIL + ' and someone will get back to you.');
    var link = el('a', 'sa-human-btn', '✉️ Email ' + SUPPORT_EMAIL);
    link.href = 'mailto:' + SUPPORT_EMAIL +
      (question ? '?subject=' + encodeURIComponent('Question about my order') +
        '&body=' + encodeURIComponent(question) : '');
    link.target = '_top';
    body.appendChild(link);
    body.scrollTop = body.scrollHeight;
  }

  function offerWhatsApp(question) {
    var btn = el('button', 'sa-wa-btn', '💬 Continue on WhatsApp');
    btn.addEventListener('click', function () { openWhatsApp(question); });
    body.appendChild(btn); body.scrollTop = body.scrollHeight;
  }
  function openWhatsApp(text) {
    var url = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text);
    var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  function fmtTime() {
    try {
      return new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  /**
   * Wrap a bubble in a row so a caption can sit under it. Typing indicators get
   * no caption — they are replaced by the real message a moment later.
   */
  function addMessage(cls, text, caption, isTyping) {
    clearWelcome();
    var row = el('div', 'sa-row ' + cls);
    var m = el('div', 'sa-msg ' + cls + (isTyping ? ' sa-typing' : ''), isTyping ? '' : text);
    if (isTyping) m.innerHTML = '<span></span><span></span><span></span>';
    row.appendChild(m);
    if (caption) row.appendChild(el('div', 'sa-meta', caption + ' · ' + fmtTime()));
    if (!isTyping) record(cls === 'sa-user' ? 'user' : 'bot', text);
    body.appendChild(row);
    body.scrollTop = body.scrollHeight;
    // Callers remove the typing indicator, so hand back the row for both cases.
    return row;
  }

  function bot(text, typing) {
    return addMessage('sa-bot', text, typing ? '' : 'Automated', !!typing);
  }
  function user(text) { return addMessage('sa-user', text, 'Sent', false); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null && text !== '') e.textContent = text; return e; }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
})();
