# CLAUDE.md — Voice Out Loud Extension

## What This Is
A Chrome browser extension (Manifest V3) that adds a "Voice Out Loud" button to posts on Facebook and X (Twitter). Users click a speaker icon on any post to hear it read aloud using the Web Speech API with voice modulation (pitch/rate) to simulate different character voices.

## Tier System
- **Free:** 3 voices — Squeaky (Mickey-like), Goofy (Mr Bean-like), News Anchor
- **Premium (local toggle, no real auth):** Unlocks celebrity-style voices, custom voice recording, hashtag series mode
- **Marketplace:** Additional voices users "buy" (mock purchase stored in chrome.storage.local)

## Project Structure
```
voice-out-loud-extension/
├── manifest.json              # Manifest V3 config
├── CLAUDE.md                  # This file
├── icons/                     # Extension icons (16/48/128px)
├── background/
│   └── background.js          # Service worker — message routing between popup & content
├── content/
│   ├── content.js             # Injected into FB/X — post detection, speaker button, TTS playback
│   └── content.css            # Speaker button, voice picker, floating player styles
├── popup/
│   ├── popup.html             # Popup UI — 3 tabs: Voices, Marketplace, Settings
│   ├── popup.js               # Popup logic — voice selection, premium toggle, marketplace
│   └── popup.css              # Popup styles
├── lib/
│   ├── voices.js              # Voice preset definitions {id, name, pitch, rate, tier, price}
│   ├── storage.js             # Wrapper around chrome.storage.local + IndexedDB for user data
│   └── player.js              # TTS engine — speak(), speakSeries(), stop(), pause(), resume()
```

## Key Architecture Decisions
- **Web Speech API only** — no external TTS service. Voice "characters" are simulated via pitch/rate/volume modulation.
- **No backend** — premium status, purchases, and custom voices are all stored locally (chrome.storage.local + IndexedDB).
- **Content script uses MutationObserver** to detect new posts as user scrolls.
- **Post selectors:**
  - Facebook: `div[role="article"]`, `div[data-pagelet*="FeedUnit"]`
  - X/Twitter: `article[data-testid="tweet"]`
- **Message passing:** popup ↔ background ↔ content via `chrome.runtime.sendMessage` / `chrome.tabs.sendMessage`.

## Voice Config Schema
Each voice is: `{ id, name, pitch, rate, volume, tier: 'free'|'premium'|'marketplace', price?, icon? }`

## Hashtag Series Mode (Premium)
User configures a hashtag. Content script collects all visible posts with that hashtag, then plays them sequentially. Before each post, TTS announces the profile name. User can choose one voice for all or rotate through their voice bank.

## Custom Voice Recording (Premium)
Uses MediaRecorder API to record a voice sample. Stored in IndexedDB as a Blob. For playback, the closest matching system voice is used with user-adjusted pitch/rate settings (not actual voice cloning).

## Coding Conventions
- Plain JavaScript (no TypeScript, no build tools)
- ES Modules where possible (Manifest V3 supports it)
- Keep files focused — one concern per file
- Inline comments for non-obvious logic
- No external dependencies — everything uses browser APIs
