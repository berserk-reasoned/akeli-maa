'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');

/**
 * 5 Culturally Localized Seed Profiles:
 * Selecting a language switches both Maa's screen and the Son's Family Care Pulse content
 * to that language/city—while strictly setting `quoteTranslation: null` in English (`en`)
 * so English never repeats itself.
 */
const SEED_PROFILES = {
  hi: {
    profile: {
      motherName: 'सविता माँ',
      motherNameLatin: 'Savita Maa',
      companionName: 'मीरा',
      childName: 'Rohan',
      childNameHindi: 'रोहन',
      motherCity: 'Lucknow',
      subtitle: 'Savita Maa · Lucknow'
    },
    pulse: {
      sealStatus: 'calm',
      sealText: 'Spoke this morning · 6 min',
      emotionalWeather: 'सुबह की अदरक चाय के बाद शांत और प्रसन्न मन।',
      todayNote: 'माँ ने सुबह बरामदे में चाय पी और बताया कि लखनऊ में आज मौसम सुहावना है। वे आराम से बात कर रही थीं और पूछ रही थीं कि आप ऑफिस में समय से खाना खा रहे हैं या नहीं।',
      verbatimQuote: '“अदरक वाली चाय पी ली है बेटा, तू ऑफिस में लंच मत भूलना।”',
      quoteTranslation: '“Had my ginger tea, beta — don’t skip lunch at the office.”',
      careNotes: [
        {
          id: 'seed-hi-1',
          category: 'Routine',
          severity: 'calm',
          title: 'सुबह की चाय और खुश मिज़ाज',
          noticed: 'आवाज़ ताज़ा और शांत थी; दोपहर में मेथी पराठा बनाने की बात की।',
          whyItMatters: 'Consistent morning rhythm with no signs of fatigue.',
          conversationStarter: 'रात को 2 मिनट कॉल करके मेथी पराठे की रेसिपी पूछ लेना।'
        }
      ],
      smallThings: [
        { id: 'st-1', text: 'सुबह की बी पी गोली की याद (Morning BP check)', status: 'pending' },
        { id: 'st-2', text: 'तुलसी को जल और बरामदे में धूप', status: 'done' }
      ],
      tomorrowTopics: [
        'बरामदे के मोगरे के पौधे के बारे में पूछें',
        'शाम की चाय के साथ लता जी के पुराने गाने'
      ]
    }
  },
  mr: {
    profile: {
      motherName: 'सुनंदा आई',
      motherNameLatin: 'Sunanda Aai',
      companionName: 'मीरा',
      childName: 'Rohan',
      childNameHindi: 'रोहन',
      motherCity: 'Pune',
      subtitle: 'Sunanda Aai · Pune'
    },
    pulse: {
      sealStatus: 'calm',
      sealText: 'Spoke this morning · 6 min',
      emotionalWeather: 'सकाळच्या चहानंतर शांत आणि प्रसन्न मूड.',
      todayNote: 'आईने सकाळी अंगणात बसून कांदे पोहे आणि चहा घेतला. पुण्यात आज हवा छान आहे असं ती म्हणाली आणि तू वेळेवर जेवतोस का अशी चौकशी केली.',
      verbatimQuote: '“सकाळचा चहा झाला रे बाळा, तू ऑफिसमध्ये डबा वेळेवर खा.”',
      quoteTranslation: '“Had my morning tea dear — make sure you eat your tiffin on time at work.”',
      careNotes: [
        {
          id: 'seed-mr-1',
          category: 'Routine',
          severity: 'calm',
          title: 'सकाळचा चहा आणि छान मूड',
          noticed: 'आवाज ताजातवाना होता; दुपारी वरण-भात करण्याची तयारी केली आहे.',
          whyItMatters: 'Steady morning routine with relaxed tone.',
          conversationStarter: 'संध्याकाळी २ मिनिटं फोन करून आजच्या कांदे पोह्यांबद्दल विचार.'
        }
      ],
      smallThings: [
        { id: 'st-1', text: 'सकाळची बी पी गोळी (Morning BP check)', status: 'pending' },
        { id: 'st-2', text: 'अंगणातला मोगरा आणि सकाळची पूजा', status: 'done' }
      ],
      tomorrowTopics: [
        'सोसायटीच्या बागेत फिरायला गेल्याबद्दल विचारा',
        'संध्याकाळी मराठी अभंग ऐकण्याची आठवण'
      ]
    }
  },
  kn: {
    profile: {
      motherName: 'ಲಕ್ಷ್ಮಿ ಅಮ್ಮ',
      motherNameLatin: 'Lakshmi Amma',
      companionName: 'ಮೀರಾ',
      childName: 'Rohan',
      childNameHindi: 'ರೋಹನ್',
      motherCity: 'Mysuru',
      subtitle: 'Lakshmi Amma · Mysuru'
    },
    pulse: {
      sealStatus: 'calm',
      sealText: 'Spoke this morning · 6 min',
      emotionalWeather: 'ಬೆಳಗಿನ ಫಿಲ್ಟರ್ ಕಾಫಿಯ ನಂತರ ಶಾಂತ ಮತ್ತು ಖುಷಿಯ ಮನಸ್ಸು.',
      todayNote: 'ಅಮ್ಮ ಬೆಳಗ್ಗೆ ಬಿಸಿ ಫಿಲ್ಟರ್ ಕಾಫಿ ಕುಡಿದು ಮೈಸೂರಿನ ತಂಪಾದ ಗಾಳಿಯ ಬಗ್ಗೆ ಮಾತಾಡಿದರು. ನೀವು ಆಫೀಸ್‌ನಲ್ಲಿ ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಊಟ ಮಾಡ್ತಿದ್ದೀರಾ ಅಂತ ಕೇಳಿದರು.',
      verbatimQuote: '“ಬೆಳಗ್ಗೆ ಕಾಫಿ ಆಯ್ತು ಮಗು, ನೀನು ಆಫೀಸ್‌ನಲ್ಲಿ ಊಟ ಮರೀಬೇಡ.”',
      quoteTranslation: '“Had my morning coffee dear — don’t forget to eat lunch at the office.”',
      careNotes: [
        {
          id: 'seed-kn-1',
          category: 'Routine',
          severity: 'calm',
          title: 'ಬೆಳಗಿನ ಕಾಫಿ ಮತ್ತು ಉತ್ಸಾಹ',
          noticed: 'ಧ್ವನಿ ತುಂಬಾ ಲವಲವಿಕೆಯಿಂದ ಇತ್ತು; ಮಧ್ಯಾಹ್ನ ಬಿಸಿಬೇಳೆ ಬಾತ್ ಮಾಡೋದಾಗಿ ಹೇಳಿದರು.',
          whyItMatters: 'Calm morning rhythm and cheerful voice.',
          conversationStarter: 'ಸಂಜೆ 2 ನಿಮಿಷ ಕಾಲ್ ಮಾಡಿ ಮಲ್ಲಿಗೆ ಹೂವು ಮತ್ತು ಊಟದ ಬಗ್ಗೆ ಕೇಳಿ.'
        }
      ],
      smallThings: [
        { id: 'st-1', text: 'ಬೆಳಗಿನ ಬಿ ಪಿ ಮಾತ್ರೆ (Morning BP check)', status: 'pending' },
        { id: 'st-2', text: 'ದೇವರ ಪೂಜೆ ಮತ್ತು ಮಲ್ಲಿಗೆ ಹೂವು', status: 'done' }
      ],
      tomorrowTopics: [
        'ಮನೆ ಮುಂದಿನ ಮಲ್ಲಿಗೆ ಗಿಡದ ಬಗ್ಗೆ ಕೇಳಿ',
        'ಸಂಜೆ ಹಳೆಯ ಕನ್ನಡ ಭಾವಗೀತೆ ಕೇಳುವುದು'
      ]
    }
  },
  bn: {
    profile: {
      motherName: 'অঞ্জলি মা',
      motherNameLatin: 'Anjali Maa',
      companionName: 'মীরা',
      childName: 'Rohan',
      childNameHindi: 'রোহন',
      motherCity: 'Kolkata',
      subtitle: 'Anjali Maa · Kolkata'
    },
    pulse: {
      sealStatus: 'calm',
      sealText: 'Spoke this morning · 6 min',
      emotionalWeather: 'সকালের চা-মুড়ির পর শান্ত আর ফুরফুরে মন।',
      todayNote: 'মা সকালে বারান্দায় বসে চা খেয়েছেন আর কলকাতার মিষ্টি হাওয়ার কথা বললেন। তুমি অফিসে ঠিক সময়ে লাঞ্চ করছো কিনা জানতে চাইছিলেন।',
      verbatimQuote: '“সকালের চা হয়ে গেছে বাবা, তুই অফিসে সময়মতো খেয়ে নিস।”',
      quoteTranslation: '“Had my morning tea dear — make sure you eat on time at the office.”',
      careNotes: [
        {
          id: 'seed-bn-1',
          category: 'Routine',
          severity: 'calm',
          title: 'সকালের চা ও খোশমেজাজ',
          noticed: 'গলা বেশ চনমনে ছিল; দুপুরে শুক্তো আর ডাল রান্নার কথা বললেন।',
          whyItMatters: 'Consistent morning rhythm and warm voice tone.',
          conversationStarter: 'সন্ধ্যায় ২ মিনিট ফোন করে শুক্তো রান্নার গল্প শুনো।'
        }
      ],
      smallThings: [
        { id: 'st-1', text: 'সকালের বি পি ওষুধ (Morning BP check)', status: 'pending' },
        { id: 'st-2', text: 'বারান্দায় চা আর রবীন্দ্রসঙ্গীত', status: 'done' }
      ],
      tomorrowTopics: [
        'বারান্দার গাছগুলোর খবর নেওয়া',
        'বিকেলে পুরনো রবীন্দ্রসঙ্গীত শোনা'
      ]
    }
  },
  en: {
    profile: {
      motherName: 'Meenakshi Maa',
      motherNameLatin: 'Meenakshi Maa',
      companionName: 'Meera',
      childName: 'Rohan',
      childNameHindi: 'Rohan',
      motherCity: 'Bengaluru',
      subtitle: 'Meenakshi Maa · Bengaluru'
    },
    pulse: {
      sealStatus: 'calm',
      sealText: 'Spoke this morning · 6 min',
      emotionalWeather: 'Calm and bright after morning filter coffee on the balcony.',
      todayNote: 'Maa enjoyed her morning filter coffee in the cool Bengaluru breeze and sounded completely unhurried. She reminded you not to skip lunch between meetings.',
      verbatimQuote: '“Had my morning coffee on the balcony, beta — please don’t skip lunch at the office.”',
      quoteTranslation: null, // Strictly null in English mode -> zero duplicate repetition
      careNotes: [
        {
          id: 'seed-en-1',
          category: 'Routine',
          severity: 'calm',
          title: 'Unhurried morning coffee & cheerful tone',
          noticed: 'Sounded well-rested and talked warmly about making sambar and bhindi for lunch.',
          whyItMatters: 'Steady morning routine with zero signs of fatigue.',
          conversationStarter: 'Call for 2 minutes tonight and ask how the bhindi turned out.'
        }
      ],
      smallThings: [
        { id: 'st-1', text: 'Morning BP tablet check-in', status: 'pending' },
        { id: 'st-2', text: 'Balcony walk and morning crossword', status: 'done' }
      ],
      tomorrowTopics: [
        'Ask how the balcony jasmine plant is blooming',
        'Play classic evening melodies after tea'
      ]
    }
  }
};


