# 배당나침반 (Dividend Compass)

국내(KOSPI·KOSDAQ·ETF) 및 미국(NYSE·NASDAQ·AMEX) 주식·ETF의 배당 정보 조회부터 **증권사 OpenAPI 계좌 연동, 자금 용도별 포트폴리오 관리, 종합 배당·투자 현황 분석, ETF 추종 지수별 비중 분석, 미국주식 양도소득세 시뮬레이션**까지 한곳에서 관리하는 풀스택 웹 애플리케이션입니다.

---

## ✨ 주요 기능

### 1. 종목 배당 상세 조회 & 고배당 랭킹
- **국내·미국 통합 검색**: 종목명 또는 티커(6자리 코드 / 미국 심볼) 자동완성 검색
- **핵심 배당 지표 & 시각화**: 시가배당률, 주당배당금(DPS), 배당성향, 배당주기, 최근 4~5개년 배당금·배당률 복합 차트(Recharts)
- **공식 공시 및 실지급 데이터 연동**:
  - **OpenDART**: 현금·현물배당 결정 공시 원문 파싱(배당기준일, 지급예정일, 보통주/우선주 DPS)
  - **SEIBro**: 국내 상장 ETF의 실제 분배금 지급 이력 조회
  - **ETF 구성종목 분석**: 주요 국내·미국 ETF의 구성종목 비중 카드 제공
- **고배당 랭킹**: KOSPI / KOSDAQ 고배당주 및 국내 고배당 ETF TOP 랭킹

### 2. 나의 포트폴리오 (다중 계좌 · 증권사별 관리)
- **자금 용도별 & 증권사별 계좌 정리**: 계좌를 자금 용도(본인·가족 등)별로 구분하고, 각 용도 내에서 증권사별로 줄을 나눠 직관적으로 표시
- **자금 용도 이름 일괄 변경 & 계좌 간 종목 이동**: 용도명 일괄 수정, 보유 종목 계좌 간 이동, 계좌별 예수금 조회 및 수동 수정 지원
- **월별 배당 시뮬레이터**:
  - 연도별 조회(`2023년` ~ `2027년 예상`) 및 **세전 / 세후 실수령액** 토글(국내 -15.4%, 미국 -15%)
  - 실제 지급 이력 및 선배당·후기준일 종목(예: SK하이닉스 4/6/9/12월 지급)의 실제 지급월 반영
  - 종목별 누적 막대 차트(Stacked Bar Chart) 및 연도별 배당 수령 이력 테이블

### 3. 증권사 OpenAPI 연동 & 통합 관리 (`Open API 관리`)
> 모든 증권사 연동은 **주문·이체 기능이 없는 읽기 전용(잔고·거래내역 조회)**으로만 동작합니다.
- **키움증권 REST API**: 국내·미국 계좌 잔고 연동, 계좌별 다중 App Key 프로필, 미국주식 매매 체결 내역(`ust21100`) 전 계좌 일괄 조회
- **나무증권 (NH PLUG OpenAPI)**: 국내·미국 잔고, 예수금, 수익률 연동 및 다중 프로필 관리
- **KB증권 OpenAPI**: 국내(`ssqm2952`)·해외(`spqm2226`) 잔고 연동 및 전용 연결 테스트(`/api/kbsec/test`)
- **Open API 관리 페이지**: 키움·나무·KB 전용 섹션 및 신규/기타 증권사 키 등록·수정·삭제, 개별/전체 연결 테스트, 연동된 포트폴리오 계좌 배지 표시

### 4. 종합 배당 현황 & 배당 캘린더
- **자금 용도별 분리 현황**: 자금 용도 탭별로 연간 예상 배당금, 월별 배당 캘린더, 증권사·계좌별 배당 요약 제공
- **금융소득종합과세 한도 모니터링**: 연간 배당소득 2,000만 원 한도 대비 진행률 실시간 추적
- **배당 캘린더**: OpenDART 공시 및 SEIBro 분배금 기준일·지급일 시각화 (선배당·후기준일 분기배당 1개월 이내 지급 추정 반영)

### 5. 종합 투자 현황 & 분석 서브탭
- **자산 통합 요약**: 자금 용도별 통합 평가금액(실시간 환율 적용), 수익률, 보유 종목 수, 상위 종목 집중도(TOP 1/3/5)
- **투자 대상별 비율 분석**:
  - **국가별 투자 비율**: 미국·한국·중국·글로벌 (국내 상장 해외 ETF는 실제 투자 국가 기준으로 자동 분류)
  - **투자 수단별 비율**: ETF vs 개별주식 비중 비교
  - **ETF 추종 지수별 투자 비율**: 국내·미국 상장 ETF 중 동일 기초지수를 추종하는 상품(예: `SPY`·`SPYM`·`TIGER/SOL 미국S&P500`, `TLT`·`ACE 미국30년국채액티브` 등)을 하나로 묶어 실질 비중 분석
- **투자 변화 비교 (스냅샷 서브탭)**: 현재 투자 현황 수동 저장 및 **주 1회 자동 저장**, 과거 시점과 자산·비중·종목 변화 비교
- **미국주식 양도소득세 시뮬레이터 (서브탭)**: 연 250만 원 기본공제 및 22%(양도세 20% + 지방소득세 2%) 세액 계산, 키움증권 미국주식 매도 내역 전 계좌 자동 불러오기

### 6. 다크 테마 & AI 배당 어시스턴트
- **다크 / 라이트 테마**: 헤더 토글로 즉시 전환 및 브라우저 설정 영구 저장
- **Gemini AI 채팅 드로어**: 보유 포트폴리오와 실시간 종목 데이터를 바탕으로 배당·종목 분석 질의응답 지원

---

