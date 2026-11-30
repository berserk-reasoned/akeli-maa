'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { StateStore } = require('./store');
const { getProviderStatuses, testOptionalProvider } = require('./providers');
const { getPack, getSupportedLanguages, LANGUAGE_META } = require('./lexicon');
const {
  getJudgeScenarios,
  getTimeGreeting,
  generateDialogueTurn,
  getLexiconSummary
} = require('./nlu');
const { synthesizeAudio, clearTtsCache, prewarmTTSCache, getTtsEngineStatus } = require('./tts');

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 128 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    res.end(content);
  });
}

function createServer(customStore = null) {
  const store = customStore || new StateStore();

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method || 'GET';

    // 1. Health & Zero-Key Provider Status
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        app: 'Akeli Maa',
        zeroKeyMode: true,
        host: HOST,
        port: PORT,
        languages: getSupportedLanguages(),
        tts: getTtsEngineStatus(),
        lexicon: getLexiconSummary(),
        providers: getProviderStatuses()
      });
    }

    // 2. Multilingual Context-Graph Lexicon Summary
    if (method === 'GET' && pathname === '/api/lexicon') {
      return sendJson(res, 200, getLexiconSummary());
    }

    // 3. Optional Cloud Provider Test ("key not set" contract)
    if (method === 'GET' && pathname === '/api/providers/test') {
      const providerId = parsedUrl.searchParams.get('provider') || 'openai';
      return sendJson(res, 200, testOptionalProvider(providerId));
    }

    // 4. Switch Active Language (swaps localized seed profile cleanly)
    if (method === 'POST' && pathname === '/api/language') {
      try {
        const body = await readJsonBody(req);
        const code = LANGUAGE_META[body.language] ? body.language : 'hi';
        const pack = getPack(code);
        const updated = store.switchLanguage(code);

        return sendJson(res, 200, {
          ok: true,
          language: code,
          meta: pack.meta,
          ui: pack.ui,
          greeting: getTimeGreeting(code, 0),
          scenarios: Object.values(pack.judgeScenarios),
          state: updated
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // 5. Full State Snapshot + Active Language Pack UI & Scenarios
    if (method === 'GET' && pathname === '/api/state') {
      const st = store.getState();
      const lang = st.language || 'hi';
      const pack = getPack(lang);
      return sendJson(res, 200, {
        state: st,
        language: lang,
        languages: getSupportedLanguages(),
        meta: pack.meta,
        ui: pack.ui,
        greeting: getTimeGreeting(lang, 0),
        scenarios: Object.values(pack.judgeScenarios),
        providers: getProviderStatuses()
      });
    }

    // 6. Real-Time SSE Stream for Family Care Pulse Continuity
    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });

      const unsubscribe = store.subscribe(res);
      res.write(`event: connected\ndata: ${JSON.stringify({
        type: 'connected',
        timestamp: new Date().toISOString(),
        state: store.getState()
      })}\n\n`);

      const keepAlive = setInterval(() => {
        try {
          res.write(': keepalive\n\n');
        } catch (_err) {
          clearInterval(keepAlive);
          unsubscribe();
        }
      }, 25000);
      if (keepAlive.unref) keepAlive.unref();

      req.on('close', () => {
        clearInterval(keepAlive);
        unsubscribe();
      });
      return;
    }

    // 7. Start a Daily Call
    if (method === 'POST' && pathname === '/api/call/start') {
      let body = {};
      try { body = await readJsonBody(req); } catch (_e) {}
      const stNow = store.getState();
      const lang = LANGUAGE_META[body.language] ? body.language : (stNow.language || 'hi');
      const greeting = getTimeGreeting(lang, stNow.callStatus.turnCount || 0);

      const updated = store.mutate((st) => {
        st.language = lang;
        st.callStatus.active = true;
        st.callStatus.state = 'GREETING';
        st.callStatus.startedAt = new Date().toISOString();
        st.callStatus.turnCount = 0;
        st.callStatus.memory = {
          medicineMentioned: false,
          painMentioned: false,
          lonelinessMentioned: false,
          maskedDistressDetected: false,
          lastTopic: 'greeting',
          pendingQuestion: 'health_check',
          lastPolarity: 'neutral',
          lastDish: null,
          usedFollowUps: [],
          usedReplies: [],
          topicsCovered: []
        };
      }, 'call_started', { greeting, language: lang });

      return sendJson(res, 200, {
        ok: true,
        language: lang,
        greeting,
        prosody: 'affectionate',
        state: updated
      });
    }

    // 8. Process a Spoken Turn
    if (method === 'POST' && pathname === '/api/chat') {
      try {
        const body = await readJsonBody(req);
        const stNow = store.getState();
        const lang = LANGUAGE_META[body.language] ? body.language : (stNow.language || 'hi');
        const scenarios = getJudgeScenarios(lang);
        const scenario = body.scenarioId ? scenarios[body.scenarioId] : null;
        const utterance = scenario ? scenario.utterance : String(body.text || '').trim();

        if (!utterance) return sendJson(res, 400, { ok: false, error: 'Utterance text is required.' });

        const turn = generateDialogueTurn(utterance, stNow, lang);

        const updated = store.mutate((st) => {
          st.language = turn.language;
          st.callStatus.active = !turn.shouldEndCall;
          st.callStatus.state = turn.recommendEmergencyConfirm
            ? 'EMERGENCY_CONFIRM'
            : turn.shouldEndCall
              ? 'CALL_ENDED'
              : 'SPEAKING';
          st.callStatus.lastSpokenAt = new Date().toISOString();
          st.callStatus.turnCount += 1;

          const mem = st.callStatus.memory;
          if (turn.signals.medicine !== 'unknown') mem.medicineMentioned = true;
          if (turn.signals.pain) mem.painMentioned = true;
          if (turn.signals.loneliness) mem.lonelinessMentioned = true;
          if (turn.signals.maskedDistress) mem.maskedDistressDetected = true;
          if (turn.matchedItem) mem.lastDish = turn.matchedItem;

          mem.lastTopic = turn.nextTopic || mem.lastTopic;
          mem.usedFollowUps = mem.usedFollowUps || [];
          mem.usedReplies = mem.usedReplies || [];
          mem.topicsCovered = mem.topicsCovered || [];

          if (turn.consumedFollowUp && !mem.usedFollowUps.includes(turn.consumedFollowUp)) {
            mem.usedFollowUps.push(turn.consumedFollowUp);
          }
          if (turn.reply) {
            mem.usedReplies.push(turn.reply);
            if (mem.usedReplies.length > 20) mem.usedReplies.shift();
          }
          mem.pendingQuestion = turn.nextFollowUp || null;
          mem.lastPolarity = turn.signals.polarity || 'neutral';
          if (turn.nextTopic && !mem.topicsCovered.includes(turn.nextTopic)) {
            mem.topicsCovered.push(turn.nextTopic);
          }
          if (turn.secondaryTopic && !mem.topicsCovered.includes(turn.secondaryTopic)) {
            mem.topicsCovered.push(turn.secondaryTopic);
          }

          if (turn.pulseUpdate && Object.keys(turn.pulseUpdate).length > 0) {
            Object.assign(st.pulse, turn.pulseUpdate);
          }
          if (turn.careNote) {
            st.pulse.careNotes.unshift(turn.careNote);
            st.pulse.careNotes = st.pulse.careNotes.slice(0, 6);
          }
          if (turn.signals.medicine === 'taken') {
            const medItem = st.pulse.smallThings.find((i) => /medicine|bp|गोली|गोळी|ಮಾತ್ರೆ|ওষুধ/i.test(i.text));
            if (medItem) medItem.status = 'done';
            const todayMed = (st.pulse.medicineWeek7Days || []).find((d) => d.isToday) || (st.pulse.medicineWeek7Days || [])[6];
            if (todayMed) todayMed.status = 'taken';
          } else if (turn.signals.medicine === 'missed') {
            const medItem = st.pulse.smallThings.find((i) => /medicine|bp|गोली|गोळी|ಮಾತ್ರೆ|ওষুধ/i.test(i.text));
            if (medItem) {
              medItem.text = 'Morning BP medicine missed — remind gently tonight';
              medItem.status = 'attention';
            }
            const todayMed = (st.pulse.medicineWeek7Days || []).find((d) => d.isToday) || (st.pulse.medicineWeek7Days || [])[6];
            if (todayMed) todayMed.status = 'missed';
          }

          // Real-time Hourly Water Tracker update
          if (turn.signals.water === 'taken' || turn.signals.water === 'missed') {
            const waterSlots = st.pulse.waterHourly || [];
            const curWater = waterSlots.find((s) => s.isCurrent) || waterSlots[0];
            if (curWater) curWater.status = turn.signals.water;
          }

          // Real-time Meal-Time Food Tracker update
          if (turn.signals.food === 'taken' || turn.signals.food === 'missed') {
            const foodSlots = st.pulse.foodMealTimes || [];
            const targetFood = (turn.signals.mealSlot && foodSlots.find((m) => m.id === turn.signals.mealSlot)) ||
              foodSlots.find((m) => m.isCurrent) ||
              foodSlots[0];
            if (targetFood) {
              targetFood.status = turn.signals.food;
              if (turn.matchedItem) targetFood.dish = turn.matchedItem;
            }
          }

          st.recentTurns.unshift({
            id: `turn-${Date.now()}`,
            timestamp: new Date().toISOString(),
            language: turn.language,
            topic: turn.nextTopic,
            secondaryTopic: turn.secondaryTopic || null,
            followUp: turn.nextFollowUp,
            signals: turn.signals,
            prosody: turn.prosody
          });
          st.recentTurns = st.recentTurns.slice(0, 10);
        }, 'care_pulse_update', {
          signals: turn.signals,
          recommendEmergencyConfirm: turn.recommendEmergencyConfirm
        });

        return sendJson(res, 200, {
          ok: true,
          language: turn.language,
          utterance,
          reply: turn.reply,
          replyHindi: turn.replyHindi,
          prosody: turn.prosody,
          topic: turn.nextTopic,
          secondaryTopic: turn.secondaryTopic || null,
          pendingQuestion: turn.nextFollowUp,
          signals: turn.signals,
          recommendEmergencyConfirm: turn.recommendEmergencyConfirm,
          shouldEndCall: Boolean(turn.shouldEndCall),
          state: updated
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // 9. End Call Cleanly
    if (method === 'POST' && pathname === '/api/call/end') {
      const lang = store.getState().language || 'hi';
      const pack = getPack(lang);
      const updated = store.mutate((st) => {
        st.callStatus.active = false;
        st.callStatus.state = 'CALL_ENDED';
        st.callStatus.lastSpokenAt = new Date().toISOString();
        st.callStatus.memory.pendingQuestion = null;
        const todayDot = st.pulse.rhythm7Days[st.pulse.rhythm7Days.length - 1];
        if (todayDot) todayDot.done = true;
      }, 'call_ended');

      return sendJson(res, 200, {
        ok: true,
        language: lang,
        farewellHindi: pack.ui.farewell,
        state: updated
      });
    }

    // 10. 2-Step SOS Confirmation / Resolution
    if (method === 'POST' && pathname === '/api/sos') {
      try {
        const body = await readJsonBody(req);
        const action = body.action === 'cancel' ? 'cancel' : body.action === 'unresponsive' ? 'unresponsive' : 'confirm';
        const lang = store.getState().language || 'hi';
        const pack = getPack(lang);

        if (action === 'cancel') {
          const updated = store.mutate((st) => {
            st.callStatus.state = st.callStatus.active ? 'LISTENING' : 'IDLE';
            st.pulse.urgentAlert = null;
            if (st.pulse.sealStatus === 'urgent') {
              st.pulse.sealStatus = 'calm';
              st.pulse.sealText = 'Maa confirmed she is fine';
            }
          }, 'sos_cancelled');

          return sendJson(res, 200, {
            ok: true,
            action: 'cancel',
            language: lang,
            replyHindi: pack.ui.sosCancelReply,
            state: updated
          });
        }

        if (action === 'unresponsive') {
          const updated = store.mutate((st) => {
            st.callStatus.state = 'EMERGENCY_ACTIVE';
            st.pulse.sealStatus = 'urgent';
            st.pulse.sealText = 'Urgent · No response (2×)';
            st.pulse.urgentAlert = {
              active: true,
              triggeredAt: new Date().toISOString(),
              message: 'Maa did not respond twice during her voice check-in — please call her right now.',
              actionLabel: 'Call Maa Now'
            };
            st.pulse.careNotes.unshift({
              id: `unresponsive-${Date.now()}`,
              category: 'Safety Alert',
              severity: 'urgent',
              title: 'No response during voice check-in (2 attempts)',
              noticed: 'Maa did not reply after two gentle voice prompts.',
              whyItMatters: 'Automatic safety fallback triggered so you can check on her immediately.',
              conversationStarter: 'Call Maa right away to make sure she is safe and comfortable.',
              createdAt: new Date().toISOString()
            });
          }, 'sos_confirmed');

          return sendJson(res, 200, {
            ok: true,
            action: 'unresponsive',
            language: lang,
            replyHindi: pack.ui.unresponsiveAlertReply,
            state: updated
          });
        }

        const updated = store.mutate((st) => {
          st.callStatus.state = 'EMERGENCY_ACTIVE';
          st.pulse.sealStatus = 'urgent';
          st.pulse.sealText = 'Urgent · Maa asked for you';
          st.pulse.urgentAlert = {
            active: true,
            triggeredAt: new Date().toISOString(),
            message: 'Maa confirmed she would like you to call her right now.',
            actionLabel: 'Call Maa Now'
          };
          st.pulse.careNotes.unshift({
            id: `sos-${Date.now()}`,
            category: 'Urgent Help',
            severity: 'urgent',
            title: 'Maa asked to speak with you right away',
            noticed: 'Maa confirmed the two-step help prompt on her phone.',
            whyItMatters: 'Meera is keeping her calm on speaker until your call connects.',
            conversationStarter: 'Call her immediately with a steady, reassuring voice.',
            createdAt: new Date().toISOString()
          });
        }, 'sos_confirmed');

        return sendJson(res, 200, {
          ok: true,
          action: 'confirm',
          language: lang,
          replyHindi: pack.ui.sosConfirmReply,
          state: updated
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // 11. Family Suggests Tomorrow's Conversation Topic
    if (method === 'POST' && pathname === '/api/family/topic') {
      try {
        const body = await readJsonBody(req);
        const topic = String(body.topic || '').trim().slice(0, 140);
        if (!topic) return sendJson(res, 400, { ok: false, error: 'Topic text is required.' });
        const updated = store.mutate((st) => {
          st.pulse.tomorrowTopics.unshift(topic);
          st.pulse.tomorrowTopics = st.pulse.tomorrowTopics.slice(0, 5);
        }, 'topic_added', { topic });
        return sendJson(res, 200, { ok: true, topic, state: updated });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    // 12. Zero-Key 5-Language Fluent Neural TTS Endpoint
    if (method === 'POST' && pathname === '/api/tts') {
      try {
        const body = await readJsonBody(req);
        const lang = LANGUAGE_META[body.language] ? body.language : (store.getState().language || 'hi');
        const result = await synthesizeAudio(body.text, body.prosody || 'affectionate', lang);
        if (result.ok && result.buffer) {
          res.writeHead(200, {
            'Content-Type': result.contentType,
            'Content-Length': result.buffer.length,
            'X-TTS-Mode': result.mode,
            'X-TTS-Voice': result.voice,
            'Cache-Control': 'no-store'
          });
          res.end(result.buffer);
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'X-TTS-Mode': 'browser-fallback',
          'X-TTS-Voice': result.voice,
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify({ ok: false, mode: 'browser-fallback', voice: result.voice, reason: result.reason }));
        return;
      } catch (err) {
        return sendJson(res, 200, { ok: false, mode: 'browser-fallback', reason: err.message });
      }
    }

    // 13. Reset Demo State Cleanly (clears cached audio & restores baseline)
    if (method === 'POST' && (pathname === '/api/demo/reset' || pathname === '/api/session/fresh')) {
      clearTtsCache();
      const fresh = store.resetDemo();
      const pack = getPack(fresh.language || 'hi');
      return sendJson(res, 200, {
        ok: true,
        language: fresh.language,
        meta: pack.meta,
        ui: pack.ui,
        greeting: getTimeGreeting(fresh.language, 0),
        scenarios: Object.values(pack.judgeScenarios),
        state: fresh
      });
    }

    // 14. Static Frontend Assets & SPA Fallback
    if (method === 'GET' && !pathname.startsWith('/api/')) {
      const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidate = path.resolve(PUBLIC_DIR, safeRel);
      if (candidate.startsWith(PUBLIC_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return serveStaticFile(res, candidate);
      }
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }

    return sendJson(res, 404, { ok: false, error: 'Route not found' });
  });

  return server;
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Akeli Maa running at http://${HOST}:${PORT} (5-language fluent zero-key mode)`);
    prewarmTTSCache();
  });
}

module.exports = { createServer };
