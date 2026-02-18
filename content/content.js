/**
 * Voice Out Loud Content Script
 * Injected into Facebook and X/Twitter pages to detect posts and add voice playback functionality.
 * Voice selection happens in the extension popup; clicking the speaker button immediately plays
 * using the saved preference — no per-click dropdown is shown.
 */

// Platform detection
const VOL_PLATFORM = window.location.hostname.includes('facebook.com') ||
                     window.location.hostname.includes('fb.com')
  ? 'facebook'
  : 'twitter';

// ========================================
// Helper Functions for Text/Profile Extraction
// ========================================

/**
 * Extract text content from a post element
 * @param {HTMLElement} postEl - The post container element
 * @returns {string} The post's text content
 */
function volExtractText(postEl) {
  if (VOL_PLATFORM === 'facebook') {
    // Facebook: main text is typically in a div with data-ad-preview or the first text container
    const textContainer = postEl.querySelector('[data-ad-preview], [role="main"]');
    if (textContainer) {
      return textContainer.textContent.trim();
    }
    // Fallback: get all text from the post
    return postEl.textContent.trim();
  } else if (VOL_PLATFORM === 'twitter') {
    // X/Twitter: main text is in the tweet text container
    const tweetText = postEl.querySelector('[data-testid="tweetText"]');
    if (tweetText) {
      return tweetText.textContent.trim();
    }
    // Fallback: look for any paragraph tags
    const para = postEl.querySelector('p');
    if (para) {
      return para.textContent.trim();
    }
    return postEl.textContent.trim();
  }
  return '';
}

/**
 * Extract profile/author name from a post element
 * @param {HTMLElement} postEl - The post container element
 * @param {boolean} [forSeries=false] - If true, prefer the user name over the group name
 * @returns {string} The profile name
 */
function volExtractProfileName(postEl, forSeries = false) {
  if (VOL_PLATFORM === 'facebook') {
    // Facebook: profile name is usually in a link or header area
    const nameLink = postEl.querySelector('[data-testid="post_profile_header_name"]');
    if (nameLink) {
      return nameLink.textContent.trim();
    }

    // For series mode, try to find actual user name instead of group name
    if (forSeries) {
      const header = postEl.querySelector('header');
      if (header) {
        // Try h3 or h4 links (often the user name in group posts)
        const userLink = header.querySelector('h3 a') || header.querySelector('h4 a');
        if (userLink && userLink.textContent.trim()) {
          return userLink.textContent.trim();
        }

        // Try to find the first user profile link (not group link)
        const links = header.querySelectorAll('a');
        for (let link of links) {
          const href = link.getAttribute('href') || '';
          const text = link.textContent.trim();
          // Prefer links that don't point to groups and have text
          if (text && !href.includes('/groups/')) {
            return text;
          }
        }

        // Fall back to first strong or any link
        const name = header.querySelector('strong') || header.querySelector('a');
        if (name) {
          return name.textContent.trim();
        }
      }
    } else {
      // Standard behavior: look for the first strong tag or link in header
      const header = postEl.querySelector('header');
      if (header) {
        const name = header.querySelector('strong') || header.querySelector('a');
        if (name) {
          return name.textContent.trim();
        }
      }
    }
    return 'Unknown';
  } else if (VOL_PLATFORM === 'twitter') {
    // X/Twitter: profile name is in the header with data-testid="User-Name"
    const nameEl = postEl.querySelector('[data-testid="User-Name"]');
    if (nameEl) {
      return nameEl.textContent.trim();
    }
    // Fallback: look for a link with profile info
    const profileLink = postEl.querySelector('a[href*="/"]');
    if (profileLink) {
      return profileLink.textContent.trim();
    }
    return 'Unknown';
  }
  return 'Unknown';
}

/**
 * Scan DOM for posts containing a specific hashtag
 * @param {string} hashtag - The hashtag to search for (without #)
 * @returns {Array} Array of post objects with {profileName, text}
 */
