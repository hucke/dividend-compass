import axios from 'axios';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const BROKER_DEFAULTS = {
  kis: {
    brokerName: '한국투자증권 (KIS)',
    liveUrl: 'https://openapi.koreainvestment.com:9443',
    mockUrl: 'https://openapivts.koreainvestment.com:29443',
    tokenPath: '/oauth2/tokenP'
  },
  mirae: {
    brokerName: '미래에셋증권',
    liveUrl: 'https://openapi.miraeassetsecurities.com',
    mockUrl: 'https://openapi.miraeassetsecurities.com',
    tokenPath: '/oauth2/token'
  },
  kb: {
    brokerName: 'KB증권',
    liveUrl: '',
    mockUrl: '',
    tokenPath: '/oauth2/token'
  },
  shinhan: {
    brokerName: '신한투자증권',
    liveUrl: '',
    mockUrl: '',
    tokenPath: '/oauth2/token'
  },
  custom: {
    brokerName: '',
    liveUrl: '',
    mockUrl: '',
    tokenPath: '/oauth2/token'
  }
};

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) || {};
    }
  } catch (e) {
    console.warn('Custom broker config read error:', e.message);
  }
  return {};
}

function writeConfig(cfg) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

function maskKey(appKey) {
  const k = String(appKey || '').trim();
  if (!k) return '';
  if (k.length <= 8) return `${k.slice(0, 2)}****`;
  return `${k.slice(0, 4)}****${k.slice(-4)}`;
}

function loadRawCustomBrokers() {
  const cfg = readConfig();
  if (!Array.isArray(cfg.customBrokerApis)) return [];
  return cfg.customBrokerApis.filter((b) => b && b.id && b.appKey && b.appSecret);
}

export function listCustomBrokers() {
  return loadRawCustomBrokers().map((b) => ({
    id: b.id,
    brokerType: b.brokerType || 'custom',
    brokerName: b.brokerName || '기타 증권사',
    label: b.label || b.brokerName || 'OpenAPI 키',
    env: b.env === 'mock' ? 'mock' : 'live',
    baseUrl: b.baseUrl || '',
    tokenPath: b.tokenPath || '',
    accountNo: b.accountNo || '',
    memo: b.memo || '',
    maskedKey: maskKey(b.appKey),
    updatedAt: b.updatedAt || b.createdAt || ''
  }));
}

export function saveCustomBroker({
  id,
  brokerType = 'custom',
  brokerName = '',
  label = '',
  appKey = '',
  appSecret = '',
  env = 'live',
  baseUrl = '',
  tokenPath = '',
  accountNo = '',
  memo = ''
}) {
  const cfg = readConfig();
  let list = Array.isArray(cfg.customBrokerApis) ? [...cfg.customBrokerApis] : [];

  const preset = BROKER_DEFAULTS[brokerType] || BROKER_DEFAULTS.custom;
  const resolvedBrokerName = String(brokerName || preset.brokerName || '').trim();
  if (!resolvedBrokerName) {
    throw new Error('증권사 이름을 입력하세요.');
  }

  const cleanEnv = env === 'mock' ? 'mock' : 'live';
  const defaultUrl = cleanEnv === 'mock' ? preset.mockUrl : preset.liveUrl;
  const resolvedBaseUrl = String(baseUrl || '').trim() || defaultUrl;
  const resolvedTokenPath = String(tokenPath || '').trim() || preset.tokenPath || '/oauth2/token';
  const cleanKey = String(appKey || '').trim();
  const cleanSecret = String(appSecret || '').trim();
  const now = new Date().toISOString();

  let saved;
  if (id && list.some((b) => b.id === id)) {
    list = list.map((b) => {
      if (b.id !== id) return b;
      saved = {
        ...b,
        brokerType,
        brokerName: resolvedBrokerName,
        label: String(label || '').trim() || b.label || resolvedBrokerName,
        appKey: cleanKey || b.appKey,
        appSecret: cleanSecret || b.appSecret,
        env: cleanEnv,
        baseUrl: resolvedBaseUrl,
        tokenPath: resolvedTokenPath,
        accountNo: String(accountNo || '').trim(),
        memo: String(memo || '').trim(),
        updatedAt: now
      };
      return saved;
    });
  } else {
    if (!cleanKey || !cleanSecret) {
      throw new Error('App Key와 Secret Key를 모두 입력하세요.');
    }
    saved = {
      id: `broker-${Date.now()}`,
      brokerType,
      brokerName: resolvedBrokerName,
      label: String(label || '').trim() || `${resolvedBrokerName} 키`,
      appKey: cleanKey,
      appSecret: cleanSecret,
      env: cleanEnv,
      baseUrl: resolvedBaseUrl,
      tokenPath: resolvedTokenPath,
      accountNo: String(accountNo || '').trim(),
      memo: String(memo || '').trim(),
      createdAt: now,
      updatedAt: now
    };
    list.push(saved);
  }

  cfg.customBrokerApis = list;
  writeConfig(cfg);

  return {
    broker: {
      id: saved.id,
      brokerType: saved.brokerType,
      brokerName: saved.brokerName,
      label: saved.label,
      env: saved.env,
      baseUrl: saved.baseUrl,
      tokenPath: saved.tokenPath,
      accountNo: saved.accountNo,
      memo: saved.memo,
      maskedKey: maskKey(saved.appKey),
      updatedAt: saved.updatedAt
    },
    brokers: listCustomBrokers()
  };
}

