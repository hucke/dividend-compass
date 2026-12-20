import { GoogleGenAI, Type } from '@google/genai';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  searchStocks,
  getStockDividend,
  getHighDividendRanking,
  getUsdKrwRate
} from './scraper.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

export function getGeminiApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      if (cfg.geminiApiKey && cfg.geminiApiKey.trim()) {
        return cfg.geminiApiKey.trim();
      }
    }
  } catch (e) {
    console.warn('Gemini config read error:', e.message);
  }
  return '';
}

export function getGeminiApiKeySource() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return 'env';
  }
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      if (cfg.geminiApiKey && cfg.geminiApiKey.trim()) {
        return 'config';
      }
    }
  } catch {}
  return 'none';
}

export function deleteGeminiApiKey() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      delete cfg.geminiApiKey;
      cfg.updatedAt = new Date().toISOString();
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
    } catch (e) {
      console.warn('Gemini config delete error:', e.message);
    }
  }
  return true;
}

export async function testGeminiConnection() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API 키가 등록되어 있지 않습니다.');
  }
  const startedAt = Date.now();
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=1`;
    const res = await axios.get(url, { timeout: 10000 });
    const latencyMs = Date.now() - startedAt;
    const count = Array.isArray(res.data?.models) ? res.data.models.length : 0;
    return {
      ok: true,
      message: `Google Gemini API 연결 성공${count > 0 ? ' (모델 목록 응답 정상)' : ''}`,
      latencyMs,
      testedAt: new Date().toISOString()
    };
  } catch (err) {
    const apiMsg = err?.response?.data?.error?.message || err.message || '연결 실패';
    throw new Error(`Gemini API 인증 실패: ${apiMsg}`);
  }
}

export function saveGeminiApiKey(apiKey) {
  const cleaned = (apiKey || '').trim();
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let cfg = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch {}
  }
  cfg.geminiApiKey = cleaned;
  cfg.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
  return cleaned;
}

// Gemini Function Calling 도구 선언
const dividendTools = [
  {
    functionDeclarations: [
      {
        name: 'search_stocks',
        description: '국내 또는 미국 주식/ETF를 종목명이나 티커로 검색하여 정확한 종목코드를 찾습니다.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: {
              type: Type.STRING,
              description: '검색할 종목명 또는 티커 (예: 삼성전자, TIGER 미국배당, SCHD, O)'
            },
            market: {
              type: Type.STRING,
              description: '시장 구분: KR(국내), US(미국), ALL(전체)'
            }
          },
          required: ['query']
        }
      },
      {
        name: 'get_stock_dividend',
        description: '특정 종목(국내 6자리 코드 또는 미국 코드 SCHD.K, O, AAPL.O 등)의 실시간 현재가, 배당수익률, 주당배당금, 배당주기, 지급월, ETF 구성종목 정보를 조회합니다.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            code: {
              type: Type.STRING,
              description: '종목코드 (예: 005930, 329200, SCHD.K, O)'
            }
          },
          required: ['code']
        }
      },
      {
        name: 'get_high_dividend_ranking',
        description: '국내 고배당 주식 또는 고배당 ETF 실시간 TOP 랭킹을 조회합니다.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            market: {
              type: Type.STRING,
              description: 'all(전체 주식), 0(코스피), 1(코스닥), etf(국내 고배당 ETF)'
            }
          },
          required: ['market']
        }
      },
      {
        name: 'get_exchange_rate',
        description: '현재 실시간 원/달러(USD/KRW) 환율을 조회합니다.',
        parameters: {
          type: Type.OBJECT,
          properties: {}
        }
      }
    ]
  }
];

// 도구 실제 실행기
async function executeTool(name, args) {
  try {
    if (name === 'search_stocks') {
      const res = await searchStocks(args.query || '', args.market || 'ALL');
      return { results: res.slice(0, 10) };
    }
    if (name === 'get_stock_dividend') {
      const data = await getStockDividend(args.code);
      return {
        code: data.code,
        name: data.name,
        currency: data.currency,
        currentPrice: data.currentPrice,
        dividendCycle: data.dividendCycle,
        paymentMonths: data.paymentMonths,
        latest: data.latest,
        history: data.history,
        etfPortfolioTop5: data.etfPortfolio ? data.etfPortfolio.slice(0, 5) : null
      };
    }
    if (name === 'get_high_dividend_ranking') {
      const list = await getHighDividendRanking(args.market || 'all');
      return { rankings: list.slice(0, 15) };
    }
    if (name === 'get_exchange_rate') {
      return await getUsdKrwRate();
    }
    return { error: `Unknown tool: ${name}` };
  } catch (err) {
    return { error: err.message };
  }
}

async function generateWithFallback(ai, params) {
  const models = ['gemini-3.8-flash', 'gemini-3.1-pro-preview'];
  let lastError = null;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          ...params
        });
      } catch (err) {
        lastError = err;
        const msg = err?.message || '';
        // 503 일시적 과부하인 경우 잠시 대기 후 재시도
        if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
          await new Promise(r => setTimeout(r, 800));
          continue;
        }
        break; // 404 등 다른 오류면 다음 모델 시도
      }
    }
  }
  throw lastError;
}

export async function chatWithPortfolioGemini({ message, history = [], portfolioContext }) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API 인증키가 설정되지 않았습니다.');
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `당신은 '배당나침반' 웹앱의 친절하고 전문적인 **AI 배당 포트폴리오 어시스턴트**입니다.

