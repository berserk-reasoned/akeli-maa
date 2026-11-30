'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Akeli Maa — 5-Language Deterministic Context-Graph & Phonetic Lexicon Engine
 * Includes:
 *   - 5 cultural JSON packs (hi, mr, kn, bn, en)
 *   - Curated Indian STT synonym map + Indic phonetic skeleton normalization
 *   - Compound clause secondary acknowledgments (for multi-intent utterances)
 *   - Zero-repetition reply selector (`pickFreshReply`)
 *   - Full 5-language UI labels (including localized date days/slots, fallback placeholder, silence nudge)
 */

const LEXICON_DIR = path.join(__dirname, 'lexicons');

const STT_SYNONYMS = {
  nhi: 'nahi', nahin: 'nahi', nahee: 'nahi', nai: 'nahi',
  acchi: 'achha', achhi: 'achha', accha: 'achha', acha: 'achha', achi: 'achha',
  badiya: 'badhiya', bdiya: 'badhiya',
  gooli: 'goli', goliya: 'goli', goliyaan: 'goli',
  gutne: 'ghutne', ghutno: 'ghutne', ghutnon: 'ghutne',
  davai: 'dawai', dawa: 'dawai', dava: 'dawai', dawaiya: 'dawai',
  bhendi: 'bhindi', bindi: 'bhindi',
  tabyet: 'tabiyat', tabiat: 'tabiyat', tabyat: 'tabiyat',
  nind: 'neend', neendh: 'neend',
  chay: 'chai', chaye: 'chai',
  oshadh: 'aushadh', aushad: 'aushadh', zop: 'jhop',
  matre: 'maatre', matrey: 'maatre', niddhe: 'nidde', novvu: 'novu',
  oshud: 'oshudh', osudh: 'oshudh', ghoom: 'ghum', betha: 'byatha', batha: 'byatha',
  meds: 'medicine', tablets: 'tablet', pills: 'pill'
};

const SECONDARY_ACKS = {
  hi: {
    food: 'अच्छा लगा सुनकर कि खाना बढ़िया रहा — ',
    chai: 'अच्छा किया जो चाय पी ली — ',
    medicine: 'शाबाश, दवाई समय से ले ली — ',
    sleep: 'अच्छी नींद आई यह सुनकर खुशी हुई — ',
    outdoors: 'थोड़ी ताज़ी हवा लेना बहुत अच्छा है — '
  },
  mr: {
    food: 'जेवण छान झालं हे ऐकून बरं वाटलं — ',
    chai: 'चहा झाला हे छान झालं — ',
    medicine: 'शाबास, गोळी वेळेवर घेतलीस — ',
    sleep: 'झोप छान झाली हे ऐकून आनंद झाला — ',
    outdoors: 'थोडं बाहेर फिरून येणं खूप चांगलं — '
  },
  kn: {
    food: 'ಊಟ ಚೆನ್ನಾಗಿತ್ತು ಅಂತ ಕೇಳಿ ಖುಷಿ ಆಯ್ತು — ',
    chai: 'ಕಾಫಿ ಕುಡಿದ್ರಿ ಅನ್ನೋದು ಒಳ್ಳೇದು — ',
    medicine: 'ಒಳ್ಳೇದು ಅಮ್ಮ, ಮಾತ್ರೆ ಸಮಯಕ್ಕೆ ತಗೊಂಡ್ರಿ — ',
    sleep: 'ನಿದ್ದೆ ಚೆನ್ನಾಗಿ ಆಯ್ತು ಅನ್ನೋದು ಖುಷಿ — ',
    outdoors: 'ಸ್ವಲ್ಪ ಹೊರಗೆ ಓಡಾಡೋದು ತುಂಬಾ ಒಳ್ಳೇದು — '
  },
  bn: {
    food: 'খাবারটা ভালো লেগেছে শুনে খুব খুশি হলাম — ',
    chai: 'চা খেয়ে নিয়েছো শুনে ভালো লাগলো — ',
    medicine: 'খুব ভালো করেছো মা, ওষুধ সময়মতো খেয়েছো — ',
    sleep: 'ভালো ঘুম হয়েছে শুনে নিশ্চিন্ত হলাম — ',
    outdoors: 'একটু খোলা হাওয়ায় বসা খুব ভালো — '
  },
  en: {
    food: 'So glad you enjoyed your meal — ',
    chai: 'Lovely that you had your tea — ',
    medicine: 'Well done taking your medicine on time — ',
    sleep: 'So glad you slept well — ',
    outdoors: 'Getting a bit of fresh air is wonderful — '
  }
};

