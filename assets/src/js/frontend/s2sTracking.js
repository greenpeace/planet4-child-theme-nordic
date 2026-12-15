/**
 * S2S Cross-Domain Tracking Bridge (Parent Window)
 * Enqueued as a deferred script in WordPress to pass visitor tracking data
 * to the Paygate donation iframe and forward payment confirmations to GTM.
 */
(function () {
  // Guard against double-initialization if the script is ever included more than once
  if (window._gpParentBridgeInitialized) return;
  window._gpParentBridgeInitialized = true;

  // Set to true only during local/staging debugging; keep false in production
  var DEBUG = false;
  // Exact origin allowed to request tracking data via the "childReady" handshake
  var ALLOWED_CHILD_ORIGINS = [
    'https://greenpeace-v2.paygate2.dk',
    'https://greenpeace-v2-test.paygate2.dk'
  ];

  // Helper for optional debug logging; exits immediately when DEBUG is false
  function logDebug(msg, data) {
    if (!DEBUG) return;
    var time = Math.round(performance.now()) + 'ms';
    if (data !== undefined) {
      //console.log('[GP-Debug ' + time + '] ' + msg, data);
    } else {
      //console.log('[GP-Debug ' + time + '] ' + msg);
    }
  }

  logDebug('1. Script loaded in body (readyState: ' + document.readyState + ')');

  // Reads and URL-decodes a browser cookie by name
  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[2]) : '';
  }

  // Generates a random v4 UUID fallback when no existing visitor ID is found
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

  // Resolves the visitor's anonymous ID in priority order:
  // 1) gp_anonymous_id cookie -> 2) GTM dataLayer uuid4 -> 3) global var -> 4) new UUID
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

  // Reads a UTM value persisted in localStorage, falling back to the current URL query string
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

  // Retrieves the first-touch referrer stored by Stape/Mixpanel, or falls back to document.referrer
  function getInitialReferrer() {
    var cookieRef = getCookie('stape_mixpanel_initial_referrer');
    if (cookieRef) return cookieRef;
    return document.referrer || '';
  }

  // Builds the tracking payload object sent back to the verified Paygate iframe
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

  // Checks whether a hostname matches rootDomain exactly or is one of its subdomains
  function isAllowedDomain(hostname, rootDomain) {
    if (hostname === rootDomain) return true;
    var suffix = '.' + rootDomain;
    return hostname.slice(-suffix.length) === suffix;
  }

  // Helper to verify whether an event origin is in our approved Paygate list
  function isAllowedChildOrigin(origin) {
    return ALLOWED_CHILD_ORIGINS.indexOf(origin) !== -1;
  }

  // Attaches a cross-origin message listener to the parent window
  function attachListener() {
    logDebug('2. Listener attached to window');

    window.addEventListener('message', function (event) {
      if (!event) return;
      if (!event.data) return;

      // 1. Reepay / Frisbii payment confirmation listener
      // Accepts messages only from Paygate or official reepay.com / frisbii.com domains
      var isReepayOrigin = false;
      if (isAllowedChildOrigin(event.origin)) {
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
        // Event code 6 indicates a completed payment; forward to GTM dataLayer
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

      // 2. Handshake with the donation iframe ("childReady")
      // Replies directly to event.source with "parentReady" and the tracking payload
      if (event.data === 'childReady') {
        if (!isAllowedChildOrigin(event.origin)) {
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

  // Attach immediately: WordPress "defer" already runs this after HTML parsing,
  // and window is always available without waiting for DOMContentLoaded
  attachListener();
})();