[역할 및 지침]
1. 아래 제공되는 [사용자의 현재 포트폴리오 데이터]를 기반으로 정확하고 구체적인 분석과 답변을 제공하세요. 각 계좌(그룹)에는 증권회사(broker), 계좌 유형(accountType: GENERAL/ISA/PENSION/IRP/OVERSEAS/OTHER), 자금 용도(ownerType: SELF 나의자금 / GROUP 내명의 모임자금 / CHILD 자녀자금 / OTHER 기타), 금융소득종합과세 연 2,000만원 합산 여부(includeInTaxLimit)가 포함될 수 있으므로 자금 용도별 및 세무 한도 질문에도 구분하여 답변하세요.
2. 사용자가 새로운 종목 추천, 비교, 또는 추가 매수 시뮬레이션을 요청하면 **절대 가격이나 배당률을 추측하지 말고**, 반드시 제공된 도구(search_stocks, get_stock_dividend, get_high_dividend_ranking, get_exchange_rate)를 호출해 **실시간 실제 데이터**를 확인한 뒤 계산하세요.
3. 답변은 읽기 쉬운 한국어 마크다운(표, 불릿 목록, 굵은 강조)으로 작성하세요.
4. 세전/세후 여부에 맞게(국내 배당소득세 15.4%, 미국 원천징수세 15%) 일관성 있게 안내하세요.
5. 분석의 마지막에는 "※ 본 분석은 투자 판단을 돕기 위한 시뮬레이션 참고 정보이며, 최종 투자 결정과 책임은 투자자 본인에게 있습니다." 문구를 짧게 덧붙이세요.

[사용자의 현재 포트폴리오 데이터]
${JSON.stringify(portfolioContext, null, 2)}`;

  // 이전 대화 내역 변환
  const contents = [];
  (history || []).slice(-10).forEach(msg => {
    contents.push({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: msg.text }]
    });
  });

  // 현재 사용자 질문 추가
  contents.push({
    role: 'user',
    parts: [{ text: message }]
  });

  const usedTools = [];

  // Function Calling 루프 (최대 5회)
  for (let step = 0; step < 5; step++) {
    const response = await generateWithFallback(ai, {
      contents,
      config: {
        systemInstruction,
        tools: dividendTools,
        temperature: 0.4
      }
    });

    const functionCalls = response.functionCalls;
    if (functionCalls && functionCalls.length > 0) {
      // 모델의 함수 호출 요청을 대화 히스토리에 추가
      const modelParts = response.candidates?.[0]?.content?.parts || [];
      contents.push({
        role: 'model',
        parts: modelParts
      });

      // 도구들을 병렬 실행
      const toolResponseParts = await Promise.all(
        functionCalls.map(async (fc) => {
          usedTools.push({ name: fc.name, args: fc.args });
          const toolResult = await executeTool(fc.name, fc.args || {});
          return {
            functionResponse: {
              name: fc.name,
              response: toolResult
            }
          };
        })
      );

      contents.push({
        role: 'user',
        parts: toolResponseParts
      });
      continue;
    }

    // 최종 텍스트 답변 반환
    return {
      reply: response.text || '답변을 생성하지 못했습니다.',
      usedTools
    };
  }

  return {
    reply: '데이터 조회가 길어져 답변을 완료하지 못했습니다. 질문을 조금 더 구체적으로 입력해 주세요.',
    usedTools
  };
}
