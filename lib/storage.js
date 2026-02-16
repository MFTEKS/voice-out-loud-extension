/**
 * Voice Out Loud — Storage Manager
 *
 * Uses chrome.storage.local for user preferences and IndexedDB for audio blobs.
 * All methods return Promises.
 */

const VOL_Storage = {

  // ── Default user data ──────────────────────────────────────────────

  _defaults: {
    isPremium: false,
    selectedVoice: 'newsAnchor',
    purchasedVoices: [],
    customVoices: [],       // [{id, name, pitch, rate, volume}]
    hashtagSeries: null,    // {hashtag, voiceId, mixVoices, announceProfile}
    balance: 10.00          // mock wallet balance for marketplace
  },

  // ── User Data (chrome.storage.local) ───────────────────────────────

  async getUser() {
    return new Promise(resolve => {
      chrome.storage.local.get('volUser', result => {
        resolve({ ...VOL_Storage._defaults, ...result.volUser });
      });
    });
  },

  async saveUser(userData) {
    return new Promise(resolve => {
      chrome.storage.local.set({ volUser: userData }, resolve);
    });
  },

  async updateUser(partial) {
    const user = await this.getUser();
    const updated = { ...user, ...partial };
    await this.saveUser(updated);
    return updated;
  },

  // ── Premium ────────────────────────────────────────────────────────

  async setPremium(isPremium) {
    return this.updateUser({ isPremium });
  },

  // ── Voice Selection ────────────────────────────────────────────────

  async setSelectedVoice(voiceId) {
    return this.updateUser({ selectedVoice: voiceId });
  },

  // ── Marketplace ────────────────────────────────────────────────────

  async purchaseVoice(voiceId) {
    const user = await this.getUser();
    const voice = VOL_VOICES[voiceId];
    if (!voice || voice.tier !== 'marketplace') return { error: 'Voice not found' };
    if (user.purchasedVoices.includes(voiceId)) return { error: 'Already owned' };
    if (user.balance < voice.price) return { error: 'Insufficient balance' };

    user.purchasedVoices.push(voiceId);
    user.balance = Math.round((user.balance - voice.price) * 100) / 100;
    await this.saveUser(user);
    return { success: true, balance: user.balance };
  },

  // ── Custom Voices (metadata in chrome.storage, audio in IndexedDB) ─

  async saveCustomVoice(name, pitch, rate, volume) {
    const user = await this.getUser();
    const id = 'custom_' + Date.now();
    const customVoice = { id, name, pitch, rate, volume };
    user.customVoices.push(customVoice);
    await this.saveUser(user);
    return customVoice;
  },

  async deleteCustomVoice(voiceId) {
    const user = await this.getUser();
    user.customVoices = user.customVoices.filter(v => v.id !== voiceId);
    if (user.selectedVoice === voiceId) user.selectedVoice = 'newsAnchor';
    await this.saveUser(user);
  },

  // ── Hashtag Series ─────────────────────────────────────────────────

  async setHashtagSeries(config) {
    // config: {hashtag, voiceId, mixVoices: bool, announceProfile: bool} or null to clear
    return this.updateUser({ hashtagSeries: config });
  },

  // ── Audio Blob Storage (IndexedDB) ─────────────────────────────────

  _dbName: 'VoiceOutLoudDB',
  _storeName: 'audioSamples',

  _openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this._dbName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(this._storeName, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  async saveAudioBlob(voiceId, blob) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this._storeName, 'readwrite');
      tx.objectStore(this._storeName).put({ id: voiceId, blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getAudioBlob(voiceId) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this._storeName, 'readonly');
      const req = tx.objectStore(this._storeName).get(voiceId);
      req.onsuccess = () => resolve(req.result?.blob || null);
      req.onerror = () => reject(req.error);
    });
  },

  async deleteAudioBlob(voiceId) {
    const db = await this._openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this._storeName, 'readwrite');
      tx.objectStore(this._storeName).delete(voiceId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
};