function volGetHashtagPosts(hashtag) {
  const posts = [];
  const selector = VOL_PLATFORM === 'facebook'
    ? 'div[role="article"]'
    : 'article[data-testid="tweet"]';

  const postElements = document.querySelectorAll(selector);

  postElements.forEach(postEl => {
    const text = volExtractText(postEl);
    // Check if post contains the hashtag (case-insensitive)
    if (text.toLowerCase().includes(`#${hashtag.toLowerCase()}`)) {
      // For hashtag series, use forSeries=true to extract user name instead of group name
      const profileName = volExtractProfileName(postEl, true);
      posts.push({ profileName, text });
    }
  });

  return posts;
}

// ========================================
// Dark Mode Detection
// ========================================

/**
 * Detect if the page is in dark mode.
 * Prioritizes site-specific checks over OS-level prefers-color-scheme.
 * @returns {boolean} True if dark mode is detected
 */
function volIsDarkMode() {
  const html = document.documentElement;
  const body = document.body;

  // Facebook: check for dark mode class
  if (html.classList.contains('__fb-dark-mode')) {
    return true;
  }

  // Twitter/X: check data attributes
  if (html.getAttribute('data-color-mode') === 'dark' ||
      body.getAttribute('data-color-mode') === 'dark' ||
      html.getAttribute('data-theme') === 'dark' ||
      body.getAttribute('data-theme') === 'dark') {
    return true;
  }

  // Twitter/X: detect dark or dim mode via background color
  // "Lights out" = rgb(0, 0, 0), "Dim" = rgb(21, 32, 43)
  const bodyBgColor = window.getComputedStyle(body).backgroundColor;
  const match = bodyBgColor.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (match) {
    const [, r, g, b] = match.map(Number);
    // If average brightness is below 50, it's a dark background
    if ((r + g + b) / 3 < 50) {
      return true;
    }
  }

  // Fallback: OS-level dark mode preference
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return true;
  }

  return false;
}

// ========================================
// Floating Playback Control Bar
// ========================================

/**
 * Create and show the floating playback control bar for single-post mode.
 * Provides pause/resume, speed up/down, and stop controls.
 * The returned element is removed automatically when speech ends naturally.
 * @returns {HTMLElement} The bar element
 */
function volShowPlaybackBar() {
  // Remove any existing playback bar (e.g. user clicked another post)
  const existing = document.querySelector('.vol-playback-bar');
  if (existing) existing.remove();

  const bar = document.createElement('div');
  bar.className = 'vol-playback-bar';

  // ── Status label ──────────────────────────────────────────────────
  const label = document.createElement('span');
  label.className = 'vol-pb-label';
  label.textContent = '🔊 Playing...';
  bar.appendChild(label);

  // ── Speed cluster ─────────────────────────────────────────────────
  const speedWrap = document.createElement('div');
  speedWrap.className = 'vol-pb-speed';

  const slowBtn = document.createElement('button');
  slowBtn.className = 'vol-pb-btn';
  slowBtn.title = 'Slower';
  slowBtn.textContent = '⏪';

  const speedDisplay = document.createElement('span');
  speedDisplay.className = 'vol-pb-speed-value';
  speedDisplay.textContent = '1.0x';

  const fastBtn = document.createElement('button');
  fastBtn.className = 'vol-pb-btn';
  fastBtn.title = 'Faster';
  fastBtn.textContent = '⏩';

  slowBtn.addEventListener('click', () => {
    VOL_Player.speedDown();
    speedDisplay.textContent = VOL_Player.speedMultiplier.toFixed(2).replace(/\.?0+$/, '') + 'x';
  });

  fastBtn.addEventListener('click', () => {
    VOL_Player.speedUp();
    speedDisplay.textContent = VOL_Player.speedMultiplier.toFixed(2).replace(/\.?0+$/, '') + 'x';
  });

  speedWrap.appendChild(slowBtn);
  speedWrap.appendChild(speedDisplay);
  speedWrap.appendChild(fastBtn);
  bar.appendChild(speedWrap);

  // ── Pause / Resume button ─────────────────────────────────────────
  const pauseBtn = document.createElement('button');
  pauseBtn.className = 'vol-pb-btn';
  pauseBtn.title = 'Pause';
  pauseBtn.textContent = '⏸';

  pauseBtn.addEventListener('click', () => {
    if (VOL_Player.isPaused) {
      VOL_Player.resume();
      pauseBtn.textContent = '⏸';
      pauseBtn.title = 'Pause';
      label.textContent = '🔊 Playing...';
    } else {
      VOL_Player.pause();
      pauseBtn.textContent = '▶';
      pauseBtn.title = 'Resume';
      label.textContent = '⏸ Paused';
    }
  });
  bar.appendChild(pauseBtn);

  // ── Stop button ───────────────────────────────────────────────────
  const stopBtn = document.createElement('button');
  stopBtn.className = 'vol-pb-btn';
  stopBtn.title = 'Stop';
  stopBtn.textContent = '⏹';

  stopBtn.addEventListener('click', () => {
    VOL_Player.stop();
    bar.remove();
  });
  bar.appendChild(stopBtn);

  document.body.appendChild(bar);
  return bar;
}