export function deleteCustomBroker(id) {
  const cfg = readConfig();
  const list = Array.isArray(cfg.customBrokerApis) ? cfg.customBrokerApis : [];
  cfg.customBrokerApis = list.filter((b) => b.id !== id);
  writeConfig(cfg);
  return listCustomBrokers();
}

function detectNetworkInfo() {
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      if (!Array.isArray(entries)) continue;
      for (const net of entries) {
        if (
          net &&
          !net.internal &&
          (net.family === 'IPv4' || net.family === 4) &&
          net.address
        ) {
          const rawMac = String(net.mac || '').trim();
          const macAddr =
            rawMac && rawMac !== '00:00:00:00:00:00'
              ? rawMac.replace(/:/g, '-').toUpperCase()
              : '';
          return { ipAddr: net.address, macAddr };
        }
      }
    }
  } catch {}
  return { ipAddr: '', macAddr: '' };
}

/**
 * 신규·기타 증권사 OpenAPI 연결 테스트 (OAuth2 토큰 발급 검증)
 */
export async function testCustomBrokerConnection(id) {
  const startedAt = Date.now();
  const target = loadRawCustomBrokers().find((b) => b.id === id);
  if (!target) {
    throw new Error('해당 증권사 API 키를 찾을 수 없습니다.');
  }

  const baseUrl = String(target.baseUrl || '').trim().replace(/\/+$/, '');
  const tokenPath = String(target.tokenPath || '/oauth2/token').trim();
  if (!baseUrl) {
    throw new Error(
      'Base URL이 입력되지 않아 실시간 연결 테스트를 실행할 수 없습니다. 키 수정에서 API 서버 주소(Base URL)를 입력해주세요.'
    );
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error('Base URL은 http:// 또는 https://로 시작해야 합니다.');
  }

  const url = `${baseUrl}${tokenPath.startsWith('/') ? tokenPath : `/${tokenPath}`}`;
  const isKis = target.brokerType === 'kis' || /koreainvestment\.com/i.test(baseUrl);
  const isKb = target.brokerType === 'kb' || /kbsec\.com/i.test(baseUrl);

  try {
    let payload;
    if (isKb) {
      const netInfo = detectNetworkInfo();
      payload = {
        dataHeader: {
          ipAddr: netInfo.ipAddr,
          macAddr: netInfo.macAddr
        },
        dataBody: {
          grantType: 'client_credentials',
          appKey: target.appKey,
          appSecret: target.appSecret
        }
      };
    } else if (isKis) {
      payload = {
        grant_type: 'client_credentials',
        appkey: target.appKey,
        appsecret: target.appSecret
      };
    } else {
      payload = {
        grant_type: 'client_credentials',
        appkey: target.appKey,
        secretkey: target.appSecret,
        appsecret: target.appSecret
      };
    }

    const res = await axios.post(url, payload, {
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      timeout: 10000
    });

    const data = res.data || {};
    const body = data.dataBody || data;
    const token = body.access_token || body.accessToken || body.token || data.access_token || data.token;
    if (!token) {
      const msg =
        body.o_msg ||
        body.msg ||
        body.message ||
        body.error_description ||
        data.dataHeader?.resultMessage ||
        data.dataHeader?.processMessage ||
        data.error_description ||
        data.return_msg ||
        data.msg1 ||
        '응답에 access_token이 없습니다.';
      throw new Error(`토큰 발급 실패: ${msg}`);
    }

    return {
      ok: true,
      id: target.id,
      brokerName: target.brokerName,
      label: target.label,
      env: target.env,
      latencyMs: Date.now() - startedAt,
      message: `${target.brokerName} OAuth 토큰 발급 정상`,
      testedAt: new Date().toISOString()
    };
  } catch (err) {
    if (err.message?.startsWith('토큰 발급 실패:')) {
      throw err;
    }
    const errData = err.response?.data || {};
    const errBody = errData.dataBody || errData;
    const msg =
      errBody.o_msg ||
      errBody.msg ||
      errBody.message ||
      errBody.error_description ||
      errData.dataHeader?.resultMessage ||
      errData.dataHeader?.processMessage ||
      errData.error_description ||
      errData.return_msg ||
      errData.msg1 ||
      errData.error ||
      err.message;
    throw new Error(`${target.brokerName} 연결 테스트 실패: ${msg}`);
  }
}
