/**
 * Voice Out Loud Popup Script
 * Manages the popup UI with three tabs: Voices, Marketplace, Settings
 */

// ============================================================================
// TAB SWITCHING
// ============================================================================

/**
 * Initialize tab switching functionality
 */
function initTabs() {
    const tabButtons = document.querySelectorAll('.tab-button');
    const tabContents = document.querySelectorAll('.tab-content');

    tabButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const tabName = button.getAttribute('data-tab');

            // Remove active class from all buttons and contents
            tabButtons.forEach((btn) => btn.classList.remove('active'));
            tabContents.forEach((content) => content.classList.remove('active'));

            // Add active class to clicked button and corresponding content
            button.classList.add('active');
            document.getElementById(`tab-${tabName}`).classList.add('active');

            // Re-render the tab content
            if (tabName === 'voices') {
                renderVoices();
            } else if (tabName === 'marketplace') {
                renderMarketplace();
            } else if (tabName === 'settings') {
                renderSettings();
            }
        });
    });
}

// ============================================================================
// VOICES TAB
// ============================================================================

/**
 * Render the Voices tab with available voices
 */
async function renderVoices() {
    const container = document.getElementById('tab-voices');
    container.innerHTML = '';

    try {
        const userData = await VOL_Storage.getUser();
        const availableVoices = VOL_getAvailableVoices(userData);
        const selectedVoiceId = userData.selectedVoice;

        if (availableVoices.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">No voices available.</p>';
            return;
        }

        availableVoices.forEach((voice) => {
            const isSelected = voice.id === selectedVoiceId;
            const card = document.createElement('div');
            card.className = `voice-card ${isSelected ? 'selected' : ''}`;

            card.innerHTML = `
                <div class="voice-card-icon">${voice.icon}</div>
                <div class="voice-card-info">
                    <div class="voice-card-name">${voice.name}</div>
                    <div class="voice-card-description">${voice.description}</div>
                </div>
                <div class="voice-card-actions">
                    <button class="preview-button" data-voice-id="${voice.id}">Preview</button>
                </div>
            `;

            // Click card to select voice
            card.addEventListener('click', async (e) => {
                if (e.target.classList.contains('preview-button')) {
                    return; // Don't select when clicking preview
                }
                await VOL_Storage.setSelectedVoice(voice.id);
                renderVoices();
            });

            // Preview button
            card.querySelector('.preview-button').addEventListener('click', async (e) => {
                e.stopPropagation();
                previewVoice(voice.id, voice.name);
            });

            container.appendChild(card);
        });
    } catch (error) {
        console.error('Error rendering voices:', error);
        container.innerHTML = `<p class="text-center text-muted">Error loading voices.</p>`;
    }
}

/**
 * Preview a voice using Web Speech API
 */
function previewVoice(voiceId, voiceName) {
    const previewText = 'Hello, this is a preview of this voice!';

    // Try to send message to active tab (for content script handler)
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs.length > 0) {
            chrome.tabs.sendMessage(
                tabs[0].id,
                {
                    action: 'previewVoice',
                    data: {
                        voiceId,
                        text: previewText,
                    },
                },
                (response) => {
                    // Fallback to popup-based speech synthesis if content script doesn't respond
                    if (chrome.runtime.lastError) {
                        playAudioPreview(voiceId, previewText);
                    }
                }
            );
        }
    });
}

/**
 * Play audio preview using Web Speech API in the popup
 */
function playAudioPreview(voiceId, text) {
    if (!('speechSynthesis' in window)) {
        alert('Speech synthesis not supported in this browser.');
        return;
    }

    // Cancel any ongoing speech
    speechSynthesis.cancel();

    // Get voice config for proper pitch/rate
    const voiceConfig = VOL_getVoiceById(voiceId);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = voiceConfig.pitch ?? 1.0;
    utterance.rate = voiceConfig.rate ?? 1.0;
    utterance.volume = voiceConfig.volume ?? 1.0;

    speechSynthesis.speak(utterance);
}

// ============================================================================
// MARKETPLACE TAB
// ============================================================================

/**
 * Render the Marketplace tab with available voices for purchase
 */