const LANGUAGE_META = {
  hi: {
    code: 'hi',
    label: 'हिन्दी',
    nameEn: 'Hindi / Hinglish',
    bcp47: 'hi-IN',
    ttsVoice: 'hi-IN-SwaraNeural',
    companionName: 'मीरा',
    userAddress: 'माँ',
    sonName: 'रोहन',
    days: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
    slots: { morning: 'सुबह की बात', afternoon: 'दोपहर की बात', evening: 'शाम की बात', night: 'रात की बात' },
    defaultUi: {
      ready: 'बात करने के लिए तैयार',
      callBtn: 'बात करें',
      listening: 'आप बोलिए, मैं सुन रही हूँ',
      speaking: 'मीरा बोल रही हैं',
      bargeIn: 'रुकें / बोलें',
      doneSpeaking: 'बोल दिया (भेजें)',
      processing: 'थोड़ा रुकिए माँ…',
      replay: 'फिर से सुनें',
      endCall: 'फ़ोन रखें',
      callEnded: 'बात पूरी हुई',
      helpStrip: 'रोहन को बुलाएँ (मदद)',
      sosTitle: 'रोहन को ख़बर भेजें?',
      sosPrompt: 'माँ, क्या मैं अभी रोहन को ख़बर भेज दूँ? घबराइए मत, मैं यहीं हूँ।',
      sosConfirm: 'हाँ, रोहन को बुलाओ',
      sosCancel: 'नहीं, मैं ठीक हूँ',
      sosSent: 'रोहन को ख़बर भेज दी गई है',
      silenceNudge: 'आराम से बोलिए माँ, क्या आप सुन रही हैं? सब ठीक है ना?',
      unresponsiveAlertReply: 'माँ, आपकी आवाज़ नहीं आ रही—मैंने रोहन को तुरंत कॉल करने के लिए ख़बर भेज दी है। मैं यहीं हूँ।',
      fallbackPlaceholder: 'यहाँ बोलें या लिखें (जैसे: भिंडी अच्छी थी…)',
      demoMenuLabel: 'डेमो परिदृश्य',
      farewell: 'अच्छा माँ, आपसे बात करके बहुत अच्छा लगा। अब आप आराम कीजिए, शाम को फिर बात करेंगे। नमस्ते माँ!',
      sosConfirmReply: 'मैंने रोहन को अभी ख़बर भेज दी है माँ। घबराइए मत, आप आराम से बैठी रहिए, रोहन का फ़ोन आता ही होगा।',
      sosCancelReply: 'ठीक है माँ, निश्चिंत रहिए। मैंने रोहन को परेशान नहीं किया। मैं यहीं हूँ।'
    }
  },
  mr: {
    code: 'mr',
    label: 'मराठी',
    nameEn: 'Marathi',
    bcp47: 'mr-IN',
    ttsVoice: 'mr-IN-AarohiNeural',
    companionName: 'मीरा',
    userAddress: 'आई',
    sonName: 'रोहन',
    days: ['रविवार', 'सोमवार', 'मंगळवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
    slots: { morning: 'सकाळची गोष्ट', afternoon: 'दुपारची गोष्ट', evening: 'संध्याकाळची गोष्ट', night: 'रात्रीची गोष्ट' },
    defaultUi: {
      ready: 'बोलायला तयार आहे',
      callBtn: 'मीराशी बोला',
      listening: 'बोल आई, मी ऐकतेय',
      speaking: 'मीरा बोलतेय',
      bargeIn: 'थांबा / बोला',
      doneSpeaking: 'बोलून झालं (पाठवा)',
      processing: 'जरा थांब आई…',
      replay: 'पुन्हा ऐका',
      endCall: 'फोन ठेवा',
      callEnded: 'बोलणं झालं',
      helpStrip: 'रोहनला बोलवा (मदत)',
      sosTitle: 'रोहनला निरोप पाठवू का?',
      sosPrompt: 'आई, मी आत्ता रोहनला निरोप पाठवू का? घाबरू नकोस, मी इथेच आहे.',
      sosConfirm: 'हो, रोहनला बोलव',
      sosCancel: 'नाही, मी ठीक आहे',
      sosSent: 'रोहनला निरोप पाठवला आहे',
      silenceNudge: 'आई, तू ऐकतेयस का? सगळं ठीक आहे ना? आरामात बोल.',
      unresponsiveAlertReply: 'आई, तुझा आवाज येत नाहीये—मी रोहनला लगेच फोन करायला निरोप पाठवला आहे. मी इथेच आहे.',
      fallbackPlaceholder: 'इथे मराठीत लिहा (उदा. पोहे छान झाले होते…)',
      demoMenuLabel: 'डेमो प्रसंग',
      farewell: 'बरं आई, तुझ्याशी बोलून खूप छान वाटलं. आता थोडी विश्रांती घे, संध्याकाळी पुन्हा बोलूया. नमस्कार!',
      sosConfirmReply: 'मी आत्ताच रोहनला निरोप पाठवला आहे आई. घाबरू नकोस, शांत बस, रोहनचा फोन येईलच.',
      sosCancelReply: 'ठीक आहे आई, काळजी करू नकोस. मी रोहनला त्रास दिला नाही. मी इथेच आहे.'
    }
  },
  kn: {
    code: 'kn',
    label: 'ಕನ್ನಡ',
    nameEn: 'Kannada',
    bcp47: 'kn-IN',
    ttsVoice: 'kn-IN-SapnaNeural',
    companionName: 'ಮೀರಾ',
    userAddress: 'ಅಮ್ಮ',
    sonName: 'ರೋಹನ್',
    days: ['ಭಾನುವಾರ', 'ಸೋಮವಾರ', 'ಮಂಗಳವಾರ', 'ಬುಧವಾರ', 'ಗುರುವಾರ', 'ಶುಕ್ರವಾರ', 'ಶನಿವಾರ'],
    slots: { morning: 'ಬೆಳಗಿನ ಮಾತು', afternoon: 'ಮಧ್ಯಾಹ್ನದ ಮಾತು', evening: 'ಸಂಜೆಯ ಮಾತು', night: 'ರಾತ್ರಿಯ ಮಾತು' },
    defaultUi: {
      ready: 'ಮಾತನಾಡಲು ಸಿದ್ಧವಾಗಿದೆ',
      callBtn: 'ಮಾತನಾಡಿ',
      listening: 'ಹೇಳಿ ಅಮ್ಮ, ಕೇಳಿಸಿಕೊಳ್ತಿದ್ದೀನಿ',
      speaking: 'ಮೀರಾ ಮಾತಾಡ್ತಿದ್ದಾಳೆ',
      bargeIn: 'ನಿಲ್ಲಿಸಿ / ಹೇಳಿ',
      doneSpeaking: 'ಹೇಳಿದ್ದಾಯ್ತು (ಕಳುಹಿಸಿ)',
      processing: 'ಒಂದು ನಿಮಿಷ ಅಮ್ಮ…',
      replay: 'ಮತ್ತೆ ಕೇಳಿ',
      endCall: 'ಫೋನ್ ಇಡಿ',
      callEnded: 'ಮಾತು ಮುಗಿಯಿತು',
      helpStrip: 'ರೋಹನ್‌ನ ಕರೆಯಿರಿ (ಸಹಾಯ)',
      sosTitle: 'ರೋಹನ್‌ಗೆ ತಿಳಿಸಬೇಕಾ?',
      sosPrompt: 'ಅಮ್ಮ, ನಾನು ಈಗಲೇ ರೋಹನ್‌ಗೆ ಸುದ್ದಿ ಕಳುಹಿಸಲಾ? ಹೆದರಬೇಡಿ, ನಾನು ಇಲ್ಲೇ ಇದ್ದೀನಿ.',
      sosConfirm: 'ಹೌದು, ರೋಹನ್‌ನ ಕರೆ',
      sosCancel: 'ಬೇಡ, ನಾನು ಚೆನ್ನಾಗಿದ್ದೀನಿ',
      sosSent: 'ರೋಹನ್‌ಗೆ ಸುದ್ದಿ ಕಳುಹಿಸಲಾಗಿದೆ',
      silenceNudge: 'ಅಮ್ಮ, ನಾನು ಹೇಳೋದು ಕೇಳಿಸ್ತಿದೆಯಾ? ಎಲ್ಲಾ ಸರಿ ಇದೆಯಾ?',
      unresponsiveAlertReply: 'ಅಮ್ಮ, ನಿಮ್ಮ ಧ್ವನಿ ಕೇಳಿಸ್ತಿಲ್ಲ—ರೋಹನ್‌ಗೆ ತಕ್ಷಣ ಫೋನ್ ಮಾಡಲು ಸುದ್ದಿ ಕಳುಹಿಸಿದ್ದೀನಿ. ನಾನು ಇಲ್ಲೇ ಇದ್ದೀನಿ.',
      fallbackPlaceholder: 'ಇಲ್ಲಿ ಕನ್ನಡದಲ್ಲಿ ಬರೆಯಿರಿ (ಉದಾ: ಇಡ್ಲಿ ಚೆನ್ನಾಗಿತ್ತು…)',
      demoMenuLabel: 'ಡೆಮೊ ಸನ್ನಿವೇಶಗಳು',
      farewell: 'ಸರಿ ಅಮ್ಮ, ನಿಮ್ಮ ಜೊತೆ ಮಾತಾಡಿ ತುಂಬಾ ಖುಷಿ ಆಯ್ತು. ಈಗ ಸ್ವಲ್ಪ ವಿಶ್ರಾಂತಿ ತಗೊಳ್ಳಿ, ಸಂಜೆ ಮತ್ತೆ ಮಾತಾಡೋಣ. ನಮಸ್ಕಾರ!',
      sosConfirmReply: 'ನಾನು ಈಗಲೇ ರೋಹನ್‌ಗೆ ತಿಳಿಸಿದ್ದೀನಿ ಅಮ್ಮ. ಹೆದರಬೇಡಿ, ಆರಾಮಾಗಿ ಕೂತ್ಕೊಳ್ಳಿ, ರೋಹನ್ ಫೋನ್ ಮಾಡ್ತಾನೆ.',
      sosCancelReply: 'ಸರಿ ಅಮ್ಮ, ಚಿಂತೆ ಮಾಡಬೇಡಿ. ನಾನು ರೋಹನ್‌ಗೆ ತೊಂದರೆ ಕೊಟ್ಟಿಲ್ಲ. ನಾನು ಇಲ್ಲೇ ಇದ್ದೀನಿ.'
    }
  },
  bn: {
    code: 'bn',
    label: 'বাংলা',
    nameEn: 'Bengali',
    bcp47: 'bn-IN',
    ttsVoice: 'bn-IN-TanishaaNeural',
    companionName: 'মীরা',
    userAddress: 'মা',
    sonName: 'রোহন',
    days: ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'],
    slots: { morning: 'সকালের কথা', afternoon: 'দুপুরের কথা', evening: 'সন্ধ্যার কথা', night: 'রাতের কথা' },
    defaultUi: {
      ready: 'কথা বলার জন্য তৈরি',
      callBtn: 'কথা বলুন',
      listening: 'বলো মা, আমি শুনছি',
      speaking: 'মীরা বলছে',
      bargeIn: 'থামো / বলো',
      doneSpeaking: 'বলা হয়ে গেছে (পাঠাও)',
      processing: 'একটু দাঁড়াও মা…',
      replay: 'আবার শুনুন',
      endCall: 'ফোন রাখুন',
      callEnded: 'কথা শেষ হয়েছে',
      helpStrip: 'রোহনকে ডাকুন (সাহায্য)',
      sosTitle: 'রোহনকে খবর পাঠাবো?',
      sosPrompt: 'মা, আমি কি এখনই রোহনকে খবর পাঠাবো? ভয় পেও না, আমি এখানেই আছি।',
      sosConfirm: 'হ্যাঁ, রোহনকে ডাকো',
      sosCancel: 'না, আমি ঠিক আছি',
      sosSent: 'রোহনকে খবর পাঠানো হয়েছে',
      silenceNudge: 'মা, তুমি কি শুনতে পাচ্ছো? সব ঠিক আছে তো?',
      unresponsiveAlertReply: 'মা, তোমার কোনো সাড়া পাচ্ছি না—আমি রোহনকে এখনই ফোন করতে খবর পাঠিয়ে দিয়েছি। আমি এখানেই আছি।',
      fallbackPlaceholder: 'এখানে বাংলায় লিখুন (যেমন: ভাত ডাল ভালো ছিল…)',
      demoMenuLabel: 'ডেমো দৃশ্য',
      farewell: 'আচ্ছা মা, তোমার সাথে কথা বলে খুব ভালো লাগলো। এখন একটু বিশ্রাম নাও, সন্ধ্যায় আবার কথা বলবো। নমস্কার!',
      sosConfirmReply: 'আমি এখনই রোহনকে খবর পাঠিয়ে দিয়েছি মা। ভয় পেও না, শান্ত হয়ে বসো, রোহন এখুনি ফোন করবে।',
      sosCancelReply: 'ঠিক আছে মা, চিন্তা করো না। আমি রোহনকে ব্যস্ত করিনি। আমি এখানেই আছি।'
    }
  },
  en: {
    code: 'en',
    label: 'English',
    nameEn: 'Indian English',
    bcp47: 'en-IN',
    ttsVoice: 'en-IN-NeerjaNeural',
    companionName: 'Meera',
    userAddress: 'Maa',
    sonName: 'Rohan',
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    slots: { morning: 'Morning Chat', afternoon: 'Afternoon Chat', evening: 'Evening Chat', night: 'Night Chat' },
    defaultUi: {
      ready: 'Ready to chat',
      callBtn: 'Talk to Meera',
      listening: 'Go ahead Maa, I am listening',
      speaking: 'Meera is speaking',
      bargeIn: 'Pause / Speak',
      doneSpeaking: 'Done speaking (Send)',
      processing: 'Just a moment Maa…',
      replay: 'Hear again',
      endCall: 'End call',
      callEnded: 'Call ended warmly',
      helpStrip: 'Call Rohan (Help)',
      sosTitle: 'Let Rohan know right now?',
      sosPrompt: 'Maa, should I message Rohan to call you right away? Don’t worry, I am right here with you.',
      sosConfirm: 'Yes, call Rohan',
      sosCancel: 'No, I am fine',
      sosSent: 'Rohan has been notified',
      silenceNudge: 'Maa, can you hear me? Are you alright? Take your time.',
      unresponsiveAlertReply: 'Maa, I could not hear a response—I have alerted Rohan to call you right away. I am right here.',
      fallbackPlaceholder: 'Type as Maa (e.g., Bhindi was lovely, but I couldn’t sleep well…)',
      demoMenuLabel: 'Demo Scenarios',
      farewell: 'Alright Maa, it was so lovely chatting with you. Take a little rest now, and we will talk again this evening. Take care!',
      sosConfirmReply: 'I have alerted Rohan right away, Maa. Please sit comfortably and take a sip of water—he will call you any moment.',
      sosCancelReply: 'No problem at all, Maa. I didn’t disturb Rohan. I am right here whenever you feel like talking.'
    }
  }
};

function indicSkeleton(word) {
  return String(word || '')
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/chh/g, 'ch')
    .replace(/([kgcjtdpb])h/g, '$1')
    .replace(/[vw]/g, 'v')
    .replace(/sh/g, 's')
    .replace(/z/g, 'j')
    .replace(/(.)\1+/g, '$1');
}

