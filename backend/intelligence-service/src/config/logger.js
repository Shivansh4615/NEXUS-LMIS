import { env } from './env.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const configuredLevel = LEVELS[env.logLevel] ?? LEVELS.info;

function writeLog(level, message, meta = {}) {
  if ((LEVELS[level] ?? LEVELS.info) < configuredLevel) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'nexus-intelligence-service',
    message,
    ...meta
  };

  const serialized = JSON.stringify(entry);
  if (level === 'error') {
    console.error(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  debug: (msg, meta) => writeLog('debug', msg, meta),
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta)
};