function buildInitialWaterHourly(now = new Date()) {
  const hour = now.getHours();
  const slots = [
    { id: 'h08', hour: 8, label: '8 AM' },
    { id: 'h10', hour: 10, label: '10 AM' },
    { id: 'h12', hour: 12, label: '12 PM' },
    { id: 'h14', hour: 14, label: '2 PM' },
    { id: 'h16', hour: 16, label: '4 PM' },
    { id: 'h18', hour: 18, label: '6 PM' },
    { id: 'h20', hour: 20, label: '8 PM' }
  ];
  // Pick the active slot closest to current hour (never ahead of schedule)
  let currentIdx = 0;
  for (let i = 0; i < slots.length; i += 1) {
    if (hour >= slots[i].hour) currentIdx = i;
  }
  return slots.map((s, idx) => ({
    ...s,
    status: idx < currentIdx ? 'taken' : idx === currentIdx ? 'pending' : 'upcoming',
    isCurrent: idx === currentIdx
  }));
}

function buildInitialFoodMealTimes(now = new Date()) {
  const hour = now.getHours();
  const meals = [
    { id: 'breakfast', label: 'Breakfast', time: '8 AM', startHour: 0, endHour: 11 },
    { id: 'lunch', label: 'Lunch', time: '1 PM', startHour: 11, endHour: 15 },
    { id: 'snack', label: 'Chai / Snack', time: '4 PM', startHour: 15, endHour: 19 },
    { id: 'dinner', label: 'Dinner', time: '8 PM', startHour: 19, endHour: 24 }
  ];
  let currentIdx = meals.findIndex((m) => hour >= m.startHour && hour < m.endHour);
  if (currentIdx < 0) currentIdx = 0;
  return meals.map((m, idx) => ({
    id: m.id,
    label: m.label,
    time: m.time,
    status: idx < currentIdx ? 'taken' : idx === currentIdx ? 'pending' : 'upcoming',
    dish: null,
    isCurrent: idx === currentIdx
  }));
}