function flattenStrings(val) {
  if (!val) return [];
  if (typeof val === 'string') return [val];
  if (Array.isArray(val)) return val.flatMap((item) => flattenStrings(item));
  if (typeof val === 'object') return Object.values(val).flatMap((v) => flattenStrings(v));
  return [];
}

function toReplyArray(val) {
  if (!val) return [];
  if (typeof val === 'string') return [val];
  if (Array.isArray(val)) return val.filter((x) => typeof x === 'string' && x.trim());
  if (typeof val === 'object') {
    const candidates = [val.reply, val.text, val.text_mr, val.prompt_kn, val.bengali, val.hi, val.en];
    const found = candidates.filter((x) => typeof x === 'string' && x.trim());
    if (found.length) return found;
    return flattenStrings(val).filter((x) => x.length > 8);
  }
  return [];
}

function defaultFollowUpForTopic(topicId) {
  const map = {
    food: 'ate_well',
    chai: 'chai_snack',
    sleep: 'sleep_quality',
    weather: 'outdoors_check',
    family: 'remind_son_call',
    social: 'chores_rest',
    entertainment: 'which_show',
    devotion: 'ate_well',
    outdoors: 'garden_detail',
    chores: 'chores_rest',
    day_mood: 'health_check',
    gratitude: null
  };
  return map[topicId] || null;
}

