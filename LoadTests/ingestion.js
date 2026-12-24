import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Rate, Trend } from 'k6/metrics';

// Sensors send readings at a fixed rate. Meanwhile, one sensor at a time reports heavy rain, and the
// test measures how long the alert takes to appear in the API, counted from the sending.

const FARM = 'http://farm:8080';
const INGESTION = 'http://sensor-ingestion:8080';
const ALERTS = 'http://alerts:8080';
const ANA = { Authorization: 'Development 11111111-1111-4111-8111-111111111111' };
const JSON_BODY = { 'Content-Type': 'application/json' };

const RATE = Number(__ENV.RATE);
const SECONDS = Number(__ENV.SECONDS);
const SENSORS = 50;
const PROBES = SECONDS; // At most one per second.

const alertDelay = new Trend('alert_delay', true);
const alertArrived = new Rate('alert_arrived');

export const options = {
  setupTimeout: '180s',
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    sensors: {
      executor: 'constant-arrival-rate',
      exec: 'sendReading',
      rate: RATE,
      timeUnit: '1s',
      duration: `${SECONDS}s`,
      preAllocatedVUs: 50,
      maxVUs: 400,
    },
    storm: {
      executor: 'constant-vus',
      exec: 'stormToAlert',
      vus: 1,
      startTime: '2s',
      duration: `${SECONDS - 2}s`,
      gracefulStop: '60s',
    },
  },
  thresholds: {
    'http_req_failed{scenario:sensors}': ['rate<0.001'],
    'http_req_duration{scenario:sensors}': ['p(95)<100'],
    alert_delay: ['p(95)<5000'],
    alert_arrived: ['rate==1'],
    dropped_iterations: ['count==0'],
  },
};

export function setup() {
  waitUntil(() => http.get(`${FARM}/api/farms`, { headers: ANA }).status === 200, 'Farm');

  const farm = http.post(`${FARM}/api/farms`, JSON.stringify({ name: 'Load test' }),
    { headers: { ...ANA, ...JSON_BODY } }).json('id');

  const fields = [];
  for (let i = 0; i < SENSORS + PROBES; i++) {
    fields.push(http.post(`${FARM}/api/farms/${farm}/fields`,
      JSON.stringify({ name: `Field ${i}`, crop: 'Soja' }),
      { headers: { ...ANA, ...JSON_BODY } }).json('id'));
  }

  // The last field reaches the other services by queue, after all the others.
  const last = fields[fields.length - 1];
  waitUntil(() => http.get(`${INGESTION}/api/fields/${last}/sensor-key`, { headers: ANA }).status === 200, 'Ingestion');
  waitUntil(() => http.get(`${ALERTS}/api/alerts?fieldId=${last}`, { headers: ANA }).status === 200, 'Alerts');

  const sensors = fields.map((id) => ({
    id,
    key: http.post(`${INGESTION}/api/fields/${id}/sensor-key`, null, { headers: ANA }).json('key'),
  }));

  // Readings are processed in order: this alert means that a previous run left nothing in the queue.
  send(sensors[0], new Date(Date.now() - 30 * 86400000), 25);
  waitUntil(() => alertsOf(sensors[0].id) > 0, 'The queue');

  return { sensors: sensors.slice(0, SENSORS), probes: sensors.slice(SENSORS), start: Date.now() - 20 * 86400000 };
}

export function sendReading({ sensors, start }) {
  const i = exec.scenario.iterationInTest;
  // Each sensor measures in order and never twice at the same instant.
  const response = send(sensors[i % SENSORS], new Date(start + i * 1000), 0);
  check(response, { created: (r) => r.status === 201 });
}

export function stormToAlert({ probes }) {
  const i = exec.scenario.iterationInTest;
  if (i >= probes.length) {
    sleep(1);
    return;
  }

  const sent = Date.now();
  send(probes[i], new Date(sent), 25);

  while (Date.now() - sent < 55000) {
    if (alertsOf(probes[i].id) > 0) {
      alertDelay.add(Date.now() - sent);
      alertArrived.add(true);
      sleep(0.5);
      return;
    }
    sleep(0.05);
  }
  alertArrived.add(false);
}

function alertsOf(fieldId) {
  const response = http.get(`${ALERTS}/api/alerts?fieldId=${fieldId}`, { headers: ANA });
  return response.status === 200 ? response.json().length : 0;
}

function send(sensor, measuredAt, rainMm) {
  return http.post(`${INGESTION}/api/readings`, JSON.stringify({
    fieldId: sensor.id,
    soilMoisturePercent: 65,
    temperatureC: 26,
    rainMm,
    measuredAtUtc: measuredAt.toISOString(),
  }), { headers: { 'X-Sensor-Key': sensor.key, ...JSON_BODY } });
}

function waitUntil(ready, name) {
  for (let i = 0; i < 170; i++) {
    if (ready()) return;
    sleep(1);
  }
  exec.test.abort(`${name} did not become ready.`);
}