function createSeedState(lang = 'hi') {
  const code = SEED_PROFILES[lang] ? lang : 'hi';
  const seed = SEED_PROFILES[code];
  const now = new Date();

  return {
    version: 4,
    language: code,
    updatedAt: now.toISOString(),
    profile: { ...seed.profile },
    callStatus: {
      active: false,
      state: 'IDLE',
      startedAt: null,
      lastSpokenAt: new Date(now.getTime() - 1000 * 60 * 42).toISOString(),
      lastDurationLabel: '6 min',
      turnCount: 0,
      memory: {
        medicineMentioned: false,
        painMentioned: false,
        lonelinessMentioned: false,
        maskedDistressDetected: false,
        lastTopic: null,
        pendingQuestion: null,
        lastPolarity: 'neutral',
        lastDish: null,
        usedFollowUps: [],
        usedReplies: [],
        topicsCovered: []
      }
    },
    pulse: {
      ...seed.pulse,
      careNotes: seed.pulse.careNotes.map((n) => ({ ...n, createdAt: new Date(now.getTime() - 1000 * 60 * 42).toISOString() })),
      smallThings: seed.pulse.smallThings.map((s) => ({ ...s })),
      tomorrowTopics: [...seed.pulse.tomorrowTopics],
      urgentAlert: null,
      medicineWeek7Days: [
        { day: 'M', status: 'taken' },
        { day: 'T', status: 'taken' },
        { day: 'W', status: 'taken' },
        { day: 'T', status: 'missed' },
        { day: 'F', status: 'taken' },
        { day: 'S', status: 'taken' },
        { day: 'S', status: 'pending', isToday: true }
      ],
      waterHourly: buildInitialWaterHourly(now),
      foodMealTimes: buildInitialFoodMealTimes(now),
      rhythm7Days: [
        { day: 'M', done: true },
        { day: 'T', done: true },
        { day: 'W', done: true },
        { day: 'T', done: false },
        { day: 'F', done: true },
        { day: 'S', done: true },
        { day: 'S', done: true }
      ]
    },
    recentTurns: []
  };
}

