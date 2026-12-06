import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const SNAPSHOTS_FILE = path.join(DATA_DIR, 'investment_snapshots.json');
const MAX_SNAPSHOTS = 200;

/**
 * KST 기준 ISO 주차 키 (예: "2026-W49") 및 표시용 라벨 생성
 */
export function getKstWeekInfo(date = new Date()) {
  const kstMs = date.getTime() + 9 * 60 * 60 * 1000;
  const kst = new Date(kstMs);

  // ISO 8601 week calculation (UTC methods on KST-shifted Date)
  const target = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const dayNum = target.getUTCDay() || 7; // 1=Mon..7=Sun
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
  const weekKey = `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const weekOfMonth = Math.ceil(day / 7);
  const autoLabel = `${year}년 ${month}월 ${weekOfMonth}주차 (자동)`;

  return { weekKey, autoLabel };
}

function readSnapshotsFile() {
  try {
    if (fs.existsSync(SNAPSHOTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SNAPSHOTS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.snapshots)) return parsed.snapshots;
    }
  } catch (e) {
    console.warn('Investment snapshots read error:', e.message);
  }
  return [];
}

function writeSnapshotsFile(snapshots) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(
    SNAPSHOTS_FILE,
    JSON.stringify({ updatedAt: new Date().toISOString(), snapshots }, null, 2),
    'utf-8'
  );
}

export function listSnapshots() {
  const list = readSnapshotsFile();
  return [...list].sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
}

function buildSnapshotPayload(overviewData, { label, type = 'manual', weekKey }) {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const defaultManualLabel = `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(
    kst.getUTCDate()
  )} ${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())} 스냅샷`;

  const resolvedLabel = (label || '').trim() || defaultManualLabel;

  return {
    id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    savedAt: now.toISOString(),
    label: resolvedLabel,
    type: type === 'auto' ? 'auto' : 'manual',
    weekKey: weekKey || getKstWeekInfo(now).weekKey,
    exchangeRate: Number(overviewData.exchangeRate || 1350),
    exchangeUpdatedAt: overviewData.exchangeUpdatedAt || now.toISOString(),
    summary: overviewData.summary || {},
    brokerWeights: Array.isArray(overviewData.brokerWeights) ? overviewData.brokerWeights : [],
    accountTypeWeights: Array.isArray(overviewData.accountTypeWeights)
      ? overviewData.accountTypeWeights
      : [],
    accountSummaries: Array.isArray(overviewData.accountSummaries)
      ? overviewData.accountSummaries
      : [],
    holdings: Array.isArray(overviewData.holdings) ? overviewData.holdings : []
  };
}

export function saveSnapshot(overviewData, { label = '', type = 'manual' } = {}) {
  const now = new Date();
  const { weekKey, autoLabel } = getKstWeekInfo(now);
  const snapshots = readSnapshotsFile();

  if (type === 'auto') {
    const existingAuto = snapshots.find((s) => s.type === 'auto' && s.weekKey === weekKey);
    if (existingAuto) {
      return { created: false, snapshot: existingAuto, snapshots: listSnapshots() };
    }
  }

  const snapshot = buildSnapshotPayload(overviewData, {
    label: type === 'auto' ? label || autoLabel : label,
    type,
    weekKey
  });

  const next = [snapshot, ...snapshots].slice(0, MAX_SNAPSHOTS);
  writeSnapshotsFile(next);

  return { created: true, snapshot, snapshots: listSnapshots() };
}

/**
 * 주 1회 자동 스냅샷 저장 (현재 주차에 자동 스냅샷이 없고 자산이 존재할 때만 저장)
 */
export function maybeAutoSaveWeeklySnapshot(overviewData) {
  try {
    const totalInv = Number(overviewData?.summary?.totalInvestmentKrw || 0);
    const totalCash = Number(overviewData?.summary?.totalCashKrw || 0);
    const holdingsCount = Array.isArray(overviewData?.holdings) ? overviewData.holdings.length : 0;
    if (totalInv <= 0 && totalCash <= 0 && holdingsCount === 0) {
      return { created: false };
    }
    return saveSnapshot(overviewData, { type: 'auto' });
  } catch (err) {
    console.warn('Weekly auto snapshot error:', err.message);
    return { created: false };
  }
}

export function updateSnapshotLabel(id, label) {
  const cleanLabel = String(label || '').trim();
  if (!cleanLabel) {
    throw new Error('스냅샷 이름을 입력하세요.');
  }
  const snapshots = readSnapshotsFile();
  let updated = null;
  const next = snapshots.map((s) => {
    if (s.id !== id) return s;
    updated = { ...s, label: cleanLabel };
    return updated;
  });
  if (!updated) {
    throw new Error('해당 스냅샷을 찾을 수 없습니다.');
  }
  writeSnapshotsFile(next);
  return { snapshot: updated, snapshots: listSnapshots() };
}

export function deleteSnapshot(id) {
  const snapshots = readSnapshotsFile();
  const next = snapshots.filter((s) => s.id !== id);
  writeSnapshotsFile(next);
  return listSnapshots();
}
