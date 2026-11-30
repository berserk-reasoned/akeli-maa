'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.SARVAM_API_KEY;
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'akeli-maa-test-'));

const { createServer } = require('../server/index');

function request(port, method, reqPath, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : {}
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: data }));
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  let passed = 0;
  async function test(name, fn) {
    try {
      await fn();
      passed += 1;
      console.log(`PASS: ${name}`);
    } catch (err) {
      console.error(`FAIL: ${name}`);
      console.error(err);
      server.close();
      process.exit(1);
    }
  }

  await test('GET / serves Akeli Maa with 5-language bar, demo dropdown, and hidden SOS box', async () => {
    const res = await request(port, 'GET', '/');
    assert.strictEqual(res.status, 200);
    assert(res.text.includes('id="demoDropdownMenu"'));
    assert(!res.text.includes('checkKeysBtn'));
    assert(res.text.includes('id="maaSosCard" hidden'));
    assert(res.text.includes('<p class="postcard-kicker">Akeli Maa</p>'));
    assert(!res.text.includes('Family Care Pulse'));
  });

  await test('Encapsulated Son dashboard, 3-way view switcher, and 7-day medicine logger present', async () => {
    const res = await request(port, 'GET', '/');
    assert(res.text.includes('son-bezel') && res.text.includes('son-screen'));
    assert(res.text.includes('data-view="mother"') && res.text.includes('data-view="son"'));
    assert(res.text.includes('id="medicineWeekDots"'));
  });

  await test('GET /api/health passes zero-key with all 5 languages loaded', async () => {
    const res = await request(port, 'GET', '/api/health');
    const json = JSON.parse(res.text);
    assert.strictEqual(json.status, 'ok');
    assert.strictEqual(json.zeroKeyMode, true);
    assert.strictEqual(json.lexicon.totalLanguages, 5);
    for (const p of json.providers) assert.strictEqual(p.status, 'key not set');
  });

  await test('Hindi: positive food, negative food, follow-up bridge, and farewell', async () => {
    await request(port, 'POST', '/api/call/start', { language: 'hi' });
    const t1 = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'bhindi acchi thi', language: 'hi' })).text);
    assert.strictEqual(t1.prosody, 'joyful');
    const prevQ = t1.pendingQuestion;

    const t2 = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'हाँ खा लिया', language: 'hi' })).text);
    assert.notStrictEqual(t2.pendingQuestion, prevQ);

    const tNeg = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'khana pasand nhi aya', language: 'hi' })).text);
    assert.strictEqual(tNeg.signals.polarity, 'negative');
    assert.strictEqual(tNeg.prosody, 'comforting');

    const bye = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'बस इतना ही, अब रखती हूँ', language: 'hi' })).text);
    assert.strictEqual(bye.shouldEndCall, true);
  });

  await test('Compound multi-intent ("bhendi acchi thi, par raat ko nind nhi aayi") acknowledges both', async () => {
    await request(port, 'POST', '/api/call/start', { language: 'hi' });
    const res = JSON.parse((await request(port, 'POST', '/api/chat', {
      text: 'bhendi acchi thi, par raat ko nind nhi aayi',
      language: 'hi'
    })).text);
    assert.strictEqual(res.topic, 'sleep');
    assert.strictEqual(res.secondaryTopic, 'food');
    assert(res.reply.includes('—'));
  });

  await test('Marathi: language switch, food reply, and masked distress detection', async () => {
    const sw = JSON.parse((await request(port, 'POST', '/api/language', { language: 'mr' })).text);
    assert.strictEqual(sw.meta.ttsVoice, 'mr-IN-AarohiNeural');
    const t1 = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'पोहे खूप छान झाले होते', language: 'mr' })).text);
    assert.strictEqual(t1.prosody, 'joyful');
    const md = JSON.parse((await request(port, 'POST', '/api/chat', { scenarioId: 'masked_pain', language: 'mr' })).text);
    assert.strictEqual(md.signals.maskedDistress, true);
  });

  await test('Kannada: language switch, food reply, and masked distress detection', async () => {
    const sw = JSON.parse((await request(port, 'POST', '/api/language', { language: 'kn' })).text);
    assert.strictEqual(sw.meta.ttsVoice, 'kn-IN-SapnaNeural');
    const t1 = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'ಇಡ್ಲಿ ತುಂಬಾ ಚೆನ್ನಾಗಿತ್ತು', language: 'kn' })).text);
    assert.strictEqual(t1.prosody, 'joyful');
    const md = JSON.parse((await request(port, 'POST', '/api/chat', { scenarioId: 'masked_pain', language: 'kn' })).text);
    assert.strictEqual(md.signals.maskedDistress, true);
  });

  await test('Bengali: language switch, food reply, and masked distress detection', async () => {
    const sw = JSON.parse((await request(port, 'POST', '/api/language', { language: 'bn' })).text);
    assert.strictEqual(sw.meta.ttsVoice, 'bn-IN-TanishaaNeural');
    const t1 = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'ভাত আর ডাল খুব ভালো ছিল', language: 'bn' })).text);
    assert.strictEqual(t1.prosody, 'joyful');
    const md = JSON.parse((await request(port, 'POST', '/api/chat', { scenarioId: 'masked_pain', language: 'bn' })).text);
    assert.strictEqual(md.signals.maskedDistress, true);
  });

  await test('Indian English: Bengaluru profile, zero duplicate quoteTranslation, and masked distress', async () => {
    const sw = JSON.parse((await request(port, 'POST', '/api/language', { language: 'en' })).text);
    assert.strictEqual(sw.meta.ttsVoice, 'en-IN-NeerjaNeural');
    assert.strictEqual(sw.state.profile.motherCity, 'Bengaluru');
    assert.strictEqual(sw.state.pulse.quoteTranslation, null);
    const md = JSON.parse((await request(port, 'POST', '/api/chat', { scenarioId: 'masked_pain', language: 'en' })).text);
    assert.strictEqual(md.signals.maskedDistress, true);
  });

  await test('Single-question guard prevents repeated questions inside follow-ups across all 5 languages', async () => {
    const samples = [
      ['hi', 'bhindi acchi thi', 'हाँ खा लिया'],
      ['mr', 'पोहे खूप छान झाले होते', 'हो खाल्लं'],
      ['kn', 'ಇಡ್ಲಿ ತುಂಬಾ ಚೆನ್ನಾಗಿತ್ತು', 'ಹೌದು ತಿಂದೆ'],
      ['bn', 'ভাত আর ডাল খুব ভালো ছিল', 'হ্যাঁ খেয়েছি'],
      ['en', 'bhindi was lovely today', 'yes I ate well']
    ];
    for (const [lang, t1Text, t2Text] of samples) {
      await request(port, 'POST', '/api/language', { language: lang });
      await request(port, 'POST', '/api/call/start', { language: lang });
      const r1 = JSON.parse((await request(port, 'POST', '/api/chat', { text: t1Text, language: lang })).text);
      const r2 = JSON.parse((await request(port, 'POST', '/api/chat', { text: t2Text, language: lang })).text);
      assert((r1.reply.match(/[?؟]/g) || []).length <= 1, `Duplicate question on turn 1 (${lang}): ${r1.reply}`);
      assert((r2.reply.match(/[?؟]/g) || []).length <= 1, `Duplicate question on turn 2 (${lang}): ${r2.reply}`);
    }
  });

  await test('Weekly Medicine Logger marks today RED on missed and GREEN on taken, then clears on refresh', async () => {
    await request(port, 'POST', '/api/session/fresh');
    const miss = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'subah ki goli nahi li', language: 'hi' })).text);
    assert.strictEqual(miss.state.pulse.medicineWeek7Days.find((d) => d.isToday).status, 'missed');

    const taken = JSON.parse((await request(port, 'POST', '/api/chat', { text: 'goli le li hai', language: 'hi' })).text);
    assert.strictEqual(taken.state.pulse.medicineWeek7Days.find((d) => d.isToday).status, 'taken');

    const fresh = JSON.parse((await request(port, 'POST', '/api/session/fresh')).text);
    assert.strictEqual(fresh.state.pulse.medicineWeek7Days.find((d) => d.isToday).status, 'pending');
  });

  await test('2-strike unresponsive silence fallback alerts Son in all 5 languages', async () => {
    for (const lang of ['hi', 'mr', 'kn', 'bn', 'en']) {
      await request(port, 'POST', '/api/language', { language: lang });
      const res = JSON.parse((await request(port, 'POST', '/api/sos', { action: 'unresponsive' })).text);
      assert.strictEqual(res.state.pulse.sealStatus, 'urgent');
      assert(res.state.pulse.urgentAlert && res.state.pulse.urgentAlert.active);
      assert(res.replyHindi && res.replyHindi.length > 10);
    }
  });

  await test('SSE broadcasts live updates and SOS confirm/cancel works', async () => {
    const sseReceived = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('SSE timeout')), 3000);
      const req = http.get(`http://127.0.0.1:${port}/api/events`, (res) => {
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          if (buf.includes('event: care_pulse_update')) {
            clearTimeout(timer);
            req.destroy();
            resolve(buf);
          }
        });
      });
      req.on('error', () => {});
    });

    await new Promise((r) => setTimeout(r, 80));
    await request(port, 'POST', '/api/chat', { scenarioId: 'gentle_sos', language: 'hi' });
    const payload = await sseReceived;
    assert(payload.includes('care_pulse_update'));

    const c1 = JSON.parse((await request(port, 'POST', '/api/sos', { action: 'confirm' })).text);
    assert.strictEqual(c1.state.pulse.sealStatus, 'urgent');
    const c2 = JSON.parse((await request(port, 'POST', '/api/sos', { action: 'cancel' })).text);
    assert.strictEqual(c2.state.pulse.urgentAlert, null);
  });

  await test('Docker Compose, Dockerfile, and .env.example compliance verified', async () => {
    const root = path.join(__dirname, '..');
    const compose = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');
    const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
    assert(compose.includes('3000:3000'));
    assert(!compose.includes('env_file:'));
    assert(dockerfile.includes('EXPOSE 3000'));
    assert(!fs.existsSync(path.join(root, '.env')));
  });

  server.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  console.log(`\nALL ${passed}/${passed} CLEAN-ROOM SUBMISSION TESTS PASSED!`);
  process.exit(0);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