async function renderMarketplace() {
    const container = document.getElementById('tab-marketplace');
    container.innerHTML = '';

    try {
        const userData = await VOL_Storage.getUser();
        const ownedVoiceIds = userData.purchasedVoices || [];
        const balance = userData.balance || 0;
        const marketplaceVoices = VOL_getMarketplaceVoices();

        // Balance display
        const balanceDiv = document.createElement('div');
        balanceDiv.className = 'balance-display';
        balanceDiv.innerHTML = `
            <div class="balance-label">Your Balance</div>
            <div class="balance-amount">$${balance.toFixed(2)}</div>
        `;
        container.appendChild(balanceDiv);

        if (marketplaceVoices.length === 0) {
            container.innerHTML += '<p class="text-center text-muted">No marketplace voices available.</p>';
            return;
        }

        marketplaceVoices.forEach((voice) => {
            const isOwned = ownedVoiceIds.includes(voice.id);
            const card = document.createElement('div');
            card.className = 'marketplace-card';

            let actionHtml = '';
            if (isOwned) {
                actionHtml = '<div class="owned-badge">Owned</div>';
            } else {
                actionHtml = `
                    <div class="marketplace-card-actions">
                        <div class="marketplace-card-price">$${voice.price.toFixed(2)}</div>
                        <button class="buy-button" data-voice-id="${voice.id}">Buy</button>
                    </div>
                `;
            }

            card.innerHTML = `
                <div class="marketplace-card-icon">${voice.icon}</div>
                <div class="marketplace-card-info">
                    <div class="marketplace-card-name">${voice.name}</div>
                    <div class="marketplace-card-description">${voice.description}</div>
                </div>
                ${actionHtml}
            `;

            if (!isOwned) {
                card.querySelector('.buy-button').addEventListener('click', async (e) => {
                    e.stopPropagation();
                    await purchaseVoice(voice.id, voice.price);
                });
            }

            container.appendChild(card);
        });
    } catch (error) {
        console.error('Error rendering marketplace:', error);
        container.innerHTML = `<p class="text-center text-muted">Error loading marketplace voices.</p>`;
    }
}

/**
 * Handle voice purchase
 */
async function purchaseVoice(voiceId, price) {
    try {
        const userData = await VOL_Storage.getUser();
        if (userData.balance < price) {
            alert(`Insufficient balance. You need $${price.toFixed(2)} but only have $${userData.balance.toFixed(2)}.`);
            return;
        }

        await VOL_Storage.purchaseVoice(voiceId);
        alert('Voice purchased successfully!');

        // Re-render both tabs
        renderMarketplace();
        renderVoices();
    } catch (error) {
        console.error('Error purchasing voice:', error);
        alert('Failed to purchase voice. Please try again.');
    }
}

// ============================================================================
// SETTINGS TAB
// ============================================================================

/**
 * Render the Settings tab with premium features and customization
 */
async function renderSettings() {
    const container = document.getElementById('tab-settings');
    container.innerHTML = '';

    try {
        const userData = await VOL_Storage.getUser();
        const isPremium = userData.isPremium || false;
        const hashtagSeries = userData.hashtagSeries || null;
        const customVoices = userData.customVoices || [];
        const availableVoices = VOL_getAvailableVoices(userData);

        // Premium Toggle Section
        const premiumSection = createPremiumSection(isPremium);
        container.appendChild(premiumSection);

        // Hashtag Series Section (Premium only)
        if (isPremium) {
            const hashtagSection = createHashtagSeriesSection(hashtagSeries, availableVoices);
            container.appendChild(hashtagSection);

            // Custom Voice Recording Section (Premium only)
            const customVoiceSection = createCustomVoiceSection(customVoices);
            container.appendChild(customVoiceSection);
        }

        // About Section
        const aboutSection = createAboutSection();
        container.appendChild(aboutSection);
    } catch (error) {
        console.error('Error rendering settings:', error);
        container.innerHTML = `<p class="text-center text-muted">Error loading settings.</p>`;
    }
}

/**
 * Create premium toggle section
 */
function createPremiumSection(isPremium) {
    const section = document.createElement('div');
    section.className = 'settings-section';

    const toggle = document.createElement('button');
    toggle.className = `toggle-switch ${isPremium ? 'on' : ''}`;
    toggle.setAttribute('aria-label', 'Premium toggle');

    const container = document.createElement('div');
    container.className = 'toggle-container';
    container.innerHTML = '<label class="toggle-label">Premium Features</label>';
    container.appendChild(toggle);

    toggle.addEventListener('click', async () => {
        const newState = !isPremium;
        await VOL_Storage.setPremium(newState);
        renderSettings();
    });

    section.appendChild(container);
    return section;
}

/**
 * Create hashtag series configuration section
 */
