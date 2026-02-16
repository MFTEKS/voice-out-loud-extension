/**
 * Voice Out Loud — TTS Playback Engine
 *
 * Uses the Web Speech API (window.speechSynthesis) to read text aloud.
 * Applies voice modulation (pitch, rate, volume) from voice configs.
 */

const VOL_Player = {

  _synth: window.speechSynthesis,
  _currentUtterance: null,
  _seriesQueue: [],
  _isPlayingSeries: false,
  _isPaused: false,

  // ── Language Detection ──────────────────────────────────────────────

  /**
   * Detect the language of the given text
   * Simple heuristic: checks for Arabic Unicode range
   * @param {string} text - The text to detect language for
   * @returns {string} Language code ('ar' for Arabic, 'en' for others)
   */
  _detectLang(text) {
    // Check if text contains Arabic characters (Unicode range U+0600 to U+06FF)
    const arabicRegex = /[\u0600-\u06FF]/;
    if (arabicRegex.test(text)) {
      return 'ar';
    }
    return 'en';
  },

  // ── Single Post ────────────────────────────────────────────────────

  /**
   * Speak a single text with the given voice config.
   * @param {string} text - The post text to read
   * @param {Object} voiceConfig - {pitch, rate, volume} from voices.js
   * @param {Function} [onEnd] - Callback when speech finishes
   */
  speak(text, voiceConfig, onEnd) {
    this.stop(); // cancel anything playing

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = voiceConfig.pitch ?? 1;
    utterance.rate = voiceConfig.rate ?? 1;
    utterance.volume = voiceConfig.volume ?? 1;

    // Detect language and pick the best matching voice
    const detectedLang = this._detectLang(text);
    const systemVoices = this._synth.getVoices();

    let selectedVoice = null;

    if (detectedLang === 'ar') {
      // Arabic: try to find an Arabic voice
      selectedVoice = systemVoices.find(v => v.lang.startsWith('ar') && v.default)
        || systemVoices.find(v => v.lang.startsWith('ar'));
      // If no Arabic voice found, browser will use default
    } else {
      // English (default): prefer English voice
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
      console.warn('VOL speech error:', e.error);
      this._currentUtterance = null;
      if (onEnd) onEnd();
    };

    this._currentUtterance = utterance;
    this._synth.speak(utterance);
  },

  // ── Hashtag Series ─────────────────────────────────────────────────

  /**
   * Play a series of posts sequentially.
   * @param {Object[]} posts - [{profileName, text}]
   * @param {Object} voiceConfig - voice settings
   * @param {Object} options - {announceProfile: bool, mixVoices: bool, voiceBank: Object[]}
   * @param {Function} [onProgress] - Called with (currentIndex, total)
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
      const currentIndex = this._seriesIndex;

      if (onProgress) onProgress(currentIndex, this._seriesQueue.length);

      // Pick voice: rotate through bank if mixVoices is on
      let voice = voiceConfig;
      if (options.mixVoices && options.voiceBank && options.voiceBank.length > 0) {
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
  }
};
