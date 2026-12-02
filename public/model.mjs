export const METRICS = {
  wall_C: { label: 'Suhu dinding', unit: '°C', min: -10, max: 85, color: '#e58b45' },
  air_C: { label: 'Suhu udara', unit: '°C', min: -40, max: 80, color: '#3879ba' },
  humidity_pct: { label: 'Kelembapan udara', unit: '% RH', min: 0, max: 100, color: '#8b72b7' },
  level_pct: { label: 'Level air tangki', unit: '%', min: 0, max: 100, color: '#208b87' },
};
export const STALE_MS = 15000;
export function validateFrame(frame, now = Date.now()) {
  const f = frame && typeof frame === 'object' && !Array.isArray(frame) ? frame : {};
  const timestamp = typeof f.timestamp === 'string' ? Date.parse(f.timestamp) : NaN;
  const timestampValid = Number.isFinite(timestamp) && timestamp <= now + 5000;
  const fresh = timestampValid && now - timestamp <= STALE_MS;
  const fields = Object.fromEntries(Object.entries(METRICS).map(([key, spec]) => {
    const x = f[key];
    const numeric = typeof x === 'number' && Number.isFinite(x);
    const inRange = numeric && x >= spec.min && x <= spec.max;
    const fieldTs = f.fieldTimestamps ? f.fieldTimestamps[key] : timestamp;
    const timeValid = typeof fieldTs === 'number' && Number.isFinite(fieldTs) && fieldTs > 0 && fieldTs <= now + 5000;
    const fieldFresh = timeValid && now - fieldTs <= STALE_MS;
    const valid = fieldFresh && inRange;
    const reason = !timeValid ? 'Waktu data tidak valid' : !fieldFresh ? 'Data terlambat'
      : !numeric ? 'Pembacaan tidak valid' : !inRange ? 'Di luar rentang' : 'Normal';
    return [key, { value: valid ? x : null, valid, reason, timestamp: fieldTs }];
  }));
  const statusFresh = key => f.fieldTimestamps ? typeof f.fieldTimestamps[key] === 'number' && f.fieldTimestamps[key] > 0 && f.fieldTimestamps[key] <= now + 5000 && now - f.fieldTimestamps[key] <= STALE_MS : fresh;
  const pumpValid = statusFresh('pump') && typeof f.pump === 'boolean';
  const modeValid = statusFresh('mode') && ['AUTO', 'MANUAL'].includes(f.mode);
  const operatorStopValid = statusFresh('operator_stop') && typeof f.operator_stop === 'boolean';
  return { timestamp, timestampValid, fresh, fields, pumpValid, modeValid,
    pump: pumpValid ? f.pump : null, mode: modeValid ? f.mode : null,
    operatorStop: operatorStopValid ? f.operator_stop : null, operatorStopValid,
    criticalOK: fields.wall_C.valid && fields.level_pct.valid,
    allSensorsOK: Object.values(fields).every(x => x.valid),
    errors: Object.entries(fields).filter(([, x]) => !x.valid).map(([key, x]) => `${METRICS[key].label}: ${x.reason.toLowerCase()}`),
  };
}
export class PumpController {
  constructor() { this.mode = 'AUTO'; this.manual = false; this.waterReady = false; this.heat = false; this.active = false; this.wet = false; this.phaseAt = 0; this.pump = false; }
  setMode(mode) { if (!['AUTO','MANUAL'].includes(mode)) return; this.mode = mode; this.manual = false; this.active = false; }
  toggleManual() { if (this.mode === 'MANUAL') this.manual = !this.manual; }
  update(valid, level, wall, now, flowFault = false) {
    if (!valid) { this.waterReady = false; this.heat = false; }
    else {
      if (level <= 20) this.waterReady = false; else if (level >= 30) this.waterReady = true;
      if (wall >= 30) this.heat = true; else if (wall <= 28) this.heat = false;
    }
    this.pump = false;
    if (!valid || !this.waterReady || flowFault) { this.active = false; this.manual = false; }
    else if (this.mode === 'MANUAL') { this.active = false; this.pump = this.manual; }
    else if (!this.heat) this.active = false;
    else {
      if (!this.active) { this.active = true; this.wet = true; this.phaseAt = now; }
      const duration = this.wet ? 5000 : 10000;
      if (now - this.phaseAt >= duration) { this.wet = !this.wet; this.phaseAt = now; }
      this.pump = this.wet;
    }
    return this.pump;
  }
  secondsLeft(now) { return this.active ? Math.max(0, Math.ceil(((this.wet ? 5000 : 10000) - (now-this.phaseAt))/1000)) : null; }
}
export function makeFrame(scenario, now, tick) {
  const n = Math.sin(tick / 7) * .18;
  const frame = { timestamp: new Date(now).toISOString(), device_id: 'CC-01',
    wall_C: 35 + n, air_C: 29 + n / 2, humidity_pct: 65 + n,
    level_pct: 74.4 + Math.sin(tick/12)*.5, pump: false, mode: 'AUTO', flow_fault: false };
  if (scenario === 'cool') frame.wall_C = 26 + n;
  if (scenario === 'low') frame.level_pct = 12;
  if (scenario === 'invalid') { frame.wall_C = null; frame.humidity_pct = 140; }
  if (scenario === 'stale') frame.timestamp = new Date(now-21000).toISOString();
  return frame;
}
export function csv(frames) {
  const cols = ['timestamp','wall_C','air_C','humidity_pct','level_pct','mode','pump'];
  return '\ufeff' + cols.join(',') + '\r\n' + frames.map(f => cols.map(k => {
    const x=f[k]; return x === null || x === undefined || (typeof x==='number' && !Number.isFinite(x)) ? '' : String(x);
  }).join(',')).join('\r\n');
}