function createHashtagSeriesSection(hashtagSeries, availableVoices) {
    const section = document.createElement('div');
    section.className = 'settings-section';

    const title = document.createElement('div');
    title.className = 'settings-section-title';
    title.innerHTML = '🏷️ Hashtag Series';
    section.appendChild(title);

    const content = document.createElement('div');
    content.className = 'settings-section-content';

    // Hashtag input
    const hashtagGroup = document.createElement('div');
    hashtagGroup.className = 'form-group';
    hashtagGroup.innerHTML = `
        <label class="form-label">Hashtag (e.g., #fitness)</label>
        <input type="text" class="form-input hashtag-input" placeholder="#" value="${hashtagSeries?.hashtag || ''}">
    `;
    content.appendChild(hashtagGroup);

    // Voice dropdown
    const voiceGroup = document.createElement('div');
    voiceGroup.className = 'form-group';
    voiceGroup.innerHTML = '<label class="form-label">Voice for Series</label>';
    const select = document.createElement('select');
    select.className = 'form-select voice-select';
    availableVoices.forEach((voice) => {
        const option = document.createElement('option');
        option.value = voice.id;
        option.text = voice.name;
        if (voice.id === hashtagSeries?.voiceId) option.selected = true;
        select.appendChild(option);
    });
    voiceGroup.appendChild(select);
    content.appendChild(voiceGroup);

    // Announce profile name checkbox
    const announceGroup = document.createElement('div');
    announceGroup.className = 'checkbox-group';
    const announceCheckbox = document.createElement('input');
    announceCheckbox.type = 'checkbox';
    announceCheckbox.className = 'form-checkbox';
    announceCheckbox.id = 'announce-profile';
    announceCheckbox.checked = hashtagSeries?.announceProfileName || false;
    announceGroup.appendChild(announceCheckbox);
    const announceLabel = document.createElement('label');
    announceLabel.htmlFor = 'announce-profile';
    announceLabel.className = 'checkbox-label';
    announceLabel.textContent = 'Announce profile name before each post';
    announceGroup.appendChild(announceLabel);
    content.appendChild(announceGroup);

    // Mix voices checkbox
    const mixGroup = document.createElement('div');
    mixGroup.className = 'checkbox-group';
    const mixCheckbox = document.createElement('input');
    mixCheckbox.type = 'checkbox';
    mixCheckbox.className = 'form-checkbox';
    mixCheckbox.id = 'mix-voices';
    mixCheckbox.checked = hashtagSeries?.mixVoices || false;
    mixGroup.appendChild(mixCheckbox);
    const mixLabel = document.createElement('label');
    mixLabel.htmlFor = 'mix-voices';
    mixLabel.className = 'checkbox-label';
    mixLabel.textContent = 'Mix voices from voice bank';
    mixGroup.appendChild(mixLabel);
    content.appendChild(mixGroup);

    // Buttons
    const buttonGroup = document.createElement('div');
    buttonGroup.style.display = 'flex';
    buttonGroup.style.gap = '8px';

    const saveButton = document.createElement('button');
    saveButton.className = 'button-primary';
    saveButton.textContent = 'Save Series Config';
    saveButton.addEventListener('click', async () => {
        const hashtag = content.querySelector('.hashtag-input').value.trim();
        const voiceId = content.querySelector('.voice-select').value;
        const announceProfile = content.querySelector('#announce-profile').checked;
        const mixVoices = content.querySelector('#mix-voices').checked;

        if (!hashtag) {
            alert('Please enter a hashtag.');
            return;
        }

        await VOL_Storage.setHashtagSeries({
            hashtag,
            voiceId,
            announceProfileName: announceProfile,
            mixVoices,
        });

        alert('Hashtag series configuration saved!');
        renderSettings();
    });
    buttonGroup.appendChild(saveButton);

    const clearButton = document.createElement('button');
    clearButton.className = 'button-secondary';
    clearButton.textContent = 'Clear Series';
    clearButton.addEventListener('click', async () => {
        await VOL_Storage.setHashtagSeries(null);
        renderSettings();
    });
    buttonGroup.appendChild(clearButton);

    content.appendChild(buttonGroup);
    section.appendChild(content);
    return section;
}

/**
 * Create custom voice recording section
 */
