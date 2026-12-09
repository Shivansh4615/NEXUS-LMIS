import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DOCKER_BIN = process.env.DOCKER_BIN || 'docker';

async function runCommand(cmd, args) {
  const { stdout, stderr } = await execFileAsync(cmd, args, {
    timeout: 15000,
    windowsHide: true
  });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function checkHttp(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, body: json };
  } catch (err) {
    return { ok: false, status: null, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const results = {};

  // 1. Docker Compose 6-container health
  const composePs = await runCommand(DOCKER_BIN, ['compose', 'ps', '--format', 'json']);
  const containerRows = composePs.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  results.containers = containerRows.map((c) => ({
    name: c.Name || c.Service,
    service: c.Service,
    state: c.State,
    health: c.Health || 'unknown'
  }));

  // 2. Public HTTP endpoints (API Gateway & Frontend)
  results.gatewayHealth = await checkHttp('http://localhost:5000/api/health?deep=true');
  results.gatewayReady = await checkHttp('http://localhost:5000/api/ready');
  results.frontend = await checkHttp('http://localhost:3000/');

  // 3. Internal Intelligence Service health & readiness
  const intelProbe = await runCommand(DOCKER_BIN, [
    'exec',
    'nexus-intelligence-service',
    'node',
    '-e',
    "Promise.all([fetch('http://127.0.0.1:8081/internal/health').then(r=>({status:r.status,ok:r.ok})),fetch('http://127.0.0.1:8081/internal/ready').then(async r=>({status:r.status,ok:r.ok,body:await r.json()}))]).then(x=>console.log(JSON.stringify(x)))"
  ]);
  const [intelHealth, intelReady] = JSON.parse(intelProbe.stdout);
  results.intelligenceHealth = intelHealth;
  results.intelligenceReady = intelReady;

  // 4. MongoDB ping inside nexus-mongodb
  const mongoPing = await runCommand(DOCKER_BIN, [
    'exec',
    'nexus-mongodb',
    'sh',
    '-c',
    'mongosh --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "JSON.stringify(db.adminCommand({ ping: 1 }))"'
  ]);
  results.mongodb = {
    ok: mongoPing.stdout.includes('"ok":1'),
    raw: mongoPing.stdout
  };

  // 5. Redis PONG inside nexus-redis
  const redisPing = await runCommand(DOCKER_BIN, [
    'exec',
    'nexus-redis',
    'sh',
    '-c',
    'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping'
  ]);
  results.redis = {
    ok: redisPing.stdout === 'PONG',
    response: redisPing.stdout
  };

  // 6. Kafka broker readiness & topic list inside nexus-kafka
  const kafkaCheck = await runCommand(DOCKER_BIN, [
    'exec',
    'nexus-kafka',
    '/opt/kafka/bin/kafka-topics.sh',
    '--bootstrap-server',
    'localhost:9092',
    '--list'
  ]);
  results.kafka = {
    ok: true,
    topicsCount: kafkaCheck.stdout ? kafkaCheck.stdout.split(/\r?\n/).filter(Boolean).length : 0
  };

  const allContainersHealthy =
    results.containers.length === 6 &&
    results.containers.every((c) => c.state === 'running' && c.health === 'healthy');

  const overallOk =
    allContainersHealthy &&
    results.gatewayHealth.ok &&
    results.gatewayReady.ok &&
    results.frontend.ok &&
    results.intelligenceHealth.ok &&
    results.intelligenceReady.ok &&
    results.mongodb.ok &&
    results.redis.ok &&
    results.kafka.ok;

  console.log(JSON.stringify({ overallOk, results }, null, 2));
  if (!overallOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ overallOk: false, error: err.message }, null, 2));
  process.exit(1);
});
