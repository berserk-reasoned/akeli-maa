'use strict';

/**
 * Akeli Maa — Fluent Female Voice Player, 9-State Half-Duplex Voice FSM,
 * Voice-Enabled SOS Confirmation, 2-Strike Silence Safety Alert,
 * 3-Way View Switcher, 7-Day Medicine Logger, and Clean Refresh/Reset.
 */

(function () {
  const FSM = {
    IDLE: 'IDLE',
    GREETING: 'GREETING',
    LISTENING: 'LISTENING',
    PROCESSING: 'PROCESSING',
    SPEAKING: 'SPEAKING',
    FOLLOW_UP: 'FOLLOW_UP',
    EMERGENCY_CONFIRM: 'EMERGENCY_CONFIRM',
    EMERGENCY_ACTIVE: 'EMERGENCY_ACTIVE',
    CALL_ENDED: 'CALL_ENDED'
  };

  const MALE_VOICE_RE = /\b(david|mark|george|ravi|prabhat|madhur|gagan|bashkar|hemant|daniel|james|male)\b/i;
  const FEMALE_PRIORITY_RE = /\b(neerja|swara|aarohi|sapna|tanishaa|zira|heera|samantha|lekha|kalpana|veena|female)\b/i;
  const SOS_YES_RE = /(हाँ|हां|बुलाओ|बुला|हो|बोलव|ಹೌದು|ಕರೆ|হ্যাঁ|ডাক|yes|yeah|call|alert|help|ok|please)/i;
  const SOS_NO_RE = /(नहीं|नही|ठीक हूँ|नाही|नको|ಬೇಡ|ಇಲ್ಲ|ಚೆನ್ನಾಗಿದ್ದೀನಿ|না|ঠিক আছি|no|cancel|fine|okay i am fine)/i;

  let currentState = FSM.IDLE;
  let activeLang = 'hi';
  let activeBcp47 = 'hi-IN';
  let activeMeta = null;
  let activeUi = null;
  let lastSpokenText = '';
  let lastProsody = 'affectionate';
  let silenceStrikes = 0;

  let audioCtx = null;
  let currentSource = null;
  let currentGain = null;
  let activeHtmlAudio = null;
  let ttsAbort = null;
  let reedInterval = null;
  let silenceTimer = null;
  let cooldownTimer = null;
  let recognition = null;
  let accumulatedTranscript = '';

  // Maa Phone DOM
  const maaScreen = document.getElementById('maaScreen');
  const maaCallCard = document.getElementById('maaCallCard');
  const maaSosCard = document.getElementById('maaSosCard');
  const maaCompanionName = document.getElementById('maaCompanionName');
  const maaStateText = document.getElementById('maaStateText');
  const maaPhrase = document.getElementById('maaPhrase');
  const maaDateHeader = document.getElementById('maaDateHeader');
  const maaSosTitle = document.getElementById('maaSosTitle');
  const maaSosCopy = document.getElementById('maaSosCopy');
  const voiceReeds = Array.from(document.querySelectorAll('.voice-reed'));

  const primaryCallBtn = document.getElementById('primaryCallBtn');
  const primaryCallLabel = document.getElementById('primaryCallLabel');
  const maaSecondaryRow = document.getElementById('maaSecondaryRow');
  const replayVoiceBtn = document.getElementById('replayVoiceBtn');
  const endCallBtn = document.getElementById('endCallBtn');
  const helpStripBtn = document.getElementById('helpStripBtn');
  const confirmSosBtn = document.getElementById('confirmSosBtn');
  const cancelSosBtn = document.getElementById('cancelSosBtn');

  // Topbar & Fallback DOM
  const mainStage = document.getElementById('mainStage');
  const demoDropdownBtn = document.getElementById('demoDropdownBtn');
  const demoDropdownLabel = document.getElementById('demoDropdownLabel');
  const demoDropdownMenu = document.getElementById('demoDropdownMenu');
  const resetDemoBtn = document.getElementById('resetDemoBtn');
  const ttsModeLabel = document.getElementById('ttsModeLabel');
  const micStatusHint = document.getElementById('micStatusHint');
  const fallbackForm = document.getElementById('fallbackForm');
  const fallbackInput = document.getElementById('fallbackInput');

  // Son's Family Care Pulse DOM
  const familyDateTitle = document.getElementById('familyDateTitle');
  const familySubtitle = document.getElementById('familySubtitle');
  const familyStatusStamp = document.getElementById('familyStatusStamp');
  const urgentBanner = document.getElementById('urgentBanner');
  const urgentBannerBody = document.getElementById('urgentBannerBody');
  const resolveSosBtn = document.getElementById('resolveSosBtn');
  const todayLetterCard = document.getElementById('todayLetterCard');
  const emotionalWeather = document.getElementById('emotionalWeather');
  const todayNote = document.getElementById('todayNote');
  const verbatimQuote = document.getElementById('verbatimQuote');
  const quoteTranslation = document.getElementById('quoteTranslation');
  const medicineWeekDots = document.getElementById('medicineWeekDots');
  const careNotesList = document.getElementById('careNotesList');
  const smallThingsList = document.getElementById('smallThingsList');
  const topicForm = document.getElementById('topicForm');
  const topicInput = document.getElementById('topicInput');
  const topicsPreview = document.getElementById('topicsPreview');
  const rhythmDots = document.getElementById('rhythmDots');
  const sseIndicator = document.getElementById('sseIndicator');

  /* ------------------------------------------------------------------------
     1. Smooth Web Audio Context + Elder Vocal Presence EQ
     ------------------------------------------------------------------------ */
  function unlockAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playBakeliteClick() {
    const ctx = unlockAudio();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.035);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.045);
    } catch (_err) {}
  }

  function playWarmTurnChime() {
    const ctx = unlockAudio();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch (_err) {}
  }

  function stopAllAudio(fadeMs = 25) {
    if (ttsAbort) { ttsAbort.abort(); ttsAbort = null; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (activeHtmlAudio) {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
      activeHtmlAudio = null;
    }
    if (currentSource && currentGain && audioCtx) {
      try {
        const now = audioCtx.currentTime;
        const g = currentGain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(Math.max(g.value, 0.001), now);
        g.linearRampToValueAtTime(0.0001, now + fadeMs / 1000);
        currentSource.stop(now + fadeMs / 1000 + 0.01);
      } catch (_err) {}
      currentSource = null;
      currentGain = null;
    }
  }

  async function playWebAudioBuffer(arrayBuffer) {
    const ctx = unlockAudio();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;

    // Per-accent vocal frequency shaping for natural, non-robotic warmth
    const ACCENT_EQ = {
      hi: { hp: 85, warmFreq: 240, warmGain: 1.8, presFreq: 2600, presGain: 1.4, lp: 7800 },
      mr: { hp: 80, warmFreq: 220, warmGain: 2.2, presFreq: 3600, presGain: -1.2, lp: 7400 },
      kn: { hp: 85, warmFreq: 260, warmGain: 1.4, presFreq: 2200, presGain: 2.0, lp: 8000 },
      bn: { hp: 95, warmFreq: 230, warmGain: 1.2, presFreq: 2800, presGain: 2.4, lp: 8200 },
      en: { hp: 80, warmFreq: 210, warmGain: 2.2, presFreq: 5200, presGain: -1.6, lp: 7400 }
    };
    const eq = ACCENT_EQ[activeLang] || ACCENT_EQ.hi;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = eq.hp;

    const warmth = ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.value = eq.warmFreq;
    warmth.Q.value = 0.9;
    warmth.gain.value = eq.warmGain;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = eq.presFreq;
    presence.Q.value = 1.1;
    presence.gain.value = eq.presGain;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = eq.lp;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(1.0, now + 0.025);

    source.connect(highpass);
    highpass.connect(warmth);
    warmth.connect(presence);
    presence.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);

    currentSource = source;
    currentGain = gain;

    return new Promise((resolve) => {
      source.onended = () => {
        if (currentSource === source) { currentSource = null; currentGain = null; }
        resolve();
      };
      source.start(now);
    });
  }

  /* ------------------------------------------------------------------------
     2. Analog Brass Voice Reed Animation
     ------------------------------------------------------------------------ */
  function startReeds(mode) {
    stopReeds();
    const baseScales = mode === 'speaking'
      ? [0.44, 0.78, 0.96, 0.72, 0.42]
      : [0.34, 0.52, 0.68, 0.50, 0.32];
    reedInterval = setInterval(() => {
      voiceReeds.forEach((reed, idx) => {
        const jitter = (Math.random() - 0.5) * (mode === 'speaking' ? 0.52 : 0.30);
        const scale = Math.max(0.24, Math.min(1.0, baseScales[idx] + jitter));
        reed.style.transform = `scaleY(${scale.toFixed(2)})`;
      });
    }, 165);
  }

  function stopReeds() {
    if (reedInterval) { clearInterval(reedInterval); reedInterval = null; }
    voiceReeds.forEach((reed) => { reed.style.transform = 'scaleY(0.28)'; });
  }

  /* ------------------------------------------------------------------------
     3. 100% Localized 9-State Half-Duplex FSM
     ------------------------------------------------------------------------ */
  function ui(key, fallback) {
    return (activeUi && activeUi[key]) || fallback;
  }

  function updateLocalizedDates() {
    const now = new Date();
    const hour = now.getHours();
    const slotKey = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
    if (activeMeta && Array.isArray(activeMeta.days) && activeMeta.slots) {
      maaDateHeader.textContent = `${activeMeta.days[now.getDay()]} · ${activeMeta.slots[slotKey]}`;
    }
    familyDateTitle.textContent = now.toLocaleDateString('en-IN', {
      weekday: 'long', day: 'numeric', month: 'short'
    });
  }

  function setFsmState(nextState) {
    currentState = nextState;
    maaScreen.dataset.fsm = nextState;

    const isSosConfirm = nextState === FSM.EMERGENCY_CONFIRM;
    maaSosCard.hidden = !isSosConfirm;
    maaCallCard.hidden = isSosConfirm;

    if (nextState === FSM.IDLE || nextState === FSM.CALL_ENDED) {
      maaCallCard.dataset.state = 'idle';
      maaStateText.textContent = nextState === FSM.CALL_ENDED ? ui('callEnded', 'Call ended') : ui('ready', 'Ready');
      primaryCallLabel.textContent = ui('callBtn', 'Talk');
      primaryCallBtn.className = 'tactile-btn tactile-btn--call';
      maaSecondaryRow.hidden = true;
      stopReeds();
      return;
    }

    maaSecondaryRow.hidden = isSosConfirm;

    if (nextState === FSM.GREETING || nextState === FSM.SPEAKING) {
      maaCallCard.dataset.state = 'speaking';
      maaStateText.textContent = ui('speaking', 'Speaking');
      primaryCallLabel.textContent = ui('bargeIn', 'Pause / Speak');
      primaryCallBtn.className = 'tactile-btn tactile-btn--call';
      startReeds('speaking');
    } else if (nextState === FSM.LISTENING) {
      maaCallCard.dataset.state = 'listening';
      maaStateText.textContent = ui('listening', 'Listening');
      primaryCallLabel.textContent = ui('doneSpeaking', 'Send');
      primaryCallBtn.className = 'tactile-btn tactile-btn--call';
      startReeds('listening');
    } else if (nextState === FSM.PROCESSING || nextState === FSM.FOLLOW_UP) {
      maaCallCard.dataset.state = 'idle';
      maaStateText.textContent = ui('processing', 'Thinking…');
      primaryCallLabel.textContent = ui('processing', 'Thinking…');
      stopReeds();
    } else if (nextState === FSM.EMERGENCY_ACTIVE) {
      maaCallCard.dataset.state = 'speaking';
      maaStateText.textContent = ui('sosSent', 'Alert sent');
      primaryCallLabel.textContent = ui('callBtn', 'Talk');
      primaryCallBtn.className = 'tactile-btn tactile-btn--call';
      stopReeds();
    }
  }

  /* ------------------------------------------------------------------------
     4. Fluent Neural TTS + Strictly-Female Non-Silent Browser Fallback
     ------------------------------------------------------------------------ */
  function stopRecognition() {
    if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
    if (cooldownTimer) { clearTimeout(cooldownTimer); cooldownTimer = null; }
    if (recognition) {
      try {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.onresult = null;
        recognition.stop();
      } catch (_err) {}
      recognition = null;
    }
  }

  function pickBestFemaleBrowserVoice() {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    const target = activeBcp47.toLowerCase();
    const femaleVoices = voices.filter((v) => !MALE_VOICE_RE.test(v.name));

    // 1. Exact locale + known female name
    let match = femaleVoices.find((v) => v.lang.toLowerCase() === target && FEMALE_PRIORITY_RE.test(v.name));
    if (match) return match;

    // 2. Exact locale (any non-male voice)
    match = femaleVoices.find((v) => v.lang.toLowerCase() === target);
    if (match) return match;

    // 3. Language prefix (any non-male voice)
    match = femaleVoices.find((v) => v.lang.toLowerCase().startsWith(activeLang));
    if (match) return match;

    // 4. For Devanagari Marathi (or missing regional Windows packs), fall back to Hindi female or Indian English female so it NEVER goes silent
    if (activeLang === 'mr' || activeLang === 'hi') {
      match = femaleVoices.find((v) => v.lang.toLowerCase().startsWith('hi'));
      if (match) return match;
    }
    match = femaleVoices.find((v) => v.lang.toLowerCase() === 'en-in') ||
      femaleVoices.find((v) => FEMALE_PRIORITY_RE.test(v.name)) ||
      femaleVoices.find((v) => v.lang.toLowerCase().startsWith('en'));
    return match || null;
  }

  function speakBrowserFallback(text, prosody) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis) return resolve();
      window.speechSynthesis.cancel();

      const preferred = pickBestFemaleBrowserVoice();
      const rateMap = { joyful: 0.96, warm: 0.92, affectionate: 0.91, comforting: 0.85, gentle_concern: 0.88, urgent: 0.86, reassuring_sos: 0.86, farewell: 0.87 };
      const pitchMap = { joyful: 1.09, warm: 1.04, affectionate: 1.05, comforting: 1.00, gentle_concern: 1.01, urgent: 1.00, reassuring_sos: 1.00, farewell: 1.03 };

      const utter = new SpeechSynthesisUtterance(text);
      // Match utterance lang to selected voice's lang so Chrome never stays silent on missing regional packs
      utter.lang = preferred ? preferred.lang : activeBcp47;
      utter.rate = rateMap[prosody] || 0.91;
      utter.pitch = pitchMap[prosody] || 1.04;
      if (preferred) utter.voice = preferred;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    });
  }

  async function speakAsMeera(text, prosody = 'affectionate', afterSpeak = null) {
    stopRecognition();
    stopAllAudio();
    unlockAudio();

    lastSpokenText = text;
    lastProsody = prosody;
    maaPhrase.textContent = text;
    if (currentState !== FSM.EMERGENCY_CONFIRM && currentState !== FSM.EMERGENCY_ACTIVE) {
      setFsmState(FSM.SPEAKING);
    }

    ttsAbort = new AbortController();
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, prosody, language: activeLang }),
        signal: ttsAbort.signal
      });

      const contentType = resp.headers.get('content-type') || '';
      const voiceName = resp.headers.get('x-tts-voice') || activeBcp47;

      if (resp.ok && contentType.includes('audio/mpeg')) {
        ttsModeLabel.textContent = `Neural (${voiceName.split('-').pop().replace('Neural', '')})`;
        const arrayBuf = await resp.arrayBuffer();
        if (audioCtx) {
          await playWebAudioBuffer(arrayBuf);
        } else {
          await new Promise((resolve) => {
            const url = URL.createObjectURL(new Blob([arrayBuf], { type: 'audio/mpeg' }));
            const audio = new Audio(url);
            activeHtmlAudio = audio;
            audio.onended = () => { URL.revokeObjectURL(url); activeHtmlAudio = null; resolve(); };
            audio.onerror = () => { URL.revokeObjectURL(url); activeHtmlAudio = null; resolve(); };
            audio.play().catch(() => { URL.revokeObjectURL(url); activeHtmlAudio = null; speakBrowserFallback(text, prosody).then(resolve); });
          });
        }
      } else {
        ttsModeLabel.textContent = `Female Fallback (${activeBcp47})`;
        await speakBrowserFallback(text, prosody);
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      await speakBrowserFallback(text, prosody);
    }

    if (typeof afterSpeak === 'function') afterSpeak();
  }

  /* ------------------------------------------------------------------------
     5. Elderly-Friendly Voice Recognition + 2-Strike Silence Alert + Voice SOS
     ------------------------------------------------------------------------ */
  function startListeningAfterCooldown(isSosConfirm = false) {
    if (!isSosConfirm && (currentState === FSM.IDLE || currentState === FSM.CALL_ENDED)) return;
    if (!isSosConfirm) setFsmState(FSM.FOLLOW_UP);
    cooldownTimer = setTimeout(() => beginListening(isSosConfirm), 400);
  }

  async function handleSilenceTimeout(isSosConfirm) {
    stopRecognition();
    silenceStrikes += 1;

    if (silenceStrikes >= 2) {
      silenceStrikes = 0;
      await triggerUnresponsiveAlert();
      return;
    }

    // 1st silence: warm gentle check-in nudge, then reopen mic!
    const nudge = ui('silenceNudge', 'Maa, can you hear me? Are you alright?');
    await speakAsMeera(nudge, 'gentle_concern', () => {
      startListeningAfterCooldown(isSosConfirm);
    });
  }

  async function triggerUnresponsiveAlert() {
    stopRecognition();
    stopAllAudio();
    try {
      const resp = await fetch('/api/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unresponsive' })
      });
      const data = await resp.json();
      if (data.state) renderFamilyPulse(data.state, true);
      setFsmState(FSM.EMERGENCY_ACTIVE);
      await speakAsMeera(
        data.replyHindi || ui('unresponsiveAlertReply', 'I have alerted Rohan to call you right away.'),
        'reassuring_sos'
      );
    } catch (_err) {}
  }

  function beginListening(isSosConfirm = false) {
    stopRecognition();
    accumulatedTranscript = '';
    if (!isSosConfirm) setFsmState(FSM.LISTENING);
    playWarmTurnChime();

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      micStatusHint.textContent = 'Browser mic unavailable — use Demo Scenarios above or type below.';
      return;
    }

    try {
      const rec = new SpeechRec();
      recognition = rec;
      rec.lang = activeBcp47;
      rec.continuous = true;
      rec.interimResults = true;

      const scheduleTimeout = (ms) => {
        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          if (accumulatedTranscript.trim()) {
            const finalSpoken = accumulatedTranscript.trim();
            stopRecognition();
            silenceStrikes = 0;
            if (isSosConfirm) {
              handleSosVoiceAnswer(finalSpoken);
            } else {
              submitUtterance({ text: finalSpoken });
            }
          } else {
            handleSilenceTimeout(isSosConfirm);
          }
        }, ms);
      };

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += `${event.results[i][0].transcript} `;
        }
        accumulatedTranscript = combined.trim();
        if (accumulatedTranscript) {
          silenceStrikes = 0;
          if (isSosConfirm) {
            maaSosCopy.textContent = `“${accumulatedTranscript}”`;
            scheduleTimeout(2000);
          } else {
            maaPhrase.textContent = `“${accumulatedTranscript}”`;
            scheduleTimeout(3800);
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          micStatusHint.textContent = 'Mic blocked — use Demo Scenarios above or type below.';
        }
        stopRecognition();
      };

      rec.onend = () => {
        if (accumulatedTranscript.trim()) {
          const finalSpoken = accumulatedTranscript.trim();
          accumulatedTranscript = '';
          silenceStrikes = 0;
          if (isSosConfirm) handleSosVoiceAnswer(finalSpoken);
          else if (currentState === FSM.LISTENING) submitUtterance({ text: finalSpoken });
        }
      };

      rec.start();
      // 6.5s initial wait for elderly user to begin speaking before 1st silence nudge
      scheduleTimeout(6500);
    } catch (_err) {
      micStatusHint.textContent = 'Mic unavailable — use Demo Scenarios above or type below.';
    }
  }

  function handleSosVoiceAnswer(spokenText) {
    if (SOS_NO_RE.test(spokenText)) {
      resolveSos('cancel');
    } else if (SOS_YES_RE.test(spokenText)) {
      resolveSos('confirm');
    } else {
      // Unclear reply -> gently ask again & listen
      speakAsMeera(ui('sosPrompt', 'Should I alert Rohan right now?'), 'reassuring_sos', () => {
        startListeningAfterCooldown(true);
      });
    }
  }

  /* ------------------------------------------------------------------------
     6. Core Call Actions & API Calls
     ------------------------------------------------------------------------ */
  async function startCall() {
    playBakeliteClick();
    silenceStrikes = 0;
    setFsmState(FSM.GREETING);
    try {
      const resp = await fetch('/api/call/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: activeLang })
      });
      const data = await resp.json();
      if (data.state) renderFamilyPulse(data.state);
      await speakAsMeera(data.greeting || lastSpokenText, 'affectionate', () => {
        startListeningAfterCooldown(false);
      });
    } catch (_err) {
      setFsmState(FSM.IDLE);
    }
  }

  async function submitUtterance(payload) {
    stopRecognition();
    stopAllAudio();
    silenceStrikes = 0;

    if (currentState === FSM.EMERGENCY_CONFIRM && payload.text) {
      handleSosVoiceAnswer(payload.text);
      return;
    }

    setFsmState(FSM.PROCESSING);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, language: activeLang })
      });
      const data = await resp.json();
      if (!data.ok) { startListeningAfterCooldown(false); return; }

      if (data.state) renderFamilyPulse(data.state, true);

      if (data.recommendEmergencyConfirm) {
        setFsmState(FSM.EMERGENCY_CONFIRM);
        maaSosCopy.textContent = ui('sosPrompt', 'Should I alert Rohan right now?');
        // Listen for voice Yes/No automatically right after speaking SOS prompt!
        await speakAsMeera(data.reply || data.replyHindi, 'reassuring_sos', () => {
          startListeningAfterCooldown(true);
        });
        return;
      }

      await speakAsMeera(data.reply || data.replyHindi, data.prosody || 'affectionate', () => {
        if (data.shouldEndCall) {
          setFsmState(FSM.CALL_ENDED);
        } else {
          startListeningAfterCooldown(false);
        }
      });
    } catch (_err) {
      startListeningAfterCooldown(false);
    }
  }

  async function endCall() {
    playBakeliteClick();
    stopRecognition();
    stopAllAudio();
    silenceStrikes = 0;
    try {
      const resp = await fetch('/api/call/end', { method: 'POST' });
      const data = await resp.json();
      if (data.state) renderFamilyPulse(data.state);
      await speakAsMeera(data.farewellHindi, 'farewell', () => setFsmState(FSM.CALL_ENDED));
    } catch (_err) {
      setFsmState(FSM.IDLE);
    }
  }

  async function triggerSosConfirmation() {
    playBakeliteClick();
    stopRecognition();
    stopAllAudio();
    silenceStrikes = 0;
    setFsmState(FSM.EMERGENCY_CONFIRM);
    maaSosCopy.textContent = ui('sosPrompt', 'Should I alert Rohan right now?');
    // Automatically open mic after speaking so Maa can say Yes/No OR tap the button!
    await speakAsMeera(ui('sosPrompt', 'Should I alert Rohan right now?'), 'reassuring_sos', () => {
      startListeningAfterCooldown(true);
    });
  }

  async function resolveSos(action) {
    playBakeliteClick();
    stopRecognition();
    silenceStrikes = 0;
    try {
      const resp = await fetch('/api/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await resp.json();
      if (data.state) renderFamilyPulse(data.state, true);
      if (action === 'confirm') {
        setFsmState(FSM.EMERGENCY_ACTIVE);
        await speakAsMeera(data.replyHindi, 'reassuring_sos');
      } else {
        setFsmState(FSM.IDLE);
        await speakAsMeera(data.replyHindi, 'affectionate', () => setFsmState(FSM.IDLE));
      }
    } catch (_err) {}
  }

  /* ------------------------------------------------------------------------
     7. Render Son's Family Care Pulse + 7-Day Medicine Logger
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderFamilyPulse(state, highlight = false) {
    if (!state || !state.pulse) return;
    const pulse = state.pulse;
    const lang = state.language || activeLang;

    if (state.profile && state.profile.subtitle) {
      familySubtitle.textContent = state.profile.subtitle;
    }

    familyStatusStamp.textContent = pulse.sealText || 'Calm';
    familyStatusStamp.dataset.status = pulse.sealStatus || 'calm';

    emotionalWeather.textContent = pulse.emotionalWeather || '';
    todayNote.textContent = pulse.todayNote || '';
    verbatimQuote.textContent = pulse.verbatimQuote || '';
    verbatimQuote.lang = lang;

    const showTranslation = lang !== 'en' && Boolean(pulse.quoteTranslation && pulse.quoteTranslation.trim());
    quoteTranslation.hidden = !showTranslation;
    quoteTranslation.textContent = showTranslation ? pulse.quoteTranslation : '';

    if (highlight) {
      todayLetterCard.classList.add('letter-card--flash');
      setTimeout(() => todayLetterCard.classList.remove('letter-card--flash'), 1100);
    }

    if (pulse.urgentAlert && pulse.urgentAlert.active) {
      urgentBanner.hidden = false;
      urgentBannerBody.textContent = pulse.urgentAlert.message;
    } else {
      urgentBanner.hidden = true;
    }

    // Minimal 7-Day Medicine Logger (Green = taken, Red = missed, Hollow = pending)
    if (medicineWeekDots && Array.isArray(pulse.medicineWeek7Days)) {
      medicineWeekDots.innerHTML = pulse.medicineWeek7Days.map((d) => `
        <div class="med-day-cell ${d.isToday ? 'med-day-cell--today' : ''}">
          <span class="med-dot med-dot--${escapeHtml(d.status || 'pending')}" title="${escapeHtml(d.status || 'pending')}"></span>
          <span class="med-day-label">${escapeHtml(d.day)}${d.isToday ? ' ·' : ''}</span>
        </div>
      `).join('');
    }

    // Minimal Hourly Water Logger (Green = drank, Red = missed, Hollow = due now, Muted = upcoming)
    if (waterHourlyDots && Array.isArray(pulse.waterHourly)) {
      waterHourlyDots.innerHTML = pulse.waterHourly.map((w) => `
        <div class="med-day-cell ${w.isCurrent ? 'med-day-cell--today' : ''}">
          <span class="med-dot med-dot--${escapeHtml(w.status || 'upcoming')}" title="${escapeHtml(w.label)} — ${escapeHtml(w.status || 'upcoming')}"></span>
          <span class="med-day-label tracker-time-label">${escapeHtml(w.label)}</span>
        </div>
      `).join('');
    }

    // Minimal Meal-Time Food Logger (Breakfast · Lunch · Chai/Snack · Dinner)
    if (foodMealDots && Array.isArray(pulse.foodMealTimes)) {
      foodMealDots.innerHTML = pulse.foodMealTimes.map((m) => `
        <div class="med-day-cell tracker-food-cell ${m.isCurrent ? 'med-day-cell--today' : ''}">
          <span class="med-dot med-dot--${escapeHtml(m.status || 'upcoming')}" title="${escapeHtml(m.label)} (${escapeHtml(m.time)}) — ${escapeHtml(m.status || 'upcoming')}"></span>
          <span class="med-day-label">${escapeHtml(m.label)}</span>
          <span class="tracker-sub-time">${escapeHtml(m.dish || m.time)}</span>
        </div>
      `).join('');
    }

    careNotesList.innerHTML = (pulse.careNotes || []).slice(0, 4).map((note) => `
      <article class="care-note-item" data-severity="${escapeHtml(note.severity || 'calm')}">
        <div class="care-note-meta">${escapeHtml(note.category)}</div>
        <h4 class="care-note-title">${escapeHtml(note.title)}</h4>
        <p class="care-note-detail">${escapeHtml(note.noticed)} ${escapeHtml(note.whyItMatters)}</p>
        <p class="care-note-bahana"><strong>Conversation starter:</strong> ${escapeHtml(note.conversationStarter)}</p>
      </article>
    `).join('');

    smallThingsList.innerHTML = (pulse.smallThings || []).map((item) => {
      const label = item.status === 'done' ? 'Done' : item.status === 'attention' ? 'Gentle check' : 'Pending';
      return `
        <li>
          <span>${escapeHtml(item.text)}</span>
          <span class="st-tag st-tag--${escapeHtml(item.status || 'pending')}">${label}</span>
        </li>
      `;
    }).join('');

    if (pulse.tomorrowTopics && pulse.tomorrowTopics.length > 0) {
      topicsPreview.innerHTML = `<strong>Queued for tomorrow:</strong> ${pulse.tomorrowTopics.map(escapeHtml).join(' · ')}`;
    } else {
      topicsPreview.textContent = '';
    }

    rhythmDots.innerHTML = (pulse.rhythm7Days || []).map((d) => `
      <div class="rhythm-day">
        <span class="rhythm-dot ${d.done ? 'rhythm-dot--done' : ''}" aria-label="${d.done ? 'Spoke' : 'No call'}"></span>
        <span>${escapeHtml(d.day)}</span>
      </div>
    `).join('');
  }

  function applyLanguagePack(data) {
    if (!data) return;
    if (data.language) {
      activeLang = data.language;
      document.documentElement.lang = activeLang;
    }
    if (data.meta) {
      activeMeta = data.meta;
      if (data.meta.bcp47) activeBcp47 = data.meta.bcp47;
      if (data.meta.companionName) maaCompanionName.textContent = data.meta.companionName;
    }
    if (data.ui) {
      activeUi = data.ui;
      replayVoiceBtn.textContent = data.ui.replay;
      endCallBtn.textContent = data.ui.endCall;
      helpStripBtn.textContent = data.ui.helpStrip;
      maaSosTitle.textContent = data.ui.sosTitle;
      maaSosCopy.textContent = data.ui.sosPrompt;
      confirmSosBtn.textContent = data.ui.sosConfirm;
      cancelSosBtn.textContent = data.ui.sosCancel;
      fallbackInput.placeholder = data.ui.fallbackPlaceholder || fallbackInput.placeholder;
      demoDropdownLabel.textContent = data.ui.demoMenuLabel || 'Demo Scenarios';
    }
    updateLocalizedDates();
    setFsmState(currentState);

    if (data.greeting && currentState === FSM.IDLE) {
      lastSpokenText = data.greeting;
      maaPhrase.textContent = data.greeting;
    }
    if (Array.isArray(data.scenarios)) {
      data.scenarios.forEach((sc) => {
        const btn = demoDropdownMenu.querySelector(`[data-scenario="${sc.id}"]`);
        if (btn && sc.label) btn.textContent = sc.label;
      });
    }
    document.querySelectorAll('.lang-pill').forEach((pill) => {
      const isAct = pill.dataset.lang === activeLang;
      pill.classList.toggle('is-active', isAct);
      pill.setAttribute('aria-pressed', String(isAct));
    });
  }

  function connectSse() {
    if (!window.EventSource) return;
    const es = new EventSource('/api/events');
    const handleEvent = (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (parsed.state) {
          renderFamilyPulse(parsed.state, parsed.type === 'care_pulse_update' || parsed.type === 'sos_confirmed');
        }
      } catch (_err) {}
    };
    es.addEventListener('connected', () => { sseIndicator.textContent = 'Live sync'; });
    ['care_pulse_update', 'sos_confirmed', 'sos_cancelled', 'topic_added', 'call_ended', 'demo_reset', 'language_changed']
      .forEach((evt) => es.addEventListener(evt, handleEvent));
    es.onerror = () => { sseIndicator.textContent = 'Reconnecting…'; };
  }

  /* ------------------------------------------------------------------------
     8. Event Listeners (3-Way View Switcher, Demo Dropdown, Reset, Keyboard)
     ------------------------------------------------------------------------ */
  function setViewMode(mode) {
    mainStage.classList.remove('stage--mother', 'stage--son');
    if (mode === 'mother') mainStage.classList.add('stage--mother');
    else if (mode === 'son') mainStage.classList.add('stage--son');

    document.querySelectorAll('.view-pill').forEach((btn) => {
      const active = btn.dataset.view === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  document.querySelectorAll('.view-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      playBakeliteClick();
      setViewMode(btn.dataset.view || 'split');
    });
  });

  function setDropdownOpen(open) {
    demoDropdownMenu.hidden = !open;
    demoDropdownBtn.setAttribute('aria-expanded', String(open));
  }

  demoDropdownBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setDropdownOpen(demoDropdownMenu.hidden);
  });

  document.addEventListener('click', (ev) => {
    if (!demoDropdownMenu.hidden && !demoDropdownBtn.contains(ev.target) && !demoDropdownMenu.contains(ev.target)) {
      setDropdownOpen(false);
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      setDropdownOpen(false);
      setViewMode('split');
    }
  });

  demoDropdownMenu.querySelectorAll('[data-scenario]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const scenarioId = btn.dataset.scenario;
      setDropdownOpen(false);
      playBakeliteClick();
      if (scenarioId === 'no_response') {
        // Simulate 2-strike silence safety alert cleanly in active language
        silenceStrikes = 0;
        await speakAsMeera(ui('silenceNudge', 'Maa, can you hear me?'), 'gentle_concern', async () => {
          await new Promise((r) => setTimeout(r, 700));
          await triggerUnresponsiveAlert();
        });
        return;
      }
      submitUtterance({ scenarioId });
    });
  });

  document.querySelectorAll('.lang-pill').forEach((pill) => {
    pill.addEventListener('click', async () => {
      const code = pill.dataset.lang;
      if (!code || code === activeLang) return;
      playBakeliteClick();
      stopRecognition();
      stopAllAudio();
      silenceStrikes = 0;
      try {
        const resp = await fetch('/api/language', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: code })
        });
        const data = await resp.json();
        currentState = FSM.IDLE;
        applyLanguagePack(data);
        if (data.state) renderFamilyPulse(data.state);
      } catch (_err) {}
    });
  });

  primaryCallBtn.addEventListener('click', () => {
    if (currentState === FSM.IDLE || currentState === FSM.CALL_ENDED || currentState === FSM.EMERGENCY_ACTIVE) {
      startCall();
    } else if (currentState === FSM.SPEAKING || currentState === FSM.GREETING) {
      playBakeliteClick();
      stopAllAudio();
      beginListening(false);
    } else if (currentState === FSM.LISTENING) {
      playBakeliteClick();
      const spoken = accumulatedTranscript.trim();
      stopRecognition();
      if (spoken) {
        submitUtterance({ text: spoken });
      } else {
        handleSilenceTimeout(false);
      }
    }
  });

  replayVoiceBtn.addEventListener('click', () => {
    playBakeliteClick();
    speakAsMeera(lastSpokenText, lastProsody, () => {
      if (currentState !== FSM.IDLE && currentState !== FSM.CALL_ENDED) startListeningAfterCooldown(false);
    });
  });

  endCallBtn.addEventListener('click', endCall);
  helpStripBtn.addEventListener('click', triggerSosConfirmation);
  confirmSosBtn.addEventListener('click', () => resolveSos('confirm'));
  cancelSosBtn.addEventListener('click', () => resolveSos('cancel'));
  resolveSosBtn.addEventListener('click', () => resolveSos('cancel'));

  fallbackForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = fallbackInput.value.trim();
    if (!text) return;
    fallbackInput.value = '';
    submitUtterance({ text });
  });

  topicForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const topic = topicInput.value.trim();
    if (!topic) return;
    topicInput.value = '';
    try {
      const resp = await fetch('/api/family/topic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic })
      });
      const data = await resp.json();
      if (data.state) renderFamilyPulse(data.state);
    } catch (_err) {}
  });

  resetDemoBtn.addEventListener('click', async () => {
    playBakeliteClick();
    stopRecognition();
    stopAllAudio();
    silenceStrikes = 0;
    try {
      const resp = await fetch('/api/demo/reset', { method: 'POST' });
      const data = await resp.json();
      currentState = FSM.IDLE;
      applyLanguagePack(data);
      if (data.state) renderFamilyPulse(data.state);
    } catch (_err) {}
  });

  async function init() {
    // Clear stale cached demo state on every browser refresh so demos always start fresh
    try {
      const resp = await fetch('/api/session/fresh', { method: 'POST' });
      const data = await resp.json();
      applyLanguagePack(data);
      if (data.state) renderFamilyPulse(data.state);
    } catch (_err) {}
    connectSse();
  }

  // Warm browser voice list on Chrome/Windows
  if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = () => {};
  }

  init();
})();