## 🛠 기술 스택

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Recharts, Lucide React
- **Backend**: Node.js (ES Modules), Express, Axios, Cheerio
- **데이터 저장**: 로컬 JSON 파일 (`server/data/` — 포트폴리오, 스냅샷, OpenAPI 설정)

---

## 📁 프로젝트 구조

```text
├── server/
│   ├── index.js        # Express 통합 서버 및 REST API 엔드포인트
│   ├── scraper.js      # 국내·미국 주식/ETF 배당 및 시세 조회
│   ├── dart.js         # OpenDART 배당 공시 원문 파싱
│   ├── seibro.js       # SEIBro 국내 ETF 실지급 분배금 조회
│   ├── kiwoom.js       # 키움증권 REST API (국내/미국 잔고, ust21100 체결내역)
│   ├── nhplug.js       # 나무증권 NH PLUG OpenAPI 연동
│   ├── kbsec.js        # KB증권 OpenAPI 연동 및 연결 테스트
│   ├── brokers.js      # 커스텀 증권사 OpenAPI 프로필 관리
│   ├── snapshots.js    # 투자 현황 스냅샷 수동/주간 자동 저장
│   └── gemini.js       # Gemini AI 어시스턴트 연동
└── src/
    ├── components/
    │   ├── DividendSimulator.tsx         # 나의 포트폴리오 & 월별 배당 시뮬레이터
    │   ├── PortfolioOverviewPage.tsx     # 종합 배당 현황 & 금융소득종합과세 모니터링
    │   ├── InvestmentOverviewPage.tsx    # 종합 투자 현황 (국가/수단/ETF 지수별 비율)
    │   ├── InvestmentSnapshotCompare.tsx # 투자 현황 스냅샷 비교 & 추이
    │   ├── UsCapitalGainsTaxCalculator.tsx # 미국주식 양도소득세 시뮬레이터
    │   ├── DividendCalendarView.tsx      # 배당 캘린더
    │   ├── BrokerApiManagePage.tsx       # 증권사 OpenAPI 통합 관리 페이지
    │   ├── KiwoomSyncModal.tsx           # 키움증권 계좌 불러오기 모달
    │   ├── NhPlugSyncModal.tsx           # 나무증권 계좌 불러오기 모달
    │   ├── KbSecSyncModal.tsx            # KB증권 계좌 불러오기 모달
    │   └── GeminiChatDrawer.tsx          # AI 배당 어시스턴트 드로어
    └── utils/
        ├── classification.ts             # 국가별·ETF 여부·ETF 추종 지수 분류기
        ├── accounts.ts                   # 자금 용도·계좌 유형·증권사 헬퍼
        └── format.ts                     # 통화/숫자 포맷팅 유틸리티
```

---

## 🚀 설치 및 실행 방법

### 0) 사전 준비: Node.js 및 npm 설치
이 프로젝트는 **Node.js**와 **npm** 환경에서 동작합니다.
- **npm (Node Package Manager)**: 프로젝트 실행에 필요한 라이브러리(React, Express 등)를 자동으로 설치하고, 빌드·서버 실행 명령어(`npm run build`, `npm start`)를 실행해 주는 도구입니다. **Node.js를 설치하면 npm도 함께 자동 설치됩니다.**

1. **Node.js 설치** (권장: **LTS 버전**, Node.js 20 이상)
   - **Windows / macOS**: [Node.js 공식 사이트](https://nodejs.org)에서 **LTS** 설치 파일을 내려받아 기본 옵션으로 설치
   - **Windows (`winget` 사용 시)**:
     ```powershell
     winget install OpenJS.NodeJS.LTS
     ```
   - **macOS (`Homebrew` 사용 시)**:
     ```bash
     brew install node@22
     ```
   - **Ubuntu / Debian Linux**:
     ```bash
     sudo apt update && sudo apt install -y nodejs npm
     ```
2. **설치 확인** (설치 후 터미널을 새로 열어 실행)
   ```bash
   node -v
   npm -v
   ```
   버전 번호(예: `v22.x.x`, `10.x.x`)가 출력되면 준비 완료입니다.

> **Windows PowerShell 참고**: `npm` 실행 시 스크립트 실행 정책 오류(`이 시스템에서 스크립트를 실행할 수 없으므로...`)가 발생하면 PowerShell에서 아래 명령어를 1회 실행하거나, 명령 프롬프트(CMD)에서 실행하세요.
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
> ```

### 1) 저장소 복제 및 의존성 설치
```bash
git clone https://github.com/hucke/dividend-compass.git
cd dividend-compass
npm install
```

### 2) 프론트엔드 빌드
```bash
npm run build
```

### 3) 통합 서버 실행 (권장)
단일 포트(`5000`)에서 백엔드 API와 빌드된 React 프론트엔드를 함께 서비스합니다.
```bash
npm start
```
브라우저에서 `http://localhost:5000`에 접속하세요.

### 4) 개발 모드 실행 (Vite HMR + 백엔드)
```bash
npm run dev
```
- 프론트엔드 개발 서버: `http://localhost:3000`
- 백엔드 API 서버: `http://localhost:5000`

---

## 🔒 API 키 및 개인 데이터 보안

- OpenDART API 키, Gemini API 키, 증권사 OpenAPI 키(`App Key` / `App Secret`)는 앱 내 **Open API 관리** 페이지 또는 `.env`를 통해 설정할 수 있으며, 로컬 파일(`server/data/config.json`)에만 저장됩니다.
- `server/data/` 하위의 개인 포트폴리오(`portfolio.json`), API 설정(`config.json`), 스냅샷(`snapshots.json`)은 `.gitignore`에 포함되어 Git 저장소에 커밋되지 않습니다.