class StateStore {
  constructor() {
    this.subscribers = new Set();
    this.state = this._load();
  }

  _ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  _load() {
    try {
      this._ensureDir();
      if (fs.existsSync(STATE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        if (parsed && parsed.version === 4 && parsed.pulse && parsed.profile) {
          return parsed;
        }
      }
    } catch (_err) {}
    const seed = createSeedState('hi');
    this._save(seed);
    return seed;
  }

  _save(nextState) {
    try {
      this._ensureDir();
      const tmp = `${STATE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(nextState, null, 2), 'utf8');
      fs.renameSync(tmp, STATE_FILE);
    } catch (_err) {}
  }

  getState() {
    return this.state;
  }

  subscribe(res) {
    this.subscribers.add(res);
    return () => this.subscribers.delete(res);
  }

  broadcast(eventType, payload) {
    const data = JSON.stringify({
      type: eventType,
      timestamp: new Date().toISOString(),
      state: this.state,
      ...(payload || {})
    });
    for (const res of this.subscribers) {
      try {
        res.write(`event: ${eventType}\ndata: ${data}\n\n`);
      } catch (_err) {
        this.subscribers.delete(res);
      }
    }
  }

  mutate(mutator, eventType = 'state_update', extraPayload = null) {
    mutator(this.state);
    this.state.updatedAt = new Date().toISOString();
    this._save(this.state);
    this.broadcast(eventType, extraPayload);
    return this.state;
  }

  switchLanguage(lang) {
    const code = SEED_PROFILES[lang] ? lang : 'hi';
    this.state = createSeedState(code);
    this._save(this.state);
    this.broadcast('language_changed', { language: code });
    return this.state;
  }

  resetDemo(lang = null) {
    const code = lang || this.state.language || 'hi';
    this.state = createSeedState(code);
    this._save(this.state);
    this.broadcast('demo_reset', { language: code });
    return this.state;
  }
}

module.exports = {
  StateStore,
  SEED_PROFILES,
  createSeedState
};