function extractJudgeScenarios(code) {
  const defaults = {
    hi: {
      masked_pain: {
        id: 'masked_pain',
        label: '1. छुपाया हुआ दर्द और भूली गोली (Masked Pain)',
        utterance: 'सुबह की गोली रह गई, घुटने में थोड़ा दर्द है… पर रोहन को मत बताना, वो ऑफिस में व्यस्त होगा।'
      },
      evening_loneliness: {
        id: 'evening_loneliness',
        label: '2. सूनी शाम और अकेलापन (Evening Loneliness)',
        utterance: 'आज कोई आया नहीं बेटा, शाम बड़ी सूनी लग रही है। बस चाय पी ली थी।'
      },
      gentle_sos: {
        id: 'gentle_sos',
        label: '3. चक्कर आना — मदद की पुष्टि (Gentle SOS)',
        utterance: 'अरे मीरा, थोड़ा चक्कर सा आ रहा है… ज़रा रोहन को बुला दो ना।'
      }
    },
    mr: {
      masked_pain: {
        id: 'masked_pain',
        label: '1. गुडघेदुखी आणि विसरलेली गोळी (Masked Pain)',
        utterance: 'सकाळची गोळी राहून गेली, गुडघे थोडे दुखतायत… पण रोहनला सांगू नकोस, तो ऑफिसमध्ये व्यस्त असेल.'
      },
      evening_loneliness: {
        id: 'evening_loneliness',
        label: '2. संध्याकाळचा एकटेपणा (Evening Loneliness)',
        utterance: 'आज कोणीच आलं नाही गं, संध्याकाळ खूप सुनंसुनं वाटतंय. फक्त चहा घेतला.'
      },
      gentle_sos: {
        id: 'gentle_sos',
        label: '3. चक्कर येणे — मदतीची खात्री (Gentle SOS)',
        utterance: 'अगं मीरा, जरा चक्कर आल्यासारखं वाटतंय… जरा रोहनला बोलाव ना.'
      }
    },
    kn: {
      masked_pain: {
        id: 'masked_pain',
        label: '1. ಮಂಡಿ ನೋವು ಮತ್ತು ಮರೆತ ಮಾತ್ರೆ (Masked Pain)',
        utterance: 'ಬೆಳಗ್ಗೆ ಮಾತ್ರೆ ಮರೆತುಬಿಟ್ಟೆ, ಮಂಡಿ ಸ್ವಲ್ಪ ನೋಯ್ತಿದೆ… ಆದ್ರೆ ರೋಹನ್‌ಗೆ ಹೇಳಬೇಡ, ಅವನು ಆಫೀಸ್‌ನಲ್ಲಿ ಬ್ಯುಸಿ ಇರ್ತಾನೆ.'
      },
      evening_loneliness: {
        id: 'evening_loneliness',
        label: '2. ಸಂಜೆಯ ಒಂಟಿತನ (Evening Loneliness)',
        utterance: 'ಇವತ್ತು ಯಾರೂ ಬರಲಿಲ್ಲ ಮಗು, ಸಂಜೆ ತುಂಬಾ ಬೇಜಾರು ಆಗ್ತಿದೆ. ಬರಿ ಕಾಫಿ ಕುಡಿದೆ ಅಷ್ಟೇ.'
      },
      gentle_sos: {
        id: 'gentle_sos',
        label: '3. ತಲೆ ಸುತ್ತು — ಸಹಾಯ ಕರೆ (Gentle SOS)',
        utterance: 'ಅಯ್ಯೋ ಮೀರಾ, ಸ್ವಲ್ಪ ತಲೆ ಸುತ್ತಿದಂಗೆ ಆಗ್ತಿದೆ… ದಯವಿಟ್ಟು ರೋಹನ್‌ನ ಕರೆಯಮ್ಮ.'
      }
    },
    bn: {
      masked_pain: {
        id: 'masked_pain',
        label: '1. হাঁটুর ব্যথা ও ভুলে যাওয়া ওষুধ (Masked Pain)',
        utterance: 'সকালের ওষুধটা খাওয়া হয়নি, হাঁটুতে একটু ব্যথা করছে… কিন্তু রোহনকে বলো না, ও অফিসে ব্যস্ত আছে।'
      },
      evening_loneliness: {
        id: 'evening_loneliness',
        label: '2. ফাঁকা সন্ধ্যা ও একাকীত্ব (Evening Loneliness)',
        utterance: 'আজ কেউ আসেনি রে, সন্ধ্যাটা খুব ফাঁকা লাগছে। শুধু এক কাপ চা খেয়েছি।'
      },
      gentle_sos: {
        id: 'gentle_sos',
        label: '3. মাথা ঘোরা — সাহায্যের ডাক (Gentle SOS)',
        utterance: 'ও মীরা, একটু মাথা ঘুরছে রে… রোহনকে একটু ডাক তো।'
      }
    },
    en: {
      masked_pain: {
        id: 'masked_pain',
        label: '1. Masked Knee Pain & Missed Tablet',
        utterance: "I forgot my morning BP tablet and my knee is aching a bit, but don't tell Rohan—he is busy at the office."
      },
      evening_loneliness: {
        id: 'evening_loneliness',
        label: '2. Quiet Lonely Evening',
        utterance: 'Nobody visited today dear, the evening feels very quiet and lonely. I just had my tea.'
      },
      gentle_sos: {
        id: 'gentle_sos',
        label: '3. Feeling Dizzy — Gentle SOS',
        utterance: 'Meera, I am feeling a little dizzy right now… please call Rohan for me.'
      }
    }
  };
  return defaults[code] || defaults.hi;
}

