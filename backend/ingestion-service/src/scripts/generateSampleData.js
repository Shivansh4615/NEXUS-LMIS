import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../../data/sample');

const MONTHS = [
  '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
  '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'
];

const COLLECTION_DATE = '2026-12-06';
const SOURCE = 'NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)';
const SOURCE_TYPE = 'synthetic_demo';

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

// Deterministic synthetic profile per trade to simulate realistic shortage & oversupply patterns
const TRADE_PROFILES = {
  'TRD-CNC': { baseDemand: 68, growth: 2.8, baseSeats: 42, exp: '1-3 years', minSal: 18000, maxSal: 28000, empType: 'full_time' },
  'TRD-WLD': { baseDemand: 54, growth: 1.4, baseSeats: 48, exp: '1-2 years', minSal: 16000, maxSal: 25000, empType: 'full_time' },
  'TRD-FIT': { baseDemand: 38, growth: -0.4, baseSeats: 72, exp: '0-2 years', minSal: 14000, maxSal: 21000, empType: 'full_time' },
  'TRD-NRA': { baseDemand: 75, growth: 3.1, baseSeats: 44, exp: '0-2 years', minSal: 15000, maxSal: 24000, empType: 'full_time' },
  'TRD-MLT': { baseDemand: 46, growth: 1.9, baseSeats: 34, exp: '1-3 years', minSal: 18000, maxSal: 30000, empType: 'full_time' },
  'TRD-PHM': { baseDemand: 34, growth: 1.0, baseSeats: 38, exp: '0-2 years', minSal: 15000, maxSal: 23000, empType: 'full_time' },
  'TRD-DA': { baseDemand: 62, growth: 3.5, baseSeats: 28, exp: '1-3 years', minSal: 28000, maxSal: 52000, empType: 'full_time' },
  'TRD-FSD': { baseDemand: 55, growth: 2.6, baseSeats: 36, exp: '1-3 years', minSal: 25000, maxSal: 48000, empType: 'full_time' },
  'TRD-ITS': { baseDemand: 32, growth: 0.2, baseSeats: 64, exp: '0-1 years', minSal: 15000, maxSal: 24000, empType: 'contract' },
  'TRD-ELC': { baseDemand: 58, growth: 1.7, baseSeats: 56, exp: '1-3 years', minSal: 16000, maxSal: 26000, empType: 'full_time' },
  'TRD-PLM': { baseDemand: 40, growth: 1.1, baseSeats: 44, exp: '0-2 years', minSal: 14000, maxSal: 22000, empType: 'contract' },
  'TRD-SLR': { baseDemand: 64, growth: 3.4, baseSeats: 26, exp: '0-2 years', minSal: 17000, maxSal: 27000, empType: 'full_time' },
  'TRD-WHX': { baseDemand: 66, growth: 2.5, baseSeats: 40, exp: '0-2 years', minSal: 16000, maxSal: 26000, empType: 'full_time' },
  'TRD-SCM': { baseDemand: 44, growth: 2.1, baseSeats: 25, exp: '1-3 years', minSal: 22000, maxSal: 38000, empType: 'full_time' },
  'TRD-FLT': { baseDemand: 48, growth: 1.5, baseSeats: 32, exp: '1-2 years', minSal: 17000, maxSal: 25000, empType: 'full_time' }
};

const STATE_WEIGHT = {
  PB: 0.95,
  HR: 1.15,
  DL: 1.25
};

