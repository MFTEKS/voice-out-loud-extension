/**
 * Voice Out Loud Content Script
 * Injected into Facebook and X/Twitter pages to detect posts and add voice playback functionality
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
 * @param {boolean} [forSeries=false] - If true, use stricter name extraction (user only, not group)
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
 * Find the action bar where we should inject the speaker button
 * For reliability, simply return the post element itself.
 * The button will be positioned absolutely within the post.
 * @param {HTMLElement} postEl - The post container element
 * @returns {HTMLElement|null} The post element itself
 */
function volFindActionBar(postEl) {
  return postEl || null;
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
// Voice Picker Dropdown
// ========================================

/**
 * Create and show a voice picker dropdown
 * @param {string} text - The text to speak
 * @param {HTMLElement} triggerButton - The button that triggered the picker
 * @param {Array} availableVoices - Array of voice objects from VOL_getAvailableVoices
 */
function volShowVoicePicker(text, triggerButton, availableVoices) {
  // Remove any existing picker
  const existingPicker = document.querySelector('.vol-voice-picker');
  if (existingPicker) {
    existingPicker.remove();
  }

  // Create picker container
  const picker = document.createElement('div');
  picker.className = 'vol-voice-picker';
  picker.style.cssText = `
    position: absolute;
    background: white;
    border: 1px solid #ccc;
    border-radius: 8px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    z-index: 10000;
    min-width: 200px;
    max-height: 300px;
    overflow-y: auto;
  `;

  // Add voice options
  availableVoices.forEach(voice => {
    const option = document.createElement('div');
    option.style.cssText = `
      padding: 10px 12px;
      cursor: pointer;
      border-bottom: 1px solid #eee;
      font-size: 14px;
      transition: background 0.2s;
    `;
    option.textContent = (voice.icon || '🔊') + ' ' + voice.name;

    option.addEventListener('mouseover', () => {
      option.style.background = '#f0f0f0';
    });
    option.addEventListener('mouseout', () => {
      option.style.background = 'transparent';
    });

    option.addEventListener('click', () => {
      // Call the voice player with selected voice
      VOL_Player.speak(text, voice);
      picker.remove();
    });

    picker.appendChild(option);
  });

  // Position picker near the trigger button
  const rect = triggerButton.getBoundingClientRect();
  picker.style.top = (rect.bottom + 5) + 'px';
  picker.style.left = (rect.left - 100) + 'px';

  // Add to page
  document.body.appendChild(picker);

  // Close on click outside
  setTimeout(() => {
    document.addEventListener('click', function closeOnOutside(e) {
      if (!picker.contains(e.target) && e.target !== triggerButton) {
        picker.remove();
        document.removeEventListener('click', closeOnOutside);
      }
    });
  }, 0);
}

// ========================================
// Speaker Button Creation and Injection
// ========================================

/**
 * Create a speaker button for a post
 * @param {HTMLElement} postEl - The post element
 * @returns {HTMLElement} The speaker button
 */
function volCreateSpeakerButton(postEl) {
  const button = document.createElement('button');
  button.className = 'vol-speaker-button';
  button.title = 'Speak this post';
  button.style.cssText = `
    background: none;
    border: none;
    cursor: pointer;
    font-size: 20px;
    padding: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: opacity 0.2s;
  `;
  button.textContent = '🔊';

  button.addEventListener('mouseover', () => {
    button.style.opacity = '0.7';
  });
  button.addEventListener('mouseout', () => {
    button.style.opacity = '1';
  });

  button.addEventListener('click', async (e) => {
    e.stopPropagation();
    const text = volExtractText(postEl);
    if (!text) {
      alert('Could not extract text from this post');
      return;
    }

    // Get available voices (async)
    const user = await VOL_Storage.getUser();
    const availableVoices = VOL_getAvailableVoices(user);

    if (!availableVoices || availableVoices.length === 0) {
      alert('No voices available. Please configure voices in the extension.');
      return;
    }

    // Show voice picker
    volShowVoicePicker(text, button, availableVoices);
  });

  return button;
}

/**
 * Inject speaker button into a post as an absolutely positioned floating button
 * @param {HTMLElement} postEl - The post element
 */
function volInjectSpeakerButton(postEl) {
  // Check if already processed
  if (postEl.getAttribute('data-vol-processed') === 'true') {
    return;
  }

  // Mark as processed
  postEl.setAttribute('data-vol-processed', 'true');

  if (!postEl) {
    return;
  }

  // Ensure post has position context for absolute positioning
  const positionValue = window.getComputedStyle(postEl).position;
  if (positionValue === 'static') {
    postEl.style.position = 'relative';
  }

  // Create and inject button
  const button = volCreateSpeakerButton(postEl);

  // Style button for absolute positioning in top-right corner
  button.style.position = 'absolute';
  button.style.top = '8px';
  button.style.right = '8px';
  button.style.zIndex = '100';

  // Append directly to post
  postEl.appendChild(button);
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
  bar.style.cssText = `
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: white;
    padding: 12px 20px;
    border-radius: 25px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    z-index: 9999;
    font-size: 14px;
    display: flex;
    align-items: center;
    gap: 15px;
    font-weight: 500;
  `;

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
  pauseBtn.style.cssText = `
    background: rgba(255, 255, 255, 0.2);
    border: 1px solid rgba(255, 255, 255, 0.4);
    color: white;
    cursor: pointer;
    padding: 6px 12px;
    border-radius: 15px;
    font-size: 12px;
    transition: background 0.2s;
  `;
  pauseBtn.addEventListener('mouseover', () => {
    pauseBtn.style.background = 'rgba(255, 255, 255, 0.3)';
  });
  pauseBtn.addEventListener('mouseout', () => {
    pauseBtn.style.background = 'rgba(255, 255, 255, 0.2)';
  });
  buttons.appendChild(pauseBtn);

  // Stop button
  const stopBtn = document.createElement('button');
  stopBtn.className = 'vol-series-stop-btn';
  stopBtn.textContent = '⏹';
  stopBtn.title = 'Stop';
  stopBtn.style.cssText = `
    background: rgba(255, 255, 255, 0.2);
    border: 1px solid rgba(255, 255, 255, 0.4);
    color: white;
    cursor: pointer;
    padding: 6px 12px;
    border-radius: 15px;
    font-size: 12px;
    transition: background 0.2s;
  `;
  stopBtn.addEventListener('mouseover', () => {
    stopBtn.style.background = 'rgba(255, 255, 255, 0.3)';
  });
  stopBtn.addEventListener('mouseout', () => {
    stopBtn.style.background = 'rgba(255, 255, 255, 0.2)';
  });
  buttons.appendChild(stopBtn);

  bar.appendChild(buttons);

  // Store references to buttons and status text
  bar.statusText = statusText;
  bar.pauseBtn = pauseBtn;
  bar.stopBtn = stopBtn;

  return bar;
}

/**
 * Start hashtag series playback
 */
async function volStartHashtagSeries() {
  const user = await VOL_Storage.getUser();
  if (!user || !user.hashtagSeries || !user.hashtagSeries.active) {
    console.warn('Hashtag series not configured');
    return;
  }

  const config = user.hashtagSeries;
  const hashtag = config.hashtag;

  // Get all posts with the hashtag
  const posts = volGetHashtagPosts(hashtag);

  if (posts.length === 0) {
    alert('No posts found with hashtag #' + hashtag);
    return;
  }

  // Get available voices
  const availableVoices = VOL_getAvailableVoices(user);

  // Get the default voice or first available
  const defaultVoiceId = config.voiceId || (availableVoices[0]?.id);
  const voice = VOL_getVoiceById(defaultVoiceId);

  if (!voice) {
    alert('No voice configured for series playback');
    return;
  }

  // Create and show series bar
  const seriesBar = volCreateSeriesBar();
  document.body.appendChild(seriesBar);

  // Update status
  function updateStatus(current, total) {
    seriesBar.statusText.textContent = `Series: ${current} / ${total}`;
  }

  // Setup button handlers
  seriesBar.pauseBtn.addEventListener('click', () => {
    VOL_Player.pause?.();
  });

  seriesBar.stopBtn.addEventListener('click', () => {
    VOL_Player.stop();
    seriesBar.remove();
  });

  // Play the series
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
      // Progress callback
      updateStatus(index + 1, posts.length);
    },
    () => {
      // Complete callback
      seriesBar.statusText.textContent = 'Series complete ✓';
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

  const posts = document.querySelectorAll(selector);
  posts.forEach(post => {
    volInjectSpeakerButton(post);
  });
}

/**
 * Setup MutationObserver to watch for new posts
 */
function volSetupMutationObserver() {
  const observer = new MutationObserver((mutations) => {
    // Process new posts added to the DOM
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => {
        if (node.nodeType === 1) { // Element node
          // Check if this node is a post
          const selector = VOL_PLATFORM === 'facebook'
            ? 'div[role="article"]'
            : 'article[data-testid="tweet"]';

          if (node.matches?.(selector)) {
            volInjectSpeakerButton(node);
          }

          // Check if children contain posts
          const posts = node.querySelectorAll?.(selector);
          if (posts) {
            posts.forEach(post => {
              volInjectSpeakerButton(post);
            });
          }
        }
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'stopSpeaking') {
    VOL_Player.stop();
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

// Process posts when the page loads
async function volInit() {
  volProcessVisiblePosts();
  volSetupMutationObserver();

  // Check for hashtag series configuration
  const user = await VOL_Storage.getUser();
  if (user?.hashtagSeries?.hashtag) {
    // Show a "Play Series" button if hashtag series is configured
    setTimeout(() => volStartHashtagSeries(), 2000);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', volInit);
} else {
  volInit();
}

console.log('[Voice Out Loud] Content script loaded on', VOL_PLATFORM);