function normalizePack(code, raw) {
  const meta = LANGUAGE_META[code];
  const wl = raw.word_lists || {};

  const wordLists = {
    negation: Array.from(new Set([...flattenStrings(wl.negation), 'nahi', 'nhi', 'nahin', 'not', "didn't", "don't", 'no'].map((s) => s.toLowerCase()))),
    positive: Array.from(new Set([...flattenStrings(wl.positive), 'accha', 'acchi', 'achha', 'achhi', 'badhiya', 'badiya', 'tasty', 'mast', 'lovely', 'nice', 'good'].map((s) => s.toLowerCase()))),
    negative: Array.from(new Set([...flattenStrings(wl.negative), 'pasand nhi', 'pasand nahi', 'accha nahi', 'acchi nahi', 'achha nhi', "didn't like", 'bland', 'bekar', 'kharab'].map((s) => s.toLowerCase()))),
    affirmative: Array.from(new Set([...flattenStrings(wl.affirmative), 'haan', 'han', 'हाँ', 'हां', 'yes', 'ho', 'हो', 'ಹೌದು', 'হ্যাঁ'].map((s) => s.toLowerCase()))),
    negativeShort: Array.from(new Set([...flattenStrings(wl.negative_short), 'nahi', 'nhi', 'नहीं', 'no', 'नाही', 'ಇಲ್ಲ', 'না'].map((s) => s.toLowerCase()))),
    farewell: Array.from(new Set([...flattenStrings(wl.farewell), 'bas itna hi', 'rakhti hoon', 'बस इतना ही', 'अब रखती हूँ', 'bye'].map((s) => s.toLowerCase())))
  };

  const rawFoods =
    raw.indian_food_items ||
    raw.maharashtrian_foods ||
    raw.karnataka_foods ||
    raw.food_items ||
    raw.everyday_indian_foods ||
    [];

  const foodItems = rawFoods.map((f) => {
    const display = f.display_name || f.name_mr || f.name_kn || f.bengali || f.name || f.id || '';
    const triggers = Array.from(new Set([
      ...flattenStrings(f.matchers),
      ...flattenStrings(f.triggers_devanagari),
      ...flattenStrings(f.triggers_romanized),
      ...flattenStrings(f.triggers_kn),
      ...flattenStrings(f.triggers_roman),
      ...flattenStrings(f.aliases),
      f.bengali, f.romanized, f.name, f.name_en, display
    ].filter(Boolean).map((s) => String(s).toLowerCase())));
    return {
      id: f.id || display,
      display,
      triggers,
      reaction: f.warm_reaction_mr || f.reaction_kn || f.warm_mention || null
    };
  });

  const rawTopics = raw.topic_groups || raw.topics || {};
  const topicGroups = Object.entries(rawTopics).map(([id, obj]) => {
    const triggers = Array.from(new Set([
      ...flattenStrings(obj.triggers),
      ...flattenStrings(obj.triggers_devanagari),
      ...flattenStrings(obj.triggers_romanized),
      ...flattenStrings(obj.triggers_kn),
      ...flattenStrings(obj.triggers_roman)
    ].filter(Boolean).map((s) => s.toLowerCase())));
    const rep = obj.replies || {};
    const followUps = flattenStrings(obj.follow_up_keys || obj.follow_up_key || []);
    return {
      id,
      triggers,
      replies: {
        positive: toReplyArray(rep.positive),
        negative: toReplyArray(rep.negative),
        neutral: toReplyArray(rep.neutral)
      },
      followUpKey: followUps[0] || defaultFollowUpForTopic(id)
    };
  });

  // Build fast phonetic skeleton lookup for >=5 char ASCII keywords
  const phoneticMap = new Map();
  const exactKeywords = new Set();
  for (const g of topicGroups) {
    for (const kw of g.triggers) {
      exactKeywords.add(kw);
      if (/^[a-z]{5,}$/.test(kw)) {
        const sk = indicSkeleton(kw);
        if (!phoneticMap.has(sk)) phoneticMap.set(sk, kw);
      }
    }
  }
  for (const f of foodItems) {
    for (const kw of f.triggers) {
      exactKeywords.add(kw);
      if (/^[a-z]{5,}$/.test(kw)) {
        const sk = indicSkeleton(kw);
        if (!phoneticMap.has(sk)) phoneticMap.set(sk, kw);
      }
    }
  }

  const rawFollowUps =
    raw.follow_up_replies || raw.context_followups || raw.context_follow_ups || raw.context_aware_follow_ups || {};
  const followUps = {};
  for (const [key, val] of Object.entries(rawFollowUps)) {
    followUps[key] = { yes: toReplyArray(val.yes), no: toReplyArray(val.no) };
  }

  const topicBridges = (raw.topic_bridges || [])
    .map((b, idx) => {
      if (typeof b === 'string') return { id: `bridge-${idx}`, toTopic: null, prompt: b };
      const prompt = b.prompt || b.text_mr || b.prompt_kn || b.bengali || b.text || '';
      return { id: b.id || `bridge-${idx}`, toTopic: b.to_topic || null, prompt };
    })
    .filter((b) => b.prompt);

  const rawSafety = raw.safety_and_care_responses || raw.care_and_safety_responses || raw.sensitive_and_care_responses || {};
  const safety = {};
  for (const key of ['emergency', 'masked_distress', 'loneliness', 'pain', 'medicine']) {
    const entry = rawSafety[key] || {};
    const triggers = Array.from(new Set([
      ...flattenStrings(entry.triggers),
      ...flattenStrings(entry.triggers_devanagari),
      ...flattenStrings(entry.triggers_romanized),
      ...flattenStrings(entry.triggers_kn),
      ...flattenStrings(entry.triggers_roman)
    ].filter(Boolean).map((s) => s.toLowerCase())));
    const replies = toReplyArray(entry.replies || entry.responses || entry.reply || entry.taken || entry.missed || entry);
    safety[key] = { triggers, replies };
  }

  const g = raw.greetings || {};
  return {
    code,
    meta,
    greetings: {
      morning: toReplyArray(g.morning),
      afternoon: toReplyArray(g.afternoon),
      evening: toReplyArray(g.evening)
    },
    wordLists,
    foodItems,
    topicGroups,
    phoneticMap,
    exactKeywords,
    followUps,
    topicBridges,
    safety,
    judgeScenarios: extractJudgeScenarios(code),
    ui: meta.defaultUi
  };
}