// ========================================
// Speaker Button Creation and Injection
// ========================================

/**
 * Create a speaker button for a post.
 * On click, reads the post immediately using the voice selected in the popup.
 * @param {HTMLElement} postEl - The post element
 * @returns {HTMLElement} The speaker button
 */
function volCreateSpeakerButton(postEl) {
  const button = document.createElement('button');
  button.className = 'vol-speaker-button';
  button.title = 'Speak this post';
  button.textContent = '🔊';

  button.addEventListener('click', async (e) => {
    e.stopPropagation();

    const text = volExtractText(postEl);
    if (!text) {
      alert('Could not extract text from this post.');
      return;
    }

    // Load the voice chosen by the user in the extension popup
    const user = await VOL_Storage.getUser();
    const voiceConfig = VOL_getVoiceById(user.selectedVoice || 'newsAnchor');

    // Reset speed to 1× for each new post
    VOL_Player._speedMultiplier = 1.0;

    // Show playback bar and begin speaking
    const bar = volShowPlaybackBar();

    // When speech ends naturally, remove the bar
    VOL_Player.speak(text, voiceConfig, () => {
      bar.remove();
    });
  });

  return button;
}

/**
 * Inject a speaker button into a post element.
 * Skips posts that have already been processed.
 * @param {HTMLElement} postEl - The post element
 */
function volInjectSpeakerButton(postEl) {
  // Guard: postEl must be valid before any attribute access
  if (!postEl) return;

  // Skip if already processed
  if (postEl.getAttribute('data-vol-processed') === 'true') return;
  postEl.setAttribute('data-vol-processed', 'true');

  // Ensure post has position context so the absolute button renders correctly
  const positionValue = window.getComputedStyle(postEl).position;
  if (positionValue === 'static') {
    postEl.style.position = 'relative';
  }

  postEl.appendChild(volCreateSpeakerButton(postEl));
}

// ========================================
// Hashtag Series Mode
// ========================================

/**
 * Create and show the floating series bar
 * @returns {HTMLElement} The series bar element
 */
function volCreateSeriesBar() {
  const bar = document.createElement('div');
  bar.className = 'vol-series-bar';

  // Status text
  const statusText = document.createElement('span');
  statusText.className = 'vol-series-status';
  statusText.textContent = 'Initializing...';
  bar.appendChild(statusText);

  // Button container
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display: flex; gap: 10px;';

  // Pause/Resume button
  const pauseBtn = document.createElement('button');
  pauseBtn.className = 'vol-series-pause-btn';
  pauseBtn.textContent = '⏸';
  pauseBtn.title = 'Pause';
  buttons.appendChild(pauseBtn);

  // Stop button
  const stopBtn = document.createElement('button');
  stopBtn.className = 'vol-series-stop-btn';
  stopBtn.textContent = '⏹';
  stopBtn.title = 'Stop';
  buttons.appendChild(stopBtn);

  bar.appendChild(buttons);

  // Store references for use by volStartHashtagSeries
  bar.statusText = statusText;
  bar.pauseBtn = pauseBtn;
  bar.stopBtn = stopBtn;

  return bar;
}

/**
 * Start hashtag series playback.
 * Reads all visible posts containing the configured hashtag, one by one.
 */