function createCustomVoiceSection(customVoices) {
    const section = document.createElement('div');
    section.className = 'settings-section';

    const title = document.createElement('div');
    title.className = 'settings-section-title';
    title.innerHTML = '🎙️ Custom Voice Recording';
    section.appendChild(title);

    const content = document.createElement('div');
    content.className = 'settings-section-content';

    // Voice name input
    const nameGroup = document.createElement('div');
    nameGroup.className = 'form-group';
    nameGroup.innerHTML = `
        <label class="form-label">Voice Name</label>
        <input type="text" class="form-input voice-name-input" placeholder="e.g., My Custom Voice">
    `;
    content.appendChild(nameGroup);

    // Pitch slider
    const pitchGroup = document.createElement('div');
    pitchGroup.className = 'slider-group';
    const pitchLabel = document.createElement('div');
    pitchLabel.className = 'slider-label';
    pitchLabel.innerHTML = `
        <span>Pitch</span>
        <span class="slider-label-value pitch-value">1.0</span>
    `;
    pitchGroup.appendChild(pitchLabel);
    const pitchSlider = document.createElement('input');
    pitchSlider.type = 'range';
    pitchSlider.className = 'form-input pitch-slider';
    pitchSlider.min = '0';
    pitchSlider.max = '2';
    pitchSlider.step = '0.1';
    pitchSlider.value = '1.0';
    pitchSlider.addEventListener('input', () => {
        pitchLabel.querySelector('.pitch-value').textContent = pitchSlider.value;
    });
    pitchGroup.appendChild(pitchSlider);
    content.appendChild(pitchGroup);

    // Rate slider
    const rateGroup = document.createElement('div');
    rateGroup.className = 'slider-group';
    const rateLabel = document.createElement('div');
    rateLabel.className = 'slider-label';
    rateLabel.innerHTML = `
        <span>Rate (Speed)</span>
        <span class="slider-label-value rate-value">1.0</span>
    `;
    rateGroup.appendChild(rateLabel);
    const rateSlider = document.createElement('input');
    rateSlider.type = 'range';
    rateSlider.className = 'form-input rate-slider';
    rateSlider.min = '0.1';
    rateSlider.max = '2';
    rateSlider.step = '0.1';
    rateSlider.value = '1.0';
    rateSlider.addEventListener('input', () => {
        rateLabel.querySelector('.rate-value').textContent = rateSlider.value;
    });
    rateGroup.appendChild(rateSlider);
    content.appendChild(rateGroup);

    // Save button
    const saveButton = document.createElement('button');
    saveButton.className = 'button-primary';
    saveButton.textContent = 'Save Custom Voice';
    saveButton.addEventListener('click', async () => {
        const name = content.querySelector('.voice-name-input').value.trim();
        const pitch = parseFloat(content.querySelector('.pitch-slider').value);
        const rate = parseFloat(content.querySelector('.rate-slider').value);

        if (!name) {
            alert('Please enter a voice name.');
            return;
        }

        await VOL_Storage.saveCustomVoice(name, pitch, rate, 1);
        alert('Custom voice saved!');
        renderSettings();
    });
    content.appendChild(saveButton);

    // Custom voices list
    if (customVoices.length > 0) {
        const listTitle = document.createElement('div');
        listTitle.style.marginTop = '12px';
        listTitle.className = 'form-label';
        listTitle.textContent = 'Your Custom Voices';
        content.appendChild(listTitle);

        const list = document.createElement('div');
        list.className = 'custom-voice-list';

        customVoices.forEach((voice) => {
            const item = document.createElement('div');
            item.className = 'custom-voice-item';
            item.innerHTML = `
                <div>
                    <div class="custom-voice-item-name">${voice.name}</div>
                    <div class="custom-voice-item-meta">Pitch: ${voice.pitch.toFixed(1)}, Rate: ${voice.rate.toFixed(1)}</div>
                </div>
                <button class="button-danger delete-voice-btn" data-voice-id="${voice.id}">Delete</button>
            `;

            item.querySelector('.delete-voice-btn').addEventListener('click', async (e) => {
                e.stopPropagation();
                if (confirm(`Delete "${voice.name}"?`)) {
                    await VOL_Storage.deleteCustomVoice(voice.id);
                    renderSettings();
                }
            });

            list.appendChild(item);
        });

        content.appendChild(list);
    }

    section.appendChild(content);
    return section;
}

/**
 * Create about section
 */
function createAboutSection() {
    const section = document.createElement('div');
    section.className = 'settings-section';

    const title = document.createElement('div');
    title.className = 'settings-section-title';
    title.innerHTML = 'ℹ️ About';
    section.appendChild(title);

    const aboutText = document.createElement('p');
    aboutText.className = 'about-text';
    aboutText.textContent = 'Voice Out Loud v1.0 — Free text-to-speech for social media';
    section.appendChild(aboutText);

    return section;
}

// ============================================================================
// INITIALIZATION
// ============================================================================

/**
 * Initialize popup on DOM content loaded
 */
document.addEventListener('DOMContentLoaded', async () => {
    initTabs();
    await renderVoices();
});