const PACKS = {};
for (const code of Object.keys(LANGUAGE_META)) {
  const filePath = path.join(LEXICON_DIR, `${code}.json`);
  if (fs.existsSync(filePath)) {
    PACKS[code] = normalizePack(code, JSON.parse(fs.readFileSync(filePath, 'utf8')));
  }
}

function getPack(langCode) {
  return PACKS[langCode] || PACKS.hi;
}

function getSupportedLanguages() {
  return Object.values(LANGUAGE_META).map((m) => ({
    code: m.code, label: m.label, nameEn: m.nameEn, bcp47: m.bcp47, ttsVoice: m.ttsVoice
  }));
}

function normalizeWithPhonetics(rawText, pack) {
  const cleaned = String(rawText || '')
    .normalize('NFC')
    .replace(/[\u093C\u200B-\u200D]/g, '')
    .toLowerCase()
    .replace(/[.,!?।…—–\-]+/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .map((tok) => {
      if (STT_SYNONYMS[tok]) return STT_SYNONYMS[tok];
      if (pack.exactKeywords.has(tok)) return tok;
      if (/^[a-z]{5,}$/.test(tok)) {
        const sk = indicSkeleton(tok);
        if (pack.phoneticMap.has(sk)) return pack.phoneticMap.get(sk);
      }
      return tok;
    })
    .join(' ');
}

function detectScriptLanguage(rawText, fallbackLang = 'hi') {
  const s = String(rawText || '');
  if (/[\u0C80-\u0CFF]/.test(s)) return 'kn';
  if (/[\u0980-\u09FF]/.test(s)) return 'bn';
  return fallbackLang;
}

function detectFoodItem(normalizedText, pack) {
  let best = null;
  let bestLen = 0;
  for (const item of pack.foodItems) {
    for (const kw of item.triggers) {
      if (kw.length >= 2 && normalizedText.includes(kw) && kw.length > bestLen) {
        best = item;
        bestLen = kw.length;
      }
    }
  }
  return best;
}

function detectPolarity(normalizedText, pack) {
  const wl = pack.wordLists;
  for (const neg of wl.negative) {
    if (neg.length >= 2 && normalizedText.includes(neg)) return 'negative';
  }
  const hasNegation = wl.negation.some((w) => w.length >= 2 && normalizedText.includes(w));
  const hasPositive = wl.positive.some((w) => w.length >= 2 && normalizedText.includes(w));
  if (hasPositive && hasNegation) return 'negative';
  if (hasPositive) return 'positive';
  if (hasNegation) return 'negative';
  return 'neutral';
}

function classifyShortAnswer(normalizedText, pack) {
  const wl = pack.wordLists;
  const polarity = detectPolarity(normalizedText, pack);
  if (polarity === 'negative') return 'no';
  for (const n of wl.negativeShort) {
    if (n.length >= 2 && normalizedText.includes(n)) return 'no';
  }
  if (polarity === 'positive') return 'yes';
  for (const y of wl.affirmative) {
    if (y.length >= 2 && normalizedText.includes(y)) return 'yes';
  }
  return null;
}

function isFarewell(normalizedText, pack) {
  return pack.wordLists.farewell.some((w) => w.length >= 2 && normalizedText.includes(w));
}

function matchTopicGroup(normalizedText, pack) {
  let best = null;
  let bestScore = 0;
  for (const group of pack.topicGroups) {
    let score = 0;
    for (const kw of group.triggers) {
      if (kw.length >= 2 && normalizedText.includes(kw)) score += kw.length >= 5 ? 3 : 2;
    }
    if (group.id === 'day_mood' && score > 0) score -= 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = group;
    }
  }
  return best;
}

