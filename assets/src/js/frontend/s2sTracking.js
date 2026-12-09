//S2S tracking as deffered script

(function () {
  if (window._gpParentBridgeInitialized) return;
  window._gpParentBridgeInitialized = true;

  /* Change to true for console testing logs, false for live production */
  var DEBUG = true;
  var ALLOWED_CHILD_ORIGIN = 'https://greenpeace-v2.paygate2.dk';

  function logDebug(msg, data) {
    if (!DEBUG) return;
    var time = Math.round(performance.now()) + 'ms';
    if (data !== undefined) {
      console.log('[GP-Debug ' + time + '] ' + msg, data);
    } else {
      console.log('[GP-Debug ' + time + '] ' + msg);
    }
  }

  logDebug('1. Script loaded in body (readyState: ' + document.readyState + ')');

  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[2]) : '';
  }

  function generateUUID() {
    if (window.crypto) {
      if (typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    }
    var array = new Uint8Array(16);
    try {
      window.crypto.getRandomValues(array);
    } catch (e) {
      return '';
    }
    array[6] = (array[6] & 0x0f) | 0x40;
    array[8] = (array[8] & 0x3f) | 0x80;
    var pad = function (num) {
      return (num < 16 ? '0' : '') + num.toString(16);
    };
    var uuid = '';
    for (var i = 0; i < 16; i++) {
      if (i === 4 || i === 6 || i === 8 || i === 10) uuid += '-';
      uuid += pad(array[i]);
    }
    return uuid;
  }

  function getAnonymousId() {
    var anonId = getCookie('gp_anonymous_id');
    if (!anonId) {
      if (window.google_tag_manager) {
        if (window.google_tag_manager['GTM-W3S57FK']) {
          try {
            anonId = window.google_tag_manager['GTM-W3S57FK'].dataLayer.get('uuid4');
          } catch (e) {}
        }
      }
    }
    if (!anonId) {
      if (typeof window.gp_anonymous_id === 'string') {
        anonId = window.gp_anonymous_id;
      }
    }
    if (!anonId) {
      logDebug('Note: No cookie/GTM ID found yet — using generateUUID() fallback');
      anonId = generateUUID();
    }
    return anonId || '';
  }

  function getUtmParam(storageKey, urlParamName, searchParams) {
    var value = '';
    try {
      value = window.localStorage.getItem(storageKey) || '';
    } catch (e) {}
    if (!value) {
      if (searchParams) {
        value = searchParams.get(urlParamName) || '';
      }
    }
    return value;
  }

  function getInitialReferrer() {
    var cookieRef = getCookie('stape_mixpanel_initial_referrer');
    if (cookieRef) return cookieRef;
    return document.referrer || '';
  }

  function buildParentTrackingPayload() {
    var searchParams = null;
    try {
      searchParams = new URLSearchParams(window.location.search);
    } catch (e) {}

    return {
      event: 'gpParentTrackingData',
      gp_anonymous_id: getAnonymousId(),
      utm_source: getUtmParam('gtm_utm_source', 'utm_source', searchParams),
      utm_medium: getUtmParam('gtm_utm_medium', 'utm_medium', searchParams),
      utm_campaign: getUtmParam('gtm_utm_campaign', 'utm_campaign', searchParams),
      utm_content: getUtmParam('gtm_utm_content', 'utm_content', searchParams),
      utm_term: getUtmParam('gtm_utm_term', 'utm_term', searchParams),
      stape_mixpanel_initial_referrer: getInitialReferrer()
    };
  }

  function isAllowedDomain(hostname, rootDomain) {
    if (hostname === rootDomain) return true;
    var suffix = '.' + rootDomain;
    return hostname.slice(-suffix.length) === suffix;
  }

  function attachListener() {
    logDebug('2. Deferred listener attached (DOMContentLoaded)');

    window.addEventListener('message', function (event) {
      if (!event) return;
      if (!event.data) return;

      /* 1. Reepay / Frisbii payment confirmation listener */
      var isReepayOrigin = false;
      if (event.origin === ALLOWED_CHILD_ORIGIN) {
        isReepayOrigin = true;
      } else {
        try {
          var originHost = new URL(event.origin).hostname;
          if (isAllowedDomain(originHost, 'reepay.com') || isAllowedDomain(originHost, 'frisbii.com')) {
            isReepayOrigin = true;
          }
        } catch (e) {}
      }

      if (isReepayOrigin) {
        var data = event.data;
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch (e) {}
        }
        if (data) {
          if (data.event === 6 || data.event === '6') {
            logDebug('4. Payment confirmed (event 6) from ' + event.origin + ' -> Pushing confirmPayment to dataLayer', data);
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({
              event: 'confirmPayment',
              platform: 'frisbii'
            });
          }
        }
      }

      /* 2. Handshake with the donation iframe ("childReady") */
      if (event.data === 'childReady') {
        if (event.origin !== ALLOWED_CHILD_ORIGIN) {
          logDebug('WARNING: Blocked childReady from untrusted origin: ' + event.origin);
          return;
        }

        if (event.source) {
          var payload = buildParentTrackingPayload();
          logDebug('3. Received childReady from ' + event.origin + ' -> Sending parentReady & payload:', payload);
          event.source.postMessage('parentReady', event.origin);
          event.source.postMessage(payload, event.origin);
        }
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachListener);
  } else {
    attachListener();
  }
})();