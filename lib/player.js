/**
 * Voice Out Loud — TTS Playback Engine
 *
 * Uses the Web Speech API (window.speechSynthesis) to read text aloud.
 * Applies voice modulation (pitch, rate, volume) from voice configs.
 * Supports runtime speed control and Egyptian Arabic pronunciation.
 */

const VOL_Player = {

  _synth: window.speechSynthesis,
  _currentUtterance: null,

  // Saved state so speed changes can restart the same speech
  _currentText: null,
  _currentVoiceConfig: null,
  _currentOnEnd: null,

  // Speed multiplier applied on top of the voice's base rate
  _speedMultiplier: 1.0,
  _speedSteps: [0.5, 0.75, 1.0, 1.25, 1.5, 2.0],

  _seriesQueue: [],
  _seriesIndex: 0,
  _isPlayingSeries: false,
  _isPaused: false,

  // ── Language Detection ──────────────────────────────────────────────

  /**
   * Detect the language of the given text.
   * Returns 'ar' for Arabic script, 'en' for everything else.
   * @param {string} text
   * @returns {'ar'|'en'}
   */
  _detectLang(text) {
    // Arabic Unicode blocks:
    // Basic Arabic: U+0600–U+06FF | Supplement: U+0750–U+077F
    // Extended-A: U+08A0–U+08FF | Presentation Forms A: U+FB50–U+FDFF
    // Presentation Forms B: U+FE70–U+FEFF
    const arabicRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    return arabicRegex.test(text) ? 'ar' : 'en';
  },

  /**
   * Ensure voices are loaded asynchronously.
   * Returns a promise that resolves with the voices array.
   * @returns {Promise<SpeechSynthesisVoice[]>}
   */
  async _ensureVoicesLoaded() {
    let voices = this._synth.getVoices();
    if (voices.length > 0) return voices;

    // Voices not yet loaded — wait for voiceschanged event
    return new Promise((resolve) => {
      const handler = () => {
        voices = this._synth.getVoices();
        if (voices.length > 0) {
          this._synth.removeEventListener('voiceschanged', handler);
          resolve(voices);
        }
      };
      this._synth.addEventListener('voiceschanged', handler);

      // Fallback: resolve after 2 seconds even if no voices loaded
      setTimeout(() => {
        this._synth.removeEventListener('voiceschanged', handler);
        resolve(this._synth.getVoices());
      }, 2000);
    });
  },

  // ── Single Post ────────────────────────────────────────────────────

  /**
   * Speak a single text with the given voice config.
   * The current _speedMultiplier is applied on top of voiceConfig.rate.
   * @param {string} text - The post text to read
   * @param {Object} voiceConfig - {pitch, rate, volume} from voices.js
   * @param {Function} [onEnd] - Callback when speech finishes naturally (not on cancel)
   */
  async speak(text, voiceConfig, onEnd) {
    this.stop(); // Cancel anything already playing

    // Save state so speed changes can restart with the same text/voice
    this._currentText = text;
    this._currentVoiceConfig = voiceConfig;
    this._currentOnEnd = onEnd;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = voiceConfig.pitch ?? 1;
    // Apply speed multiplier on top of the voice's base rate
    utterance.rate = (voiceConfig.rate ?? 1) * this._speedMultiplier;
    utterance.volume = voiceConfig.volume ?? 1;

    const detectedLang = this._detectLang(text);

    if (detectedLang === 'ar') {
      // Egyptian Arabic locale for a more natural Egyptian accent
      utterance.lang = 'ar-EG';
    } else {
      utterance.lang = 'en-US';
    }

    const systemVoices = await this._ensureVoicesLoaded();
    let selectedVoice = null;

    if (detectedLang === 'ar') {
      // Prefer an Egyptian Arabic voice, then any Arabic voice
      selectedVoice = systemVoices.find(v => v.lang === 'ar-EG')
        || systemVoices.find(v => v.lang.startsWith('ar') && v.default)
        || systemVoices.find(v => v.lang.startsWith('ar'));
      // If no Arabic voice found, the browser uses its default for ar-EG
    } else {
      selectedVoice = systemVoices.find(v => v.lang.startsWith('en') && v.default)
        || systemVoices.find(v => v.lang.startsWith('en'))
        || systemVoices[0];
    }

    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.onend = () => {
      this._currentUtterance = null;
      if (onEnd) onEnd();
    };

    utterance.onerror = (e) => {
      // 'canceled' and 'interrupted' are triggered by stop() or a speed-change restart —
      // do not treat these as real errors and do not fire the onEnd callback.
      if (e.error === 'canceled' || e.error === 'interrupted') return;
      console.warn('VOL speech error:', e.error);
      this._currentUtterance = null;
      if (onEnd) onEnd();
    };

    this._currentUtterance = utterance;
    this._synth.speak(utterance);
  },

  // ── Speed Control ──────────────────────────────────────────────────

  /**
   * Increase playback speed by one step and restart current speech.
   * @returns {number} New speed multiplier
   */
  speedUp() {
    const idx = this._speedSteps.indexOf(this._speedMultiplier);
    if (idx < this._speedSteps.length - 1) {
      this._speedMultiplier = this._speedSteps[idx + 1];
      if (this._currentText) {
        this.speak(this._currentText, this._currentVoiceConfig, this._currentOnEnd);
      }
    }
    return this._speedMultiplier;
  },

  /**
   * Decrease playback speed by one step and restart current speech.
   * @returns {number} New speed multiplier
   */
  speedDown() {
    const idx = this._speedSteps.indexOf(this._speedMultiplier);
    if (idx > 0) {
      this._speedMultiplier = this._speedSteps[idx - 1];
      if (this._currentText) {
        this.speak(this._currentText, this._currentVoiceConfig, this._currentOnEnd);
      }
    }
    return this._speedMultiplier;
  },

  // ── Hashtag Series ─────────────────────────────────────────────────

  /**
   * Play a series of posts sequentially.
   * @param {Object[]} posts - [{profileName, text}]
   * @param {Object} voiceConfig - voice settings
   * @param {Object} options - {announceProfile: bool, mixVoices: bool, voiceBank: Object[]}
   * @param {Function} [onProgress] - Called with (currentIndex, total) after each post starts
   * @param {Function} [onComplete] - Called when series finishes
   */
  speakSeries(posts, voiceConfig, options = {}, onProgress, onComplete) {
    this.stop();
    this._seriesQueue = [...posts];
    this._isPlayingSeries = true;
    this._seriesIndex = 0;

    const playNext = () => {
      if (!this._isPlayingSeries || this._seriesIndex >= this._seriesQueue.length) {
        this._isPlayingSeries = false;
        if (onComplete) onComplete();
        return;
      }

      const post = this._seriesQueue[this._seriesIndex];

      // Skip posts that have no text
      if (!post?.text) {
        this._seriesIndex++;
        playNext();
        return;
      }

      const currentIndex = this._seriesIndex;
      if (onProgress) onProgress(currentIndex, this._seriesQueue.length);

      // Pick voice: rotate through voice bank if mixVoices is on
      let voice = voiceConfig;
      if (options.mixVoices && options.voiceBank?.length > 0) {
        voice = options.voiceBank[currentIndex % options.voiceBank.length];
      }

      // Step 1: Announce profile name if enabled
      if (options.announceProfile && post.profileName) {
        const intro = `${post.profileName} says:`;
        this.speak(intro, voice, () => {
          // Step 2: Read the post text
          this.speak(post.text, voice, () => {
            this._seriesIndex++;
            playNext();
          });
        });
      } else {
        // Just read the post text
        this.speak(post.text, voice, () => {
          this._seriesIndex++;
          playNext();
        });
      }
    };

    playNext();
  },

  // ── Controls ───────────────────────────────────────────────────────

  stop() {
    this._isPlayingSeries = false;
    this._seriesQueue = [];
    this._isPaused = false;
    this._synth.cancel();
    this._currentUtterance = null;
    // _speedMultiplier is intentionally NOT reset here;
    // call VOL_Player._speedMultiplier = 1.0 externally when starting new playback.
  },

  pause() {
    if (this._synth.speaking && !this._isPaused) {
      this._synth.pause();
      this._isPaused = true;
    }
  },

  resume() {
    if (this._isPaused) {
      this._synth.resume();
      this._isPaused = false;
    }
  },

  get isPlaying() {
    return this._synth.speaking;
  },

  get isPaused() {
    return this._isPaused;
  },

  get isPlayingSeries() {
    return this._isPlayingSeries;
  },

  get speedMultiplier() {
    return this._speedMultiplier;
  }
};
