/**
 * Voice Out Loud — Voice Definitions
 *
 * Each voice has: id, name, description, pitch, rate, volume, tier, price (marketplace only)
 * Tier: 'free' | 'premium' | 'marketplace'
 *
 * Web Speech API ranges:
 *   pitch: 0 to 2 (default 1)
 *   rate: 0.1 to 10 (default 1)
 *   volume: 0 to 1 (default 1)
 */

const VOL_VOICES = {

  // ── Free Voices (available to all users) ──────────────────────────

  squeaky: {
    id: 'squeaky',
    name: 'Squeaky',
    description: 'High-pitched fun voice',
    pitch: 2.0,
    rate: 1.3,
    volume: 1,
    tier: 'free',
    icon: '🐭'
  },

  goofy: {
    id: 'goofy',
    name: 'Goofy',
    description: 'Slow, deep, silly voice',
    pitch: 0.5,
    rate: 0.7,
    volume: 1,
    tier: 'free',
    icon: '🤪'
  },

  newsAnchor: {
    id: 'newsAnchor',
    name: 'News Anchor',
    description: 'Clear, professional tone',
    pitch: 1.0,
    rate: 1.0,
    volume: 1,
    tier: 'free',
    icon: '📺'
  },

  // ── Premium Voices (unlocked with premium toggle) ─────────────────

  movieNarrator: {
    id: 'movieNarrator',
    name: 'Movie Narrator',
    description: 'Deep, warm storytelling voice',
    pitch: 0.4,
    rate: 0.85,
    volume: 1,
    tier: 'premium',
    icon: '🎬'
  },

  popDiva: {
    id: 'popDiva',
    name: 'Pop Diva',
    description: 'Bright, energetic, melodic tone',
    pitch: 1.6,
    rate: 1.1,
    volume: 1,
    tier: 'premium',
    icon: '🎤'
  },

  rapper: {
    id: 'rapper',
    name: 'Rapper',
    description: 'Rhythmic, confident delivery',
    pitch: 0.7,
    rate: 1.2,
    volume: 1,
    tier: 'premium',
    icon: '🎧'
  },

  dramatic: {
    id: 'dramatic',
    name: 'Dramatic',
    description: 'Intense, theatrical reading',
    pitch: 0.8,
    rate: 0.7,
    volume: 1,
    tier: 'premium',
    icon: '🎭'
  },

  // ── Marketplace Voices (bought from the store) ────────────────────

  morganStyle: {
    id: 'morganStyle',
    name: 'The Narrator',
    description: 'Calm, authoritative, wise — Morgan Freeman style',
    pitch: 0.3,
    rate: 0.8,
    volume: 1,
    tier: 'marketplace',
    price: 2.99,
    icon: '🎙️'
  },

  beyonceStyle: {
    id: 'beyonceStyle',
    name: 'Queen B',
    description: 'Powerful, confident, melodic — Beyoncé style',
    pitch: 1.5,
    rate: 1.0,
    volume: 1,
    tier: 'marketplace',
    price: 3.99,
    icon: '👑'
  },

  jayZStyle: {
    id: 'jayZStyle',
    name: 'The Mogul',
    description: 'Cool, commanding flow — Jay-Z style',
    pitch: 0.6,
    rate: 1.15,
    volume: 1,
    tier: 'marketplace',
    price: 3.99,
    icon: '💎'
  },

  robotDJ: {
    id: 'robotDJ',
    name: 'Robot DJ',
    description: 'Electronic, futuristic announcer',
    pitch: 0.1,
    rate: 1.3,
    volume: 1,
    tier: 'marketplace',
    price: 1.99,
    icon: '🤖'
  }
};

/**
 * Get all voices the user currently has access to.
 * @param {Object} userData - from VOL_Storage.getUser()
 * @returns {Object[]} array of voice configs
 */
function VOL_getAvailableVoices(userData) {
  const voices = [];
  for (const voice of Object.values(VOL_VOICES)) {
    if (voice.tier === 'free') {
      voices.push(voice);
    } else if (voice.tier === 'premium' && userData.isPremium) {
      voices.push(voice);
    } else if (voice.tier === 'marketplace' && userData.purchasedVoices.includes(voice.id)) {
      voices.push(voice);
    }
  }
  // Add custom recorded voices
  if (userData.isPremium && userData.customVoices) {
    for (const cv of userData.customVoices) {
      voices.push({
        id: cv.id,
        name: cv.name,
        description: 'Your custom recorded voice',
        pitch: cv.pitch || 1.0,
        rate: cv.rate || 1.0,
        volume: cv.volume || 1,
        tier: 'custom',
        icon: '🎵'
      });
    }
  }
  return voices;
}

/**
 * Get all marketplace voices (for the store display).
 * @returns {Object[]}
 */
function VOL_getMarketplaceVoices() {
  return Object.values(VOL_VOICES).filter(v => v.tier === 'marketplace');
}

/**
 * Look up a voice by ID. Falls back to newsAnchor if not found.
 * @param {string} voiceId
 * @returns {Object}
 */
function VOL_getVoiceById(voiceId) {
  return VOL_VOICES[voiceId] || VOL_VOICES.newsAnchor;
}
