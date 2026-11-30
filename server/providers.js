'use strict';

/**
 * Lazy zero-key provider registry.
 * Never throws at import time or startup when API keys are absent.
 * Any optional cloud capability cleanly reports "key not set".
 */

const OPTIONAL_PROVIDERS = [
  {
    id: 'openai',
    name: 'OpenAI Cloud LLM / Whisper',
    envVar: 'OPENAI_API_KEY',
    purpose: 'Optional generative dialogue & cloud Whisper upgrade',
    fallback: 'Built-in zero-key Hindi/Hinglish/Bhojpuri dialogue engine + Web Speech API'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    purpose: 'Optional generative care-note summarization',
    fallback: 'Built-in deterministic signal & masked-distress summarizer'
  },
  {
    id: 'sarvam',
    name: 'Sarvam Bulbul Hindi TTS',
    envVar: 'SARVAM_API_KEY',
    purpose: 'Optional regional Indian studio voice upgrade',
    fallback: 'Zero-key Microsoft Neural hi-IN-SwaraNeural (msedge-tts) + browser speechSynthesis'
  }
];

function isKeyConfigured(envVar) {
  const val = process.env[envVar];
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  // Treat obvious placeholder strings as unset
  if (/^(your_|replace_|placeholder|changeme|xxx)/i.test(trimmed)) return false;
  return true;
}

function getProviderStatuses() {
  return OPTIONAL_PROVIDERS.map((p) => {
    const configured = isKeyConfigured(p.envVar);
    return {
      id: p.id,
      name: p.name,
      envVar: p.envVar,
      configured,
      status: configured ? 'configured' : 'key not set',
      purpose: p.purpose,
      fallback: p.fallback
    };
  });
}

function testOptionalProvider(providerId) {
  const target = OPTIONAL_PROVIDERS.find((p) => p.id === providerId) || OPTIONAL_PROVIDERS[0];
  const configured = isKeyConfigured(target.envVar);
  if (!configured) {
    return {
      ok: false,
      provider: target.id,
      envVar: target.envVar,
      status: 'key not set',
      message: `${target.name}: key not set (${target.envVar}). Running on zero-key local fallback.`,
      fallbackActive: true,
      fallback: target.fallback
    };
  }
  return {
    ok: true,
    provider: target.id,
    envVar: target.envVar,
    status: 'configured',
    message: `${target.name} key detected.`,
    fallbackActive: false
  };
}

module.exports = {
  OPTIONAL_PROVIDERS,
  isKeyConfigured,
  getProviderStatuses,
  testOptionalProvider
};
