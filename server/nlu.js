'use strict';

const {
  SECONDARY_ACKS,
  getPack,
  getSupportedLanguages,
  normalizeWithPhonetics,
  detectScriptLanguage,
  detectFoodItem,
  detectPolarity,
  classifyShortAnswer,
  isFarewell,
  matchTopicGroup,
  pickFreshReply,
  pickNextTopicBridge,
  getLexiconSummary
} = require('./lexicon');

/**
 * Akeli Maa — 5-Language Compound-Intent Conversational & Quiet Safety Engine.
 * Features:
 *   - Phonetic & fuzzy Indian STT normalization (`nhi`, `acchi`, `gooli`, `gutne`, `davai`, `bhendi`)
 *   - Compound multi-clause analysis ("bhindi acchi thi, par raat ko neend nahi aayi")
 *   - Always-on cross-language safety layer (catches English medical code-switching in any language)
 *   - Zero-repetition reply selection (`usedReplies`) + anti-repetition topic bridges
 *   - Zero duplicate English translation when `activeLang === 'en'`
 */

const CLAUSE_SPLIT_RE =
  /(?:,|;|\.|।|\b(?:par|lekin|magar|aur|phir|pan|ani|aadre|mattu|kintu|ar|ebong|but|however|and)\b|पर|लेकिन|और|पण|आणि|ಆದರೆ|ಮತ್ತು|কিন্তু|আর)/i;


function hasQuestion(text) {
  return /[?؟]/.test(String(text || ''));
}

function enforceSingleQuestion(text) {
  const str = String(text || '').trim();
  const qMarks = str.match(/[?؟]/g);
  if (!qMarks || qMarks.length <= 1) return str;
  // Keep statements + only the FIRST question sentence so Meera never asks two questions at once
  const sentences = str.split(/(?<=[।.!?؟])\s+/).filter(Boolean);
  const kept = [];
  let sawQuestion = false;
  for (const sent of sentences) {
    if (/[?؟]/.test(sent)) {
      if (!sawQuestion) {
        kept.push(sent);
        sawQuestion = true;
      }
    } else {
      kept.push(sent);
    }
  }
  return kept.join(' ').trim();
}


function stripQuestions(text) {
  const str = String(text || '').trim();
  if (!/[?؟]/.test(str)) return str;
  const sentences = str.split(/(?<=[।.!?؟])\s+/).filter(Boolean);
  const kept = sentences.filter((s) => !/[?؟]/.test(s));
  return kept.join(' ').trim();
}

const WATER_FOLLOWUP_REPLIES = {
  hi: {
    yes: ['बहुत अच्छा किया माँ, समय-समय पर पानी पीते रहना सेहत के लिए बढ़िया रहता है।'],
    no: ['अच्छा माँ, अभी एक गिलास सादा पानी ज़रूर पी लीजिएगा, शरीर में ताज़गी बनी रहती है।']
  },
  mr: {
    yes: ['खूप छान आई, वेळोवेळी पाणी पीत राहणं तब्येतीसाठी उत्तम असतं.'],
    no: ['बरं आई, आत्ता एक ग्लास साधं पाणी नक्की पिऊन घे, छान ताजंतवानं वाटेल.']
  },
  kn: {
    yes: ['ತುಂಬಾ ಒಳ್ಳೆಯದು ಅಮ್ಮ, ಆಗಾಗ ನೀರು ಕುಡಿಯೋದು ಆರೋಗ್ಯಕ್ಕೆ ತುಂಬಾ ಒಳ್ಳೆಯದು.'],
    no: ['ಸರಿ ಅಮ್ಮ, ಈಗ ಒಂದು ಲೋಟ ನೀರು ಖಂಡಿತ ಕುಡಿಯಿರಿ, ದೇಹಕ್ಕೆ ತಂಪಾಗಿರುತ್ತೆ.']
  },
  bn: {
    yes: ['খুব ভালো করেছো মা, মাঝে মাঝে জল খাওয়া শরীরের জন্য খুব ভালো।'],
    no: ['আচ্ছা মা, এখন এক গ্লাস জল অবশ্যই খেয়ে নিও, শরীরটা বেশ সতেজ লাগবে।']
  },
  en: {
    yes: ['That is wonderful, Maa — staying hydrated through the day keeps your energy up.'],
    no: ['Please have a glass of water right now, Maa — even a few sips will help you feel refreshed.']
  }
};