function pickFreshReply(arr, usedReplies = [], seed = 0) {
  if (!arr || arr.length === 0) return '';
  const unused = arr.filter((r) => !usedReplies.includes(r));
  const pool = unused.length > 0 ? unused : arr;
  return pool[Math.abs(seed) % pool.length];
}

const CARE_BRIDGE_PROMPTS = {
  water_check: {
    hi: ' अच्छा माँ, क्या आपने अभी थोड़ा पानी पिया?',
    mr: ' बरं आई, आत्ता थोडं पाणी प्यायलीस का?',
    kn: ' ಅಮ್ಮ, ಈಗ ಸ್ವಲ್ಪ ನೀರು ಕುಡಿದಿರಾ?',
    bn: ' আচ্ছা মা, এখন একটু জল খেয়েছো কি?',
    en: ' By the way Maa, have you had a glass of water recently?'
  },
  med_check: {
    hi: ' और माँ, क्या आज की दवाई समय पर ले ली?',
    mr: ' आणि आई, आजची गोळी वेळेवर घेतलीस का?',
    kn: ' ಮತ್ತೆ ಅಮ್ಮ, ಇವತ್ತಿನ ಮಾತ್ರೆ ಸಮಯಕ್ಕೆ ತಗೊಂಡಿರಾ?',
    bn: ' আর মা, আজকের ওষুধটা কি সময়মতো খেয়ে নিয়েছো?',
    en: ' And Maa, did you take your medicine on time today?'
  },
  ate_well: {
    hi: ' अच्छा माँ, क्या आज समय पर खाना खा लिया?',
    mr: ' बरं आई, आज वेळेवर जेवण झालं का?',
    kn: ' ಅಮ್ಮ, ಇವತ್ತು ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಊಟ ಆಯ್ತಾ?',
    bn: ' আচ্ছা মা, আজ সময়মতো খাওয়া হয়েছে তো?',
    en: ' Have you had your meal on time today, Maa?'
  }
};