async function main() {
  const [districts, trades] = await Promise.all([
    fs.readFile(path.join(SAMPLE_DIR, 'districts.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(SAMPLE_DIR, 'trades.json'), 'utf8').then(JSON.parse)
  ]);

  const jobRows = [];
  const capRows = [];
  const supplyRows = [];
  const histRows = [];

  for (let dIdx = 0; dIdx < districts.length; dIdx += 1) {
    const dist = districts[dIdx];
    const regionFactor = (STATE_WEIGHT[dist.stateId] || 1.0) * (1 + (dIdx % 3) * 0.08);
    const centreId = `CTR-${dist.districtId}-01`;
    const centreName = `Pilot Model Skilling Centre ${dist.district} (Synthetic)`;

    for (let tIdx = 0; tIdx < trades.length; tIdx += 1) {
      const trade = trades[tIdx];
      const profile = TRADE_PROFILES[trade.tradeId];

      for (let mIdx = 0; mIdx < MONTHS.length; mIdx += 1) {
        const period = MONTHS[mIdx];
        const seasonalWave = Math.sin(((mIdx + dIdx + tIdx) / 6) * Math.PI) * 0.12;
        const vacancies = Math.max(
          5,
          Math.round((profile.baseDemand + profile.growth * mIdx) * regionFactor * (1 + seasonalWave))
        );
        const availableSeats = Math.max(
          10,
          Math.round(profile.baseSeats * regionFactor * (1 + (mIdx % 4) * 0.03))
        );
        const enrolled = Math.min(availableSeats + 4, Math.max(8, Math.round(availableSeats * 0.88)));
        const completed = Math.max(5, Math.round(enrolled * 0.84));
        const placements = Math.min(completed, Math.round(Math.min(completed, vacancies) * 0.72));

        const certifiedCount = completed;
        const graduatesCount = completed;
        const availableSeekers = Math.max(0, certifiedCount - placements + (tIdx % 4) * 2);
        const activelySeeking = Math.max(0, Math.round(availableSeekers * 0.78));
        const employedWorkers = placements + Math.round(certifiedCount * 0.2);

        const postingDate = `${period}-15`;
        const suffix = `${dist.districtId}-${trade.tradeId}-${period}`;

        jobRows.push({
          jobRecordId: `JOB-${suffix}`,
          employerId: `EMP-${dist.stateId}-${String((tIdx % 5) + 1).padStart(2, '0')}`,
          jobTitle: `${trade.tradeName} (${dist.district})`,
          sectorId: trade.sectorId,
          tradeId: trade.tradeId,
          requiredSkills: trade.relatedSkills.join('|'),
          districtId: dist.districtId,
          state: dist.state,
          vacancyCount: vacancies,
          experienceRequirement: profile.exp,
          salaryMinMonthlyInr: profile.minSal,
          salaryMaxMonthlyInr: profile.maxSal,
          employmentType: profile.empType,
          postingDate,
          expiryDate: '',
          source: SOURCE,
          sourceType: SOURCE_TYPE,
          collectionDate: COLLECTION_DATE,
          isSynthetic: 'true'
        });

        capRows.push({
          capacityRecordId: `CAP-${suffix}`,
          trainingCentreId: centreId,
          centreName,
          districtId: dist.districtId,
          state: dist.state,
          sectorId: trade.sectorId,
          tradeId: trade.tradeId,
          availableSeats,
          enrolledCandidates: enrolled,
          completedCandidates: completed,
          placementCount: placements,
          reportingPeriod: period,
          source: SOURCE,
          sourceType: SOURCE_TYPE,
          collectionDate: COLLECTION_DATE,
          isSynthetic: 'true'
        });

        supplyRows.push({
          recordId: `SUP-${suffix}`,
          districtId: dist.districtId,
          state: dist.state,
          sectorId: trade.sectorId,
          tradeId: trade.tradeId,
          qualification: `${trade.tradeName} Certificate (Synthetic Pilot)`,
          certificationStatus: 'certified',
          availabilityStatus: availableSeekers > 0 ? 'actively_seeking' : 'employed',
          certifiedCandidatesCount: certifiedCount,
          trainingGraduatesCount: graduatesCount,
          availableJobSeekersCount: availableSeekers,
          activelySeekingCount: activelySeeking,
          employedWorkersCount: employedWorkers,
          reportingPeriod: period,
          source: SOURCE,
          sourceType: SOURCE_TYPE,
          collectionDate: COLLECTION_DATE,
          isSynthetic: 'true'
        });

        histRows.push({
          snapshotId: `HIST-${suffix}`,
          reportingPeriod: period,
          state: dist.state,
          districtId: dist.districtId,
          sectorId: trade.sectorId,
          tradeId: trade.tradeId,
          jobVacanciesCount: vacancies,
          trainingSeatsCount: availableSeats,
          enrolledCandidatesCount: enrolled,
          certifiedCandidatesCount: certifiedCount,
          availableJobSeekersCount: availableSeekers,
          employedWorkersCount: employedWorkers,
          source: SOURCE,
          sourceType: SOURCE_TYPE,
          collectionDate: COLLECTION_DATE,
          isSynthetic: 'true'
        });
      }
    }
  }

  await Promise.all([
    fs.writeFile(path.join(SAMPLE_DIR, 'job_demand_pilot.csv'), toCsv(Object.keys(jobRows[0]), jobRows)),
    fs.writeFile(path.join(SAMPLE_DIR, 'training_capacity_pilot.csv'), toCsv(Object.keys(capRows[0]), capRows)),
    fs.writeFile(path.join(SAMPLE_DIR, 'candidate_supply_pilot.csv'), toCsv(Object.keys(supplyRows[0]), supplyRows)),
    fs.writeFile(path.join(SAMPLE_DIR, 'historical_demand_pilot.csv'), toCsv(Object.keys(histRows[0]), histRows))
  ]);

  console.log(
    JSON.stringify({
      status: 'generated',
      districts: districts.length,
      trades: trades.length,
      months: MONTHS.length,
      rowsPerFile: jobRows.length
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