function maybeAttachBridge(baseReply, bridge) {
  if (bridge && (bridge.finalWrapUp || bridge.endCall)) {
    const stmtBase = stripQuestions(baseReply);
    const wrapStmt = stripQuestions(bridge.prompt || '');
    const combined = stmtBase ? `${stmtBase} ${wrapStmt}` : wrapStmt;
    return { text: combined.trim(), bridged: true };
  }
  const cleanBase = enforceSingleQuestion(baseReply);
  if (!bridge || !bridge.prompt) return { text: cleanBase, bridged: false };
  // Never stack a second question if baseReply already asks one!
  if (hasQuestion(cleanBase) && hasQuestion(bridge.prompt)) {
    return { text: cleanBase, bridged: false };
  }
  return { text: `${cleanBase}${bridge.prompt}`, bridged: true };
}

function matchesAny(text, patterns) {
  return patterns.some((re) => re.test(text));
}

function matchesTriggerList(text, list) {
  return (list || []).some((kw) => kw.length >= 2 && text.includes(kw));
}

function extractSignals(normalizedText, pack) {
  const enPack = getPack('en');

  const missedMedPatterns = [
    /(goli|dawai|tablet|pill|medicine|aushadh|maatre|oshudh|गोली|दवाई|दवा|गोळी|ಮಾತ್ರೆ|ওষুধ).*(bhool|bhul|reh gayi|nahi li|forgot|missed|skip|didn't take|भूल|रह गई|नहीं ली|राहून गेली|विसरले|ಮರೆತು|খাওয়া হয়নি)/i,
    /(bhool|bhul|nahi li|reh gayi|forgot|missed|skip|भूल|रह गई|नहीं ली|विसरले|ಮರೆತು).*(goli|dawai|tablet|pill|medicine|aushadh|maatre|oshudh|गोली|दवाई|दवा|गोळी|ಮಾತ್ರೆ|ওষুধ)/i
  ];
  const takenMedPatterns = [
    /(goli|dawai|tablet|pill|medicine|aushadh|maatre|oshudh|गोली|दवाई|दवा|गोळी|ಮಾತ್ರೆ|ওষুধ).*(le li|kha li|ho gayi|took|taken|घेतली|ತಗೊಂಡೆ|খেয়ে নিয়েছি|ले ली|खा ली)/i
  ];

  const acuteEmergencyPatterns = [
    /(chakkar|चक्कर|gir gayi|गिर गई|seene mein dard|सीने में दर्द|chest pain|dizzy|faint|fell down|saans|साँस|सांस|behosh|बेहोश|ತಲೆ ಸುತ್ತ|মাথা ঘুরছে|পড়ে গেছি|चक्कर आल्यासारखं)/i,
    /(beta ko bulao|rohan ko bulao|call rohan|रोहन को बुला|रोहनला बोलाव|ರೋಹನ್‌?ನ ಕರೆ|রোহনকে.*ডাক|madad|मदद|emergency)/i
  ];

  const painPatterns = [
    /(ghutn|घुटने|घुटना|गुडघे|knee|pair|पैर|kamar|कमर|back pain|sar dard|headache|dard|दर्द|दुखतायत|दुखतंय|ನೋಯ್ತಿದೆ|ನೋವು|ಮಂಡಿ|ব্যথা|হাঁটু|ache|aching|pain|thakan|थकान|kamzori|कमज़ोरी|bukhar|बुख़ार)/i
  ];

  const lonelinessPatterns = [
    /(akela|akeli|अकेला|अकेली|lonely|alone|nobody visited|koi aaya nahi|कोई आया नहीं|कोणीच आलं नाही|सुनंसुनं|ಯಾರೂ ಬರಲಿಲ್ಲ|ಬೇಜಾರು|কেউ আসেনি|ফাঁকা লাগছে|suni|सूनी|sooni|yaad aa rahi|याद आ रही|udaas|उदास)/i
  ];

  const maskedDistressPatterns = [
    /(mat batana|मत बताना|don't tell|don't bother|pareshan|परेशान|office mein|busy|व्यस्त|रोहनला सांगू नको|रोहनला सांगू नकोस|ರೋಹನ್‌?ಗೆ ಹೇಳಬೇಡ|রোহনকে বলো না|main theek hoon|मैं ठीक हूँ|काही नाही गं|ಏನಿಲ್ಲ ಬಿಡು|কিছু না)/i
  ];

  const medicine = matchesAny(normalizedText, missedMedPatterns)
    ? 'missed'
    : matchesAny(normalizedText, takenMedPatterns)
      ? 'taken'
      : 'unknown';

  // Always-on cross-language safety union (catches English code-switching in any language)
  const pain = matchesAny(normalizedText, painPatterns) ||
    matchesTriggerList(normalizedText, pack.safety.pain.triggers) ||
    matchesTriggerList(normalizedText, enPack.safety.pain.triggers);
  const loneliness = matchesAny(normalizedText, lonelinessPatterns) ||
    matchesTriggerList(normalizedText, pack.safety.loneliness.triggers);
  const acuteDistress = matchesAny(normalizedText, acuteEmergencyPatterns) ||
    matchesTriggerList(normalizedText, pack.safety.emergency.triggers) ||
    matchesTriggerList(normalizedText, enPack.safety.emergency.triggers);
  const maskingPhrase = matchesAny(normalizedText, maskedDistressPatterns) ||
    matchesTriggerList(normalizedText, pack.safety.masked_distress.triggers);
  const maskedDistress = maskingPhrase && (pain || medicine === 'missed' || loneliness || acuteDistress);
  const polarity = detectPolarity(normalizedText, pack);

  let painLocation = null;
  if (/(ghutn|घुटने|घुटना|गुडघे|knee|ಮಂಡಿ|হাঁটু)/i.test(normalizedText)) painLocation = 'knee';
  else if (/(kamar|कमर|back|ಬೆನ್ನು|কোমর)/i.test(normalizedText)) painLocation = 'back';
  else if (/(sar|सर|सिर|head|ತಲೆ|মাথা)/i.test(normalizedText)) painLocation = 'head';
  else if (/(pair|पैर|leg|ಕಾಲು|পা)/i.test(normalizedText)) painLocation = 'legs';
  else if (pain) painLocation = 'general';

  const waterMentionRe = /(pani|paani|water|glass|gilaas|pyaas|thirsty|hydrated|पानी|पाणी|ನೀರು|জল|পানি|गिलास)/i;
  const waterMissedRe = /(nahi|nhi|nahin|bhool|bhul|forgot|didn't|didnt|not|no|नहीं|भूल|नाही|विसरले|ಇಲ್ಲ|ಕುಡಿದಿಲ್ಲ|খাইনি|না)/i;
  let water = 'unknown';
  if (waterMentionRe.test(normalizedText)) {
    water = waterMissedRe.test(normalizedText) ? 'missed' : 'taken';
  }

  const foodMentionRe = /(khana|khaana|khaya|khayi|nashta|naashta|lunch|breakfast|dinner|snack|roti|dal|chawal|sabzi|khichdi|poha|idli|dosa|paratha|bhindi|chai|coffee|खाना|खाया|नाश्ता|जेवण|जेवले|ಊಟ|ತಿಂಡಿ|খাওয়া|ভাত|রুটি|খাবার)/i;
  const foodMissedRe = /(nahi khaya|nhi khaya|nahi khayi|didn't eat|didnt eat|skipped|not hungry|no appetite|bhookh nahi|भूख नहीं|नहीं खाया|खाया नहीं|जेवले नाही|ಊಟ ಮಾಡಿಲ್ಲ|খাইনি|ভালো লাগেনি)/i;
  let food = 'unknown';
  if (foodMissedRe.test(normalizedText)) {
    food = 'missed';
  } else if (foodMentionRe.test(normalizedText)) {
    food = waterMissedRe.test(normalizedText) && !/(accha|acchi|achha|tasty|badiya|badhiya|खा लिया|खाल्लं|ತಿಂದೆ|খেয়েছি|ate|had)/i.test(normalizedText)
      ? 'missed'
      : 'taken';
  }

  let mealSlot = null;
  if (/(breakfast|nashta|naashta|नाश्ता|न्यासरी|ತಿಂಡಿ|টিফিন|सकाळचा|सुबह का)/i.test(normalizedText)) mealSlot = 'breakfast';
  else if (/(lunch|dopahar|दोपहर|दुपारचं|ಮಧ್ಯಾಹ್ನ|দুপুরের)/i.test(normalizedText)) mealSlot = 'lunch';
  else if (/(snack|chai|tea|coffee|shaam|शाम|चाय|चहा|ಕಾಫಿ|চা|বিকালের)/i.test(normalizedText)) mealSlot = 'snack';
  else if (/(dinner|raat|रात|रात्रीचं|ರಾತ್ರಿ|রাতের)/i.test(normalizedText)) mealSlot = 'dinner';

  return {
    medicine,
    water,
    food,
    mealSlot,
    pain,
    painLocation,
    loneliness,
    acuteDistress,
    maskedDistress,
    polarity
  };
}

/**
 * Compound multi-intent clause analyzer:
 * Splits compound utterances ("bhindi acchi thi, par raat ko neend nahi aayi") into clauses
 * so we can prioritize health/negative concerns while still weaving a warm secondary ack!
 */
function analyzeCompoundClauses(rawText, pack) {
  const rawClauses = String(rawText || '')
    .split(CLAUSE_SPLIT_RE)
    .map((c) => normalizeWithPhonetics(c, pack))
    .filter((c) => c.length >= 3);

  if (rawClauses.length < 2) return null;

  const detected = [];
  for (const clause of rawClauses) {
    const food = detectFoodItem(clause, pack);
    const topic = (food && pack.topicGroups.find((g) => g.id === 'food')) || matchTopicGroup(clause, pack);
    const pol = detectPolarity(clause, pack);
    if (topic) {
      const priority =
        topic.id === 'sleep' && pol === 'negative' ? 85 :
        pol === 'negative' ? 70 :
        topic.id === 'food' ? 40 : 30;
      detected.push({ topic, food, polarity: pol, priority });
    }
  }

  // Need at least 2 distinct topics to qualify as compound
  const unique = [];
  for (const d of detected) {
    if (!unique.some((u) => u.topic.id === d.topic.id)) unique.push(d);
  }
  if (unique.length < 2) return null;

  unique.sort((a, b) => b.priority - a.priority);
  return { primary: unique[0], secondary: unique[1] };
}

function getTimeGreeting(lang = 'hi', seed = 0) {
  const pack = getPack(lang);
  const hour = new Date().getHours();
  const bucket = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const list = pack.greetings[bucket] || pack.greetings.morning;
  return pickFreshReply(list, [], seed) || pack.ui.ready;
}

function generateDialogueTurn(rawText, state, explicitLang = null) {
  const baseLang = explicitLang || (state && state.language) || 'hi';
  const activeLang = detectScriptLanguage(rawText, baseLang);
  const pack = getPack(activeLang);

  const normalized = normalizeWithPhonetics(rawText, pack);
  const signals = extractSignals(normalized, pack);
  const memory = (state && state.callStatus && state.callStatus.memory) || {};
  const turnCount = (state && state.callStatus && state.callStatus.turnCount) || 0;
  const usedFollowUps = Array.isArray(memory.usedFollowUps) ? [...memory.usedFollowUps] : [];
  const usedReplies = Array.isArray(memory.usedReplies) ? [...memory.usedReplies] : [];
  const topicsCovered = Array.isArray(memory.topicsCovered) ? [...memory.topicsCovered] : [];

  let reply = '';
  let prosody = 'warm';
  let recommendEmergencyConfirm = false;
  let shouldEndCall = false;
  let careNote = null;
  let pulseUpdate = {};
  let nextTopic = memory.lastTopic || null;
  let nextFollowUp = null;
  let consumedFollowUp = null;
  let secondaryTopic = null;
  const foodItem = detectFoodItem(normalized, pack);
  if (foodItem && signals.food === 'unknown') {
    signals.food = signals.polarity === 'negative' ? 'missed' : 'taken';
  }

  // 0. Explicit Farewell
  if (isFarewell(normalized, pack) && !signals.acuteDistress) {
    return {
      language: activeLang,
      signals,
      replyHindi: pack.ui.farewell,
      reply: pack.ui.farewell,
      prosody: 'farewell',
      recommendEmergencyConfirm: false,
      shouldEndCall: true,
      careNote: null,
      pulseUpdate: {},
      nextTopic: 'wrap_up',
      nextFollowUp: null,
      consumedFollowUp: null,
      matchedItem: foodItem ? foodItem.display : null
    };
  }

  // 1. Acute Distress / Gentle SOS
  if (signals.acuteDistress) {
    prosody = 'reassuring_sos';
    recommendEmergencyConfirm = true;
    nextTopic = 'emergency';
    reply = pickFreshReply(pack.safety.emergency.replies, usedReplies, turnCount) || pack.ui.sosPrompt;

    careNote = {
      id: `note-${Date.now()}`,
      category: 'Urgent Comfort',
      severity: 'urgent',
      title: 'Maa mentioned dizziness and asked for you',
      noticed: `During her ${pack.meta.nameEn} call, Maa mentioned feeling dizzy and asked Meera to reach you.`,
      whyItMatters: 'Meera asked her to sit down, drink water, and is confirming whether to ring you immediately.',
      conversationStarter: 'Call Maa right away—speak calmly and reassure her you are on the line.',
      createdAt: new Date().toISOString()
    };

    pulseUpdate = {
      sealStatus: 'urgent',
      sealText: 'Needs a calm call now',
      emotionalWeather: 'Felt slightly dizzy just now — Meera is staying on the line with her.',
      todayNote: 'Maa mentioned feeling lightheaded during her check-in and asked for you. Meera comforted her and prompted a two-step call confirmation.',
      verbatimQuote: `“${rawText.trim()}”`,
      quoteTranslation: activeLang === 'en' ? null : `Shared directly (${pack.meta.nameEn}) because Maa asked to reach you.`
    };
  }
  // 2. Masked Distress (Pain + Missed Medicine + "don't tell Rohan")
  else if (signals.maskedDistress || (signals.pain && signals.medicine === 'missed')) {
    prosody = 'comforting';
    nextTopic = 'masked_distress';
    nextFollowUp = usedFollowUps.includes('med_check') ? null : 'med_check';
    reply = pickFreshReply(pack.safety.masked_distress.replies, usedReplies, turnCount) ||
      pickFreshReply(pack.safety.pain.replies, usedReplies, turnCount);

    careNote = {
      id: `note-${Date.now()}`,
      category: 'Masked Distress',
      severity: 'warm',
      title: 'Joint discomfort & missed morning medicine',
      noticed: `In her ${pack.meta.nameEn} chat, Maa mentioned ${signals.painLocation || 'joint'} pain and skipping her morning tablet.`,
      whyItMatters: 'She asked not to disturb you at work — classic "Main theek hoon, beta" masking.',
      conversationStarter: 'Call for 2 minutes this evening—open warmly about tea, then gently ask about her knee and tablet.',
      createdAt: new Date().toISOString()
    };

    pulseUpdate = {
      sealStatus: 'attention',
      sealText: 'Gentle check-in suggested',
      emotionalWeather: 'Sounded tired; downplayed discomfort so she wouldn’t worry you.',
      todayNote: 'Maa tried to brush off discomfort and a skipped morning tablet because she thought you were busy at work. Meera gently reminded her to rest and drink water.',
      verbatimQuote: `“${rawText.trim()}”`,
      quoteTranslation: activeLang === 'en' ? null : 'Summarized with care — avoid interrogating about the pill; open with warmth.'
    };
  }
  // 3. Loneliness / Quiet Evening
  else if (signals.loneliness) {
    prosody = 'comforting';
    nextTopic = 'loneliness';
    nextFollowUp = usedFollowUps.includes('music_mood') ? null : 'music_mood';
    reply = pickFreshReply(pack.safety.loneliness.replies, usedReplies, turnCount);

    careNote = {
      id: `note-${Date.now()}`,
      category: 'Emotional Warmth',
      severity: 'warm',
      title: 'Quiet, lonely evening at home',
      noticed: `No visitors dropped by today and she mentioned the evening feeling unusually quiet (${pack.meta.nameEn}).`,
      whyItMatters: 'A brief unhurried voice or video call tonight will lift her spirits far more than a text message.',
      conversationStarter: 'Call her for 3 minutes around 7:30 PM and ask what she had with evening tea/coffee.',
      createdAt: new Date().toISOString()
    };

    pulseUpdate = {
      sealStatus: 'attention',
      sealText: 'Would love a 2-min call tonight',
      emotionalWeather: 'Quiet evening — missing family company after a long day alone.',
      todayNote: 'Maa had her evening refreshment alone and mentioned nobody visited today. Meera kept her company warmly.',
      verbatimQuote: `“${rawText.trim()}”`,
      quoteTranslation: activeLang === 'en' ? null : 'A short, relaxed evening call from you would mean a lot today.'
    };
  }
  // 4. Missed Medicine alone
  else if (signals.medicine === 'missed') {
    prosody = 'gentle_concern';
    nextTopic = 'medicine';
    consumedFollowUp = 'med_check';
    const baseReply = pickFreshReply(pack.safety.medicine.replies, usedReplies, turnCount);
    const bridge = pickNextTopicBridge({
      ...memory, turnCount, medicineMentioned: true,
      usedFollowUps: [...usedFollowUps, 'med_check'],
      topicsCovered: [...topicsCovered, 'medicine']
    }, pack);
    const mb = maybeAttachBridge(baseReply, bridge);
    reply = mb.text;
    nextFollowUp = mb.bridged ? bridge.followUpKey : null;
    if (bridge.endCall) {
      shouldEndCall = true;
      prosody = 'farewell';
    }

    careNote = {
      id: `note-${Date.now()}`,
      category: 'Medicine Rhythm',
      severity: 'warm',
      title: 'Morning tablet slipped her mind',
      noticed: 'She mentioned forgetting her morning dose during the check-in.',
      whyItMatters: 'Meera gave a gentle, zero-guilt reminder to take it with water right away.',
      conversationStarter: 'Check in lightly tonight—no scolding, just ask if she rested well after lunch.',
      createdAt: new Date().toISOString()
    };

    pulseUpdate = {
      sealStatus: 'attention',
      sealText: 'Gentle pill reminder given',
      emotionalWeather: 'Calm and cooperative; briefly forgot her morning tablet.',
      todayNote: 'Maa mentioned her morning dose slipped her mind. Meera reminded her warmly to take it with water.'
    };
  }
  // 5. Medicine Taken alone
  else if (signals.medicine === 'taken') {
    prosody = 'joyful';
    nextTopic = 'medicine';
    consumedFollowUp = 'med_check';
    const medYes = pack.followUps.med_check && pack.followUps.med_check.yes;
    const baseReply = pickFreshReply(medYes, usedReplies, turnCount) ||
      pickFreshReply(pack.safety.medicine.replies, usedReplies, turnCount);
    const bridge = pickNextTopicBridge({
      ...memory, turnCount, medicineMentioned: true,
      usedFollowUps: [...usedFollowUps, 'med_check'],
      topicsCovered: [...topicsCovered, 'medicine']
    }, pack);
    const mb = maybeAttachBridge(baseReply, bridge);
    reply = mb.text;
    nextFollowUp = mb.bridged ? bridge.followUpKey : null;
    if (bridge.endCall) shouldEndCall = true;

    pulseUpdate = {
      sealStatus: 'calm',
      sealText: 'Spoke just now · Warm mood',
      emotionalWeather: 'Cheerful and steady; medicine routine on track.',
      todayNote: 'Maa confirmed taking her daily medicine and sounded upbeat.'
    };
  }
  // 5B. Direct Water / Hydration mention
  else if (signals.water !== 'unknown' && !signals.pain && !signals.loneliness) {
    nextTopic = 'water';
    consumedFollowUp = 'water_check';
    const wPack = WATER_FOLLOWUP_REPLIES[activeLang] || WATER_FOLLOWUP_REPLIES.hi;
    const baseReply = signals.water === 'taken' ? wPack.yes[0] : wPack.no[0];
    prosody = signals.water === 'taken' ? 'joyful' : 'gentle_concern';
    const bridge = pickNextTopicBridge({
      ...memory, turnCount,
      usedFollowUps: [...usedFollowUps, 'water_check'],
      topicsCovered: [...topicsCovered, 'water']
    }, pack);
    const mb = maybeAttachBridge(baseReply, bridge);
    reply = mb.text;
    nextFollowUp = mb.bridged ? bridge.followUpKey : null;
    if (bridge.endCall) {
      shouldEndCall = true;
      prosody = 'farewell';
    }

    pulseUpdate = {
      sealStatus: signals.water === 'taken' ? 'calm' : 'attention',
      sealText: signals.water === 'taken' ? 'Hydration on track' : 'Water reminder given',
      emotionalWeather: signals.water === 'taken'
        ? 'Staying hydrated and sounding fresh.'
        : 'Had not had water recently — Meera gave a gentle reminder.',
      todayNote: signals.water === 'taken'
        ? 'Maa confirmed drinking water during this check-in.'
        : 'Maa mentioned she had not had water yet; Meera gently reminded her to drink a glass.'
    };
  }
  // 6. Pain alone
  else if (signals.pain) {
    prosody = 'comforting';
    nextTopic = 'pain';
    nextFollowUp = usedFollowUps.includes('chores_rest') ? null : 'chores_rest';
    reply = pickFreshReply(pack.safety.pain.replies, usedReplies, turnCount);

    careNote = {
      id: `note-${Date.now()}`,
      category: 'Physical Comfort',
      severity: 'warm',
      title: `Mentioned mild ${signals.painLocation || 'body'} discomfort`,
      noticed: `She brought up ${signals.painLocation || 'body'} pain while chatting.`,
      whyItMatters: 'Worth checking whether she needs balm, warm compress, or a doctor follow-up if it continues.',
      conversationStarter: 'Ask gently if the weather change is bothering her joints today.',
      createdAt: new Date().toISOString()
    };

    pulseUpdate = {
      sealStatus: 'attention',
      sealText: 'Mild discomfort noted',
      emotionalWeather: 'Taking it slow today due to mild discomfort.',
      todayNote: `Maa mentioned some ${signals.painLocation || 'physical'} discomfort. Meera encouraged her to rest.`
    };
  }
  // 7. Compound Multi-Intent OR Follow-Up Index OR Single Topic + Polarity
  else {
    const compound = analyzeCompoundClauses(rawText, pack);
    const matchedTopic = matchTopicGroup(normalized, pack);
    const pendingKey = memory.pendingQuestion;
    const shortAns = classifyShortAnswer(normalized, pack);

    // 7A. Compound utterance ("bhindi acchi thi, par raat ko neend nahi aayi")
    if (compound) {
      const p = compound.primary;
      const s = compound.secondary;
      nextTopic = p.topic.id;
      secondaryTopic = s.topic.id;

      const polReplies = (p.topic.replies[p.polarity] && p.topic.replies[p.polarity].length)
        ? p.topic.replies[p.polarity]
        : p.topic.replies.neutral;
      const mainReply = pickFreshReply(polReplies, usedReplies, turnCount);
      const ack = (SECONDARY_ACKS[activeLang] && SECONDARY_ACKS[activeLang][s.topic.id]) || '';
      reply = `${ack}${mainReply}`;
      prosody = p.polarity === 'negative' ? 'comforting' : p.polarity === 'positive' ? 'joyful' : 'warm';
      if ((p.topic.id === 'food' || s.topic.id === 'food' || p.topic.id === 'chai' || s.topic.id === 'chai') && signals.food === 'unknown') {
        signals.food = p.polarity === 'negative' ? 'missed' : 'taken';
      }
      const nextCovered7A = [...topicsCovered, p.topic.id, s.topic.id];
      const bridge7A = pickNextTopicBridge({
        ...memory, turnCount, usedFollowUps,
        topicsCovered: nextCovered7A
      }, pack);
      const mb7A = maybeAttachBridge(reply, bridge7A);
      reply = mb7A.text;
      nextFollowUp = mb7A.bridged ? bridge7A.followUpKey : (p.topic.followUpKey && !usedFollowUps.includes(p.topic.followUpKey) ? p.topic.followUpKey : null);
      if (bridge7A.endCall) {
        shouldEndCall = true;
        prosody = 'farewell';
      }
    }
    // 7B. Wrap-up confirmation
    else if (pendingKey === 'wrap_up_confirm' && shortAns) {
      consumedFollowUp = 'wrap_up_confirm';
      if (shortAns === 'yes') {
        reply = pack.ui.farewell;
        prosody = 'farewell';
        shouldEndCall = true;
      } else {
        const fuNo = pack.followUps.wrap_up_confirm && pack.followUps.wrap_up_confirm.no;
        reply = pickFreshReply(fuNo, usedReplies, turnCount) || getTimeGreeting(activeLang, turnCount);
        prosody = 'joyful';
      }
    }
    // 7C-0. Active water_check follow-up answered cleanly with short Yes/No
    else if (pendingKey === 'water_check' && shortAns) {
      consumedFollowUp = 'water_check';
      signals.water = shortAns === 'yes' ? 'taken' : 'missed';
      const wPack = WATER_FOLLOWUP_REPLIES[activeLang] || WATER_FOLLOWUP_REPLIES.hi;
      reply = shortAns === 'yes' ? wPack.yes[0] : wPack.no[0];
      prosody = shortAns === 'yes' ? 'joyful' : 'gentle_concern';
      const bridge = pickNextTopicBridge({
        ...memory, turnCount,
        usedFollowUps: [...usedFollowUps, 'water_check'],
        topicsCovered: [...topicsCovered, 'water']
      }, pack);
      const mb = maybeAttachBridge(reply, bridge);
      reply = mb.text;
      nextFollowUp = mb.bridged ? bridge.followUpKey : null;
      if (bridge.topic) nextTopic = bridge.topic;
      if (bridge.endCall) {
        shouldEndCall = true;
        prosody = 'farewell';
      }
      pulseUpdate = {
        sealStatus: signals.water === 'taken' ? 'calm' : 'attention',
        sealText: signals.water === 'taken' ? 'Hydration on track' : 'Water reminder given',
        todayNote: signals.water === 'taken'
          ? 'Maa confirmed drinking water during this check-in.'
          : 'Maa mentioned she had not had water yet; Meera gently reminded her to drink a glass.'
      };
    }
    // 7C. Active follow-up answered cleanly
    else if (
      pendingKey &&
      pack.followUps[pendingKey] &&
      shortAns &&
      pack.followUps[pendingKey][shortAns] &&
      pack.followUps[pendingKey][shortAns].length > 0 &&
      !foodItem &&
      (!matchedTopic || matchedTopic.id === 'day_mood' || matchedTopic.id === memory.lastTopic)
    ) {
      consumedFollowUp = pendingKey;
      reply = pickFreshReply(pack.followUps[pendingKey][shortAns], usedReplies, turnCount);
      prosody = shortAns === 'yes' ? 'joyful' : 'comforting';
      if (pendingKey === 'med_check') signals.medicine = shortAns === 'yes' ? 'taken' : 'missed';
      if (pendingKey === 'ate_well' || pendingKey === 'food_taste_check' || pendingKey === 'chai_snack') {
        signals.food = shortAns === 'yes' ? 'taken' : 'missed';
      }

      const nextCovered = [...topicsCovered];
      if (pendingKey === 'med_check' && !nextCovered.includes('medicine')) nextCovered.push('medicine');
      if ((pendingKey === 'ate_well' || pendingKey === 'food_taste_check' || pendingKey === 'chai_snack') && !nextCovered.includes('food')) nextCovered.push('food');

      const bridge = pickNextTopicBridge({
        ...memory, turnCount,
        medicineMentioned: memory.medicineMentioned || pendingKey === 'med_check',
        usedFollowUps: [...usedFollowUps, pendingKey],
        topicsCovered: nextCovered
      }, pack);
      const mb = maybeAttachBridge(reply, bridge);
      reply = mb.text;
      nextFollowUp = mb.bridged ? bridge.followUpKey : null;
      if (bridge.topic) nextTopic = bridge.topic;
      if (bridge.endCall) {
        shouldEndCall = true;
        prosody = 'farewell';
      }
    }
    // 7D. Specific food item or topic matched with polarity
    else if (foodItem || (matchedTopic && matchedTopic.id !== 'day_mood')) {
      const targetGroup = (foodItem && pack.topicGroups.find((g) => g.id === 'food')) || matchedTopic;
      nextTopic = targetGroup.id;

      const polReplies = (targetGroup.replies[signals.polarity] && targetGroup.replies[signals.polarity].length)
        ? targetGroup.replies[signals.polarity]
        : targetGroup.replies.neutral;

      let chosen = pickFreshReply(polReplies, usedReplies, turnCount);
      if (foodItem && signals.polarity === 'positive' && foodItem.reaction) {
        chosen = foodItem.reaction;
      }

      reply = chosen;
      prosody = signals.polarity === 'positive' ? 'joyful' : signals.polarity === 'negative' ? 'comforting' : 'warm';

      const candidateFollowUp =
        targetGroup.id === 'food' && signals.polarity === 'negative'
          ? 'evening_food_plan'
          : targetGroup.followUpKey;

      if (turnCount < 3 && targetGroup.id !== 'food' && candidateFollowUp && !usedFollowUps.includes(candidateFollowUp)) {
        nextFollowUp = candidateFollowUp;
      } else {
        const bridge = pickNextTopicBridge({
          ...memory, turnCount, usedFollowUps,
          topicsCovered: [...topicsCovered, targetGroup.id]
        }, pack);
        const mb = maybeAttachBridge(reply, bridge);
        reply = mb.text;
        nextFollowUp = mb.bridged ? bridge.followUpKey : null;
        if (bridge.endCall) shouldEndCall = true;
      }

      if (targetGroup.id === 'food' || targetGroup.id === 'chai') {
        if (signals.food === 'unknown') {
          signals.food = signals.polarity === 'negative' ? 'missed' : 'taken';
        }
        if (targetGroup.id === 'chai' && !signals.mealSlot) signals.mealSlot = 'snack';
      }
      if (targetGroup.id === 'food' && signals.polarity === 'positive') {
        pulseUpdate = {
          sealStatus: 'calm',
          sealText: 'Spoke just now · Warm mood',
          emotionalWeather: `Enjoyed her meal${foodItem ? ` (${foodItem.display})` : ''} and sounded cheerful.`,
          todayNote: `Maa sounded happy talking about her meal today${foodItem ? ` (${foodItem.display})` : ''}.`,
          verbatimQuote: `“${rawText.trim()}”`,
          quoteTranslation: activeLang === 'en' ? null : `Cheerful everyday update (${pack.meta.nameEn}).`
        };
      }
    }
    // 7E. General day mood / polarity-aware reply + fresh topic bridge
    else {
      const dayGroup = pack.topicGroups.find((g) => g.id === 'day_mood');
      const polReplies = dayGroup && dayGroup.replies[signals.polarity] && dayGroup.replies[signals.polarity].length
        ? dayGroup.replies[signals.polarity]
        : dayGroup ? dayGroup.replies.neutral : [];

      const baseReply = pickFreshReply(polReplies, usedReplies, turnCount) || getTimeGreeting(activeLang, turnCount);
      const bridge = pickNextTopicBridge({ ...memory, turnCount, usedFollowUps, topicsCovered }, pack);
      const mb = maybeAttachBridge(baseReply, bridge);
      reply = mb.text;
      prosody = signals.polarity === 'positive' ? 'joyful' : signals.polarity === 'negative' ? 'comforting' : 'warm';
      nextFollowUp = bridge.followUpKey;
      if (bridge.topic) nextTopic = bridge.topic;
      if (bridge.endCall) shouldEndCall = true;
    }
  }

  reply = shouldEndCall ? stripQuestions(reply) : enforceSingleQuestion(reply);
  return {
    language: activeLang,
    signals,
    replyHindi: reply,
    reply,
    prosody,
    recommendEmergencyConfirm,
    shouldEndCall,
    careNote,
    pulseUpdate,
    nextTopic,
    secondaryTopic,
    nextFollowUp,
    consumedFollowUp,
    matchedItem: foodItem ? foodItem.display : null
  };
}

function getJudgeScenarios(lang = 'hi') {
  return getPack(lang).judgeScenarios;
}

module.exports = {
  getJudgeScenarios,
  getSupportedLanguages,
  extractSignals,
  getTimeGreeting,
  getTimeGreetingHindi: () => getTimeGreeting('hi'),
  generateDialogueTurn,
  getLexiconSummary
};