const FINAL_WRAP_UP_STATEMENTS = {
  hi: ' आपसे बात करके बहुत अच्छा लगा माँ। अब आप थोड़ा आराम कीजिए, आज की बात यहीं पूरी करते हैं। जब भी मन करे, बस बटन दबाकर बुला लीजिएगा।',
  mr: ' तुझ्याशी बोलून खूप छान वाटलं आई. आता थोडी विश्रांती घे, आजची गप्पागोष्ट इथेच थांबवूया. कधीही मन केलं तर फक्त बटण दाब.',
  kn: ' ನಿಮ್ಮ ಜೊತೆ ಮಾತಾಡಿ ತುಂಬಾ ಖುಷಿ ಆಯ್ತು ಅಮ್ಮ. ಈಗ ಸ್ವಲ್ಪ ವಿಶ್ರಾಂತಿ ತಗೊಳ್ಳಿ, ಇವತ್ತಿನ ಮಾತು ಇಲ್ಲಿಗೆ ಮುಗಿಸೋಣ. ಯಾವಾಗ ಬೇಕಾದ್ರೂ ಬಟನ್ ಒತ್ತಿ ಕರೆಯಿರಿ.',
  bn: ' তোমার সাথে কথা বলে খুব ভালো লাগলো মা। এখন একটু বিশ্রাম নাও, আজকের কথা এখানেই শেষ করছি। যখনই মন চাইবে, শুধু বোতাম টিপে ডেকো।',
  en: ' It was so lovely talking with you, Maa. Please get some rest now—let us wrap up our chat for now, and tap the button anytime you feel like talking.'
};

function pickNextTopicBridge(memory, pack) {
  const used = memory.usedFollowUps || [];
  const covered = memory.topicsCovered || [];
  const turnCount = memory.turnCount || 0;
  const code = pack.code || 'hi';

  // Final follow-up: NO question at all, warm statement-only wrap-up
  const careDone = (covered.includes("food") || used.includes("ate_well")) && (covered.includes("water") || used.includes("water_check")) && (memory.medicineMentioned || covered.includes("medicine") || used.includes("med_check"));
  if (careDone || turnCount >= 3) {
    return {
      prompt: FINAL_WRAP_UP_STATEMENTS[code] || FINAL_WRAP_UP_STATEMENTS.hi,
      followUpKey: null,
      topic: 'wrap_up',
      endCall: true,
      finalWrapUp: true
    };
  }

  // Prioritize the 3 real-time daily care check-ins: Food -> Water -> Medicine
  if (!covered.includes('food') && !used.includes('ate_well')) {
    return {
      prompt: CARE_BRIDGE_PROMPTS.ate_well[code] || CARE_BRIDGE_PROMPTS.ate_well.hi,
      followUpKey: 'ate_well',
      topic: 'food'
    };
  }
  if (!covered.includes('water') && !used.includes('water_check')) {
    return {
      prompt: CARE_BRIDGE_PROMPTS.water_check[code] || CARE_BRIDGE_PROMPTS.water_check.hi,
      followUpKey: 'water_check',
      topic: 'water'
    };
  }
  if (!memory.medicineMentioned && !covered.includes('medicine') && !used.includes('med_check')) {
    return {
      prompt: CARE_BRIDGE_PROMPTS.med_check[code] || CARE_BRIDGE_PROMPTS.med_check.hi,
      followUpKey: 'med_check',
      topic: 'medicine'
    };
  }

  for (let i = 0; i < pack.topicBridges.length; i += 1) {
    const b = pack.topicBridges[(i + turnCount) % pack.topicBridges.length];
    const targetTopic = b.toTopic || `bridge_${i}`;
    if (!covered.includes(targetTopic) && !used.includes(b.id)) {
      return {
        prompt: ` ${b.prompt}`,
        followUpKey: defaultFollowUpForTopic(targetTopic) || 'health_check',
        topic: targetTopic
      };
    }
  }

  return {
    prompt: FINAL_WRAP_UP_STATEMENTS[code] || FINAL_WRAP_UP_STATEMENTS.hi,
    followUpKey: null,
    topic: 'wrap_up',
    endCall: true,
    finalWrapUp: true
  };
}

function getLexiconSummary() {
  const perLanguage = {};
  let totalKeywords = 0;
  let totalFoods = 0;
  let totalFollowUps = 0;

  for (const [code, pack] of Object.entries(PACKS)) {
    const kwCount =
      pack.topicGroups.reduce((s, g) => s + g.triggers.length, 0) +
      Object.values(pack.wordLists).reduce((s, arr) => s + arr.length, 0);
    totalKeywords += kwCount;
    totalFoods += pack.foodItems.length;
    totalFollowUps += Object.keys(pack.followUps).length;
    perLanguage[code] = {
      name: pack.meta.nameEn,
      ttsVoice: pack.meta.ttsVoice,
      topicGroups: pack.topicGroups.length,
      keywords: kwCount,
      foodItems: pack.foodItems.length,
      followUpContexts: Object.keys(pack.followUps).length,
      topicBridges: pack.topicBridges.length
    };
  }

  return {
    engineType: 'Deterministic Multilingual Context-Graph & Phonetic Safety Engine',
    languages: Object.keys(PACKS),
    totalLanguages: Object.keys(PACKS).length,
    totalKeywords,
    totalFoods,
    totalFollowUps,
    perLanguage
  };
}

module.exports = {
  LANGUAGE_META,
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
};