async function volStartHashtagSeries() {
  const user = await VOL_Storage.getUser();
  if (!user || !user.hashtagSeries || !user.hashtagSeries.active) {
    console.warn('[VOL] Hashtag series not configured or not active');
    return;
  }

  const config = user.hashtagSeries;
  const hashtag = (config.hashtag || '').trim();

  // Guard: empty hashtag would match every post
  if (!hashtag) {
    console.warn('[VOL] Hashtag series: hashtag is empty, aborting');
    return;
  }

  // Get all posts with the hashtag
  const posts = volGetHashtagPosts(hashtag);

  if (posts.length === 0) {
    alert('No posts found with hashtag #' + hashtag);
    return;
  }

  // Get available voices
  const availableVoices = VOL_getAvailableVoices(user);

  // Get the default voice or first available
  const defaultVoiceId = config.voiceId || availableVoices[0]?.id;
  const voice = VOL_getVoiceById(defaultVoiceId);

  if (!voice) {
    alert('No voice configured for series playback');
    return;
  }

  // Create and show series bar
  const seriesBar = volCreateSeriesBar();
  document.body.appendChild(seriesBar);

  // Update status text
  function updateStatus(current, total) {
    seriesBar.statusText.textContent = `Series: ${current} / ${total}`;
  }

  // Setup button handlers
  seriesBar.pauseBtn.addEventListener('click', () => {
    VOL_Player.pause();
  });

  seriesBar.stopBtn.addEventListener('click', () => {
    VOL_Player.stop();
    seriesBar.remove();
  });

  updateStatus(1, posts.length);

  VOL_Player.speakSeries(
    posts,
    voice,
    {
      announceProfile: config.announceProfile !== false,
      mixVoices: config.mixVoices === true,
      voiceBank: availableVoices
    },
    (index) => {
      // Progress callback: index is 0-based
      updateStatus(index + 1, posts.length);
    },
    () => {
      // Complete callback
      seriesBar.statusText.textContent = 'Series complete ✓';
      seriesBar.classList.add('vol-complete');
      seriesBar.pauseBtn.style.display = 'none';
      seriesBar.stopBtn.textContent = '✕';
      seriesBar.stopBtn.title = 'Close';

      // Auto-remove after 3 seconds
      setTimeout(() => {
        seriesBar.remove();
      }, 3000);
    }
  );
}

// ========================================
// Post Detection and Monitoring
// ========================================

/**
 * Process all currently visible posts on the page
 */
function volProcessVisiblePosts() {
  const selector = VOL_PLATFORM === 'facebook'
    ? 'div[role="article"]'
    : 'article[data-testid="tweet"]';

  document.querySelectorAll(selector).forEach(post => {
    volInjectSpeakerButton(post);
  });
}

/**
 * Setup MutationObserver to watch for new posts added as user scrolls
 */
function volSetupMutationObserver() {
  const selector = VOL_PLATFORM === 'facebook'
    ? 'div[role="article"]'
    : 'article[data-testid="tweet"]';

  const observer = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return; // Element nodes only

        // Check if this node is itself a post
        if (node.matches?.(selector)) {
          volInjectSpeakerButton(node);
        }

        // Check if any descendants are posts
        node.querySelectorAll?.(selector).forEach(post => {
          volInjectSpeakerButton(post);
        });
      });
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  return observer;
}

// ========================================
// Message Handling from Background Script
// ========================================

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'stopSpeaking') {
    VOL_Player.stop();
    // Also remove any floating playback bar
    document.querySelector('.vol-playback-bar')?.remove();
    sendResponse({ success: true });
  } else if (message.action === 'startSeries') {
    volStartHashtagSeries();
    sendResponse({ success: true });
  } else if (message.action === 'stopSeries') {
    VOL_Player.stop();
    sendResponse({ success: true });
  } else if (message.action === 'getPostCount') {
    const selector = VOL_PLATFORM === 'facebook'
      ? 'div[role="article"]'
      : 'article[data-testid="tweet"]';
    const count = document.querySelectorAll(selector).length;
    sendResponse({ count });
  }
});

// ========================================
// Initialization
// ========================================

async function volInit() {
  volProcessVisiblePosts();
  volSetupMutationObserver();

  // Auto-start series playback if a hashtag series is saved and active
  const user = await VOL_Storage.getUser();
  if (user?.hashtagSeries?.hashtag) {
    setTimeout(() => volStartHashtagSeries(), 2000);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', volInit);
} else {
  volInit();
}

console.log('[Voice Out Loud] Content script loaded on', VOL_PLATFORM);
