const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadTelaoPerf() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const m = /<script id="telao-perf-lib">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'Expected <script id="telao-perf-lib"> block in index.html');
  const mod = { exports: {} };
  const sandbox = { module: mod, exports: mod.exports, globalThis: {} };
  vm.runInNewContext(m[1], sandbox);
  return mod.exports;
}

const Perf = loadTelaoPerf();

test('fmtRecTimer formats MM:SS and H:MM:SS accurately', () => {
  assert.equal(Perf.fmtRecTimer(0), '00:00');
  assert.equal(Perf.fmtRecTimer(9.9), '00:09');
  assert.equal(Perf.fmtRecTimer(65), '01:05');
  assert.equal(Perf.fmtRecTimer(3661), '1:01:01');
  assert.equal(Perf.fmtRecTimer(-5), '00:00');
});

test('pickAdaptiveLevel scales resolution by card height with hysteresis', () => {
  assert.equal(Perf.pickAdaptiveLevel(120, 1, 'auto'), 'low');
  assert.equal(Perf.pickAdaptiveLevel(520, 1, 'auto'), 'med');
  assert.equal(Perf.pickAdaptiveLevel(900, 1, 'auto'), 'auto');
  // Hysteresis: stays in low at 440px (above 400 downgrade, below 480 upgrade)
  assert.equal(Perf.pickAdaptiveLevel(440, 1, 'low'), 'low');
  assert.equal(Perf.pickAdaptiveLevel(500, 1, 'low'), 'med');
  // Hysteresis: stays in med at 800px (above 760 downgrade, below 840 upgrade)
  assert.equal(Perf.pickAdaptiveLevel(800, 1, 'med'), 'med');
  assert.equal(Perf.pickAdaptiveLevel(860, 1, 'med'), 'auto');
  // Accounts for DPR up to 2x
  assert.equal(Perf.pickAdaptiveLevel(300, 2, 'auto'), 'med');
});

test('calcJitterBufferMs computes real average delay from deltas and cumulative totals', () => {
  assert.equal(
    Math.round(Perf.calcJitterBufferMs({ jitterBufferDelay: 1.5, jitterBufferEmittedCount: 100 }, null)),
    15
  );
  const delta = Perf.calcJitterBufferMs(
    { jitterBufferDelay: 2.3, jitterBufferEmittedCount: 120 },
    { jbd: 1.5, emitted: 100 }
  );
  assert.equal(Math.round(delta), 40);
  assert.equal(Perf.calcJitterBufferMs({ jitterBufferDelay: 0, jitterBufferEmittedCount: 0 }, null), null);
});

test('evalEncoderHealth flags green HW, yellow SW/warn, red CPU/over-budget, and detects D3D12', () => {
  const green = Perf.evalEncoderHealth({
    encoderImplementation: 'MediaFoundationVideoEncodeAccelerator',
    powerEfficientEncoder: true,
    encodeMs: 4.2,
    fps: 60,
    qualityLimitationReason: 'none',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0',
  }, 60);
  assert.equal(green.state, 'green');
  assert.equal(green.isHw, true);
  assert.equal(green.api.chromeVer, 158);

  const d3d12 = Perf.evalEncoderHealth({
    encoderImplementation: 'D3D12VideoEncodeAccelerator',
    powerEfficientEncoder: true,
    encodeMs: 3.1,
    fps: 60,
    qualityLimitationReason: 'none',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0.0.0',
  }, 60);
  assert.equal(d3d12.state, 'green');
  assert.equal(d3d12.api.isD3D12, true);
  assert.match(d3d12.detail, /Direct3D 12/);

  const av1Sw = Perf.evalEncoderHealth({
    encoderImplementation: 'libaom',
    powerEfficientEncoder: false,
    encodeMs: 13.5,
    fps: 42,
    qualityLimitationReason: 'cpu',
    ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0',
  }, 60);
  assert.equal(av1Sw.state, 'red');
  assert.equal(av1Sw.isSw, true);
  assert.match(av1Sw.detail, /powerEfficientEncoder=false/);
});

test('nextAdaptScale enforces hysteresis, bigger steps, and cooldowns to prevent encoder resets', () => {
  let st = { scale: 1, bad: 0, good: 0, lastChangeAt: 0, lastDownAt: 0 };
  // 3 consecutive CPU spikes should NOT trigger downgrade yet (needs 4)
  for (let i = 1; i <= 3; i++) {
    st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'cpu', budgetRatio: 1.05 }, 30000 + i * 3000);
    assert.equal(st.action, 'hold');
    assert.equal(st.scale, 1);
  }
  // 4th spike steps down from 1 -> 1.5
  st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'cpu', budgetRatio: 1.05 }, 42000);
  assert.equal(st.action, 'down');
  assert.equal(st.scale, 1.5);

  // Immediately continuing bad ticks within 20s cooldown must HOLD (no short-loop thrash)
  for (let i = 1; i <= 5; i++) {
    st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'cpu', budgetRatio: 1.1 }, 42000 + i * 3000);
    assert.equal(st.action, 'hold');
    assert.equal(st.scale, 1.5);
  }
  // Once past 20s cooldown, next bad tick steps down to 2.25
  st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'cpu', budgetRatio: 1.1 }, 63000);
  assert.equal(st.action, 'down');
  assert.equal(st.scale, 2.25);

  // Recovery requires 15 clean ticks AND 45s after lastDownAt
  for (let i = 1; i <= 14; i++) {
    st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'none', budgetRatio: 0.35 }, 63000 + i * 3000);
    assert.equal(st.action, 'hold');
  }
  st = Perf.nextAdaptScale(st, { qualityLimitationReason: 'none', budgetRatio: 0.35 }, 63000 + 15 * 3000);
  assert.equal(st.action, 'up');
  assert.equal(st.scale, 1.5);
});

test('buildEncodingTarget and encodingParamsChanged handle Dynacast active=false and no-op guard', () => {
  const q = { height: 1080, fps: 60, kbps: 8000, hint: 'motion' };
  const activeTarget = Perf.buildEncodingTarget({ q, cap: {}, scale: 1, capH: 1080, active: true });
  assert.equal(activeTarget.active, true);
  assert.equal(activeTarget.maxBitrate, 8000000);
  assert.equal(activeTarget.maxFramerate, 60);
  assert.equal(activeTarget.scaleResolutionDownBy, 1);

  assert.equal(Perf.encodingParamsChanged(activeTarget, 'maintain-framerate', activeTarget), false);

  const pausedTarget = Perf.buildEncodingTarget({ q, cap: {}, scale: 1, capH: 1080, active: false });
  assert.equal(pausedTarget.active, false);
  assert.equal(Perf.encodingParamsChanged(activeTarget, 'maintain-framerate', pausedTarget), true);
});

test('chooseCodecOrder negotiates HEVC per viewer with H.264 fallback and blocks software AV1', () => {
  // Both sides HW HEVC + HEVC enabled -> H265 first, H264 fallback, AV1 blocked (no HW)
  const bothHevc = Perf.chooseCodecOrder({
    allowHevc: true,
    avoidSoftAv1: true,
    localCaps: { hevcEncHw: true, av1EncHw: false },
    peerCaps: { hevcDecHw: true },
  });
  assert.equal(bothHevc.hevcNegotiated, true);
  assert.equal(bothHevc.av1Blocked, true);
  assert.deepEqual([...bothHevc.order], ['H265', 'H264', 'VP9', 'VP8']);
  assert.ok(bothHevc.demote.includes('AV1'));

  // Viewer lacks HW HEVC decode -> falls back to H264 even if sender has HEVC
  const viewerNoHevc = Perf.chooseCodecOrder({
    allowHevc: true,
    avoidSoftAv1: true,
    localCaps: { hevcEncHw: true, av1EncHw: false },
    peerCaps: { hevcDecHw: false },
  });
  assert.equal(viewerNoHevc.hevcNegotiated, false);
  assert.equal(viewerNoHevc.order[0], 'H264');

  // Hardware AV1 present (RTX 40 / RDNA 3) -> AV1 allowed in order
  const hwAv1 = Perf.chooseCodecOrder({
    allowHevc: false,
    avoidSoftAv1: true,
    localCaps: { hevcEncHw: false, av1EncHw: true },
    peerCaps: { hevcDecHw: false },
  });
  assert.equal(hwAv1.av1Blocked, false);
  assert.ok(hwAv1.order.includes('AV1'));
});

test('tuneVideoSdpStr reorders video payload types and demotes software AV1', () => {
  const sdp = [
    'v=0',
    'm=video 9 UDP/TLS/RTP/SAVPF 96 98 100 102',
    'a=rtpmap:96 VP8/90000',
    'a=rtpmap:98 AV1/90000',
    'a=rtpmap:100 H264/90000',
    'a=rtpmap:102 H265/90000',
  ].join('\r\n');

  const h264Fallback = Perf.tuneVideoSdpStr(sdp, 8000, ['H264', 'VP9', 'VP8'], 30000, ['H265', 'AV1']);
  const mLine1 = h264Fallback.split('\r\n').find(l => l.startsWith('m=video'));
  assert.equal(mLine1, 'm=video 9 UDP/TLS/RTP/SAVPF 100 96 98 102');

  const hevcFirst = Perf.tuneVideoSdpStr(sdp, 8000, ['H265', 'H264', 'VP9', 'VP8'], 30000, ['AV1']);
  const mLine2 = hevcFirst.split('\r\n').find(l => l.startsWith('m=video'));
  assert.equal(mLine2, 'm=video 9 UDP/TLS/RTP/SAVPF 102 100 96 98');
});

test('tuneAudioSdpStr applies Música/Voz/Economia presets and prioritizes audio/red when enabled', () => {
  const sdp = [
    'v=0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1',
    'a=rtpmap:63 red/48000/2',
    'a=rtpmap:9 G722/8000',
  ].join('\r\n');

  const music = Perf.tuneAudioSdpStr(sdp, 'music', false);
  assert.match(music, /m=audio 9 UDP\/TLS\/RTP\/SAVPF 111 63 9/);
  assert.match(music, /stereo=1;sprop-stereo=1;maxaveragebitrate=128000;maxplaybackrate=48000;useinbandfec=1/);

  const voiceRed = Perf.tuneAudioSdpStr(sdp, 'voice', true);
  assert.match(voiceRed, /m=audio 9 UDP\/TLS\/RTP\/SAVPF 63 111 9/);
  assert.match(voiceRed, /stereo=0;sprop-stereo=0;maxaveragebitrate=64000;maxplaybackrate=48000;useinbandfec=1/);

  const eco = Perf.tuneAudioSdpStr(sdp, 'eco', false);
  assert.match(eco, /maxaveragebitrate=32000;maxplaybackrate=24000;useinbandfec=1/);
});

test('estimateTurnUsage matches Cloudflare 1000 GB free tier math and clampVolume supports 0-200%', () => {
  const est = Perf.estimateTurnUsage(8000, 1000);
  assert.equal(Math.round(est.gbPerViewerHour * 10) / 10, 3.6);
  assert.equal(est.freeViewerHours, 277);
  assert.equal(est.costPerGbUsd, 0.05);

  assert.equal(Perf.clampVolume(-0.5), 0);
  assert.equal(Perf.clampVolume(1.5), 1.5);
  assert.equal(Perf.clampVolume(3), 2);
  assert.equal(Perf.clampVolume(NaN), 1);
});

test('scoreRelayCandidate & pickBestRelay prefer high upload, low RTT, direct path over arrival order', () => {
  const slowFirst = { id: 'p1', availKbps: 2000, rttMs: 140, direct: false, load: 0 };
  const fastSecond = { id: 'p2', availKbps: 18000, rttMs: 22, direct: true, load: 0 };
  const overloadedThird = { id: 'p3', availKbps: 25000, rttMs: 10, direct: true, load: 3 };

  assert.ok(Perf.scoreRelayCandidate(fastSecond) > Perf.scoreRelayCandidate(slowFirst));
  const picked = Perf.pickBestRelay([slowFirst, fastSecond, overloadedThird]);
  assert.equal(picked.id, 'p2');

  // All candidates at max load (3) -> returns null (keeps 1-level tree bounded)
  assert.equal(Perf.pickBestRelay([overloadedThird]), null);
});

test('normalizeGameKey strips launcher suffixes and ignores generic capture labels', () => {
  assert.deepEqual({ ...Perf.normalizeGameKey('Project Zomboid - Steam') }, { key: 'project-zomboid', title: 'Project Zomboid' });
  assert.deepEqual({ ...Perf.normalizeGameKey('Counter-Strike 2 | Battle.net') }, { key: 'counter-strike-2', title: 'Counter-Strike 2' });
  assert.equal(Perf.normalizeGameKey('screen:0:0'), null);
  assert.equal(Perf.normalizeGameKey('OBS Virtual Camera'), null);
  assert.equal(Perf.normalizeGameKey(''), null);
});

test('tallyPoll counts votes per candidate and identifies leader', () => {
  const res = Perf.tallyPoll({
    candidates: [
      { id: 'a', name: 'Ana' },
      { id: 'b', name: 'Beto' },
    ],
    votes: { v1: 'b', v2: 'b', v3: 'a', v4: 'invalid' },
  });
  assert.equal(res.total, 3);
  assert.equal(res.leader.id, 'b');
  assert.equal(res.leader.votes, 2);
});

test('summarizeBenchmark computes averages and formats numeric report', () => {
  const rep = Perf.summarizeBenchmark([
    { fps: 60, kbps: 7800, lossPct: 0.1, latencyMs: 18, encodeMs: 4.0, codec: 'H264', impl: 'MediaFoundation', pow: true },
    { fps: 56, kbps: 8200, lossPct: 0.3, latencyMs: 22, encodeMs: 5.0, codec: 'H264', impl: 'MediaFoundation', pow: true },
  ], { durationSec: 60, quality: '1080p60', contentMode: 'game' });
  assert.equal(rep.avgFps, 58);
  assert.equal(rep.minFps, 56);
  assert.equal(rep.avgKbps, 8000);
  assert.equal(rep.hwTag, 'HW eficiente');
  assert.match(rep.text, /Telão Benchmark \(60s · 1080p60 · modo Jogo\)/);
  assert.match(rep.text, /FPS médio: 58\.0 \(mín 56\)/);
  assert.match(rep.text, /Bitrate médio: 8\.00 Mb\/s/);
  assert.match(rep.text, /H264 · MediaFoundation \(HW eficiente\)/);
});

test('buildEncodingTarget respects Estável (maintain-framerate-and-resolution) preset', () => {
  const q = { height: 1080, fps: 60, kbps: 8000, hint: 'motion', degradationPreference: 'maintain-framerate-and-resolution' };
  const tgt = Perf.buildEncodingTarget({ q, cap: {}, scale: 1, capH: 1080, active: true });
  assert.equal(tgt.degradationPreference, 'maintain-framerate-and-resolution');
});

test('checkBrowserVersion flags missing features for Chrome <136, <141, <144, <158 and passes >=158', () => {
  const old = Perf.checkBrowserVersion('Mozilla/5.0 (Windows NT 10.0) Chrome/135.0.0.0 Safari/537.36');
  assert.equal(old.outdated, true);
  assert.equal(old.version, 135);
  assert.equal(old.missing.length, 4);

  const mid = Perf.checkBrowserVersion('Mozilla/5.0 (Windows NT 10.0) Chrome/145.0.0.0 Safari/537.36');
  assert.equal(mid.outdated, true);
  assert.equal(mid.missing.length, 1);
  assert.match(mid.missing[0], /158/);

  const fresh = Perf.checkBrowserVersion('Mozilla/5.0 (Windows NT 10.0) Chrome/159.0.0.0 Safari/537.36');
  assert.equal(fresh.outdated, false);
  assert.equal(fresh.missing.length, 0);
});

test('evalQuickEncoderTest reports HW headroom % and warns on software CPU encoding', () => {
  const hw = Perf.evalQuickEncoderTest([
    { codec: 'H264', impl: 'D3D12VideoEncodeAccelerator', pow: true, fps: 60, encodeMs: 4.0, ua: 'Chrome/159' },
  ], 60);
  assert.equal(hw.state, 'green');
  assert.equal(hw.isHw, true);
  assert.equal(hw.headroomPct, 76);
  assert.match(hw.verdict, /hardware \(D3D12\), folga de 76%/);

  const sw = Perf.evalQuickEncoderTest([
    { codec: 'H264', impl: 'OpenH264', pow: false, fps: 35, encodeMs: 14.5, ua: 'Chrome/159' },
  ], 60);
  assert.equal(sw.state, 'red');
  assert.equal(sw.isSw, true);
  assert.match(sw.recommendation, /720p30/);
});

test('recommendQualityForSpeed suggests quality tier from measured P2P throughput and RTT', () => {
  assert.equal(Perf.recommendQualityForSpeed(40, 20, 1).key, 'uhd');
  assert.equal(Perf.recommendQualityForSpeed(25, 28, 1).key, 'qhd');
  assert.equal(Perf.recommendQualityForSpeed(14, 35, 1).key, 'full');
  assert.equal(Perf.recommendQualityForSpeed(14, 35, 1).fps, 60);
  assert.equal(Perf.recommendQualityForSpeed(7, 45, 1).fps, 30);
  assert.equal(Perf.recommendQualityForSpeed(3.2, 60, 1).key, 'leve');
});

test('checkFanoutWarning warns on "Todos direto" (fan=0) starting at 4 friends and mentions NVENC limit', () => {
  assert.equal(Perf.checkFanoutWarning(0, 3).warn, false);
  assert.equal(Perf.checkFanoutWarning(2, 6).warn, false);
  const w = Perf.checkFanoutWarning(0, 4);
  assert.equal(w.warn, true);
  assert.equal(w.suggestedFan, 2);
  assert.match(w.message, /8 sessões/);
});

test('summarizeSession formats encoder, degradationPreference, and per-peer stats cleanly', () => {
  const rep = Perf.summarizeSession({
    startedAt: 1000,
    endedAt: 126000,
    quality: '1080p60',
    contentMode: 'stable',
    audioCapture: 'windowAudio=window · restrictOwnAudio=true',
    encoder: {
      codec: 'H265', impl: 'D3D12VideoEncodeAccelerator', pow: true,
      encodeMs: [3.8, 4.2], degRequested: 'maintain-framerate-and-resolution', degApplied: 'maintain-framerate-and-resolution',
    },
    peers: [
      { name: 'Beto', role: 'enviando', fps: [59, 60], loss: [0.1, 0.3], rtt: [20, 24], jb: [], kbps: [7800, 8200], codec: 'H265' },
    ],
  });
  assert.match(rep.text, /2m 05s · 1080p60 · modo Estável/);
  assert.match(rep.text, /H265 · D3D12VideoEncodeAccelerator \(HW eficiente\) · 4\.0 ms\/quadro/);
  assert.match(rep.text, /maintain-framerate-and-resolution \(aplicado ✓\)/);
  assert.match(rep.text, /- Beto \(enviando\): 59\.5 fps · 8\.0 Mb\/s · perda 0\.20% · RTT 22 ms · H265/);
});

test('buildEncodingTarget downscales when sender picks lower quality tier and encodingParamsChanged catches empty curDeg', () => {
  const leve = { height: 720, fps: 30, kbps: 2500, hint: 'motion', degradationPreference: 'maintain-framerate' };
  const tgt720 = Perf.buildEncodingTarget({ q: leve, cap: {}, scale: 1, capH: 1080, active: true });
  assert.equal(tgt720.scaleResolutionDownBy, 1.5);
  assert.equal(tgt720.maxBitrate, 2500000);
  assert.equal(tgt720.maxFramerate, 30);

  const stable = { height: 1080, fps: 60, kbps: 8000, hint: 'motion', degradationPreference: 'maintain-framerate-and-resolution' };
  const tgtStable = Perf.buildEncodingTarget({ q: stable, cap: {}, scale: 1, capH: 1080, active: true });
  assert.equal(Perf.encodingParamsChanged(tgtStable, '', tgtStable), true);
  assert.equal(Perf.encodingParamsChanged(tgtStable, 'maintain-framerate', tgtStable), true);
  assert.equal(Perf.encodingParamsChanged(tgtStable, 'maintain-framerate-and-resolution', tgtStable), false);
});

test('shouldAutoRejoin blocks stale root URL refresh and only rejoins matching room hash or file://', () => {
  const now = 1000000;
  const recent = { code: 'ABC123', name: 'Ana', t: now - 5000 };
  const expired = { code: 'ABC123', name: 'Ana', t: now - 31 * 60 * 1000 };

  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: null, invitedCode: '', isFile: false, now }) }, { rejoin: false, clearStale: false });
  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: recent, invitedCode: '', isFile: false, now }) }, { rejoin: false, clearStale: true });
  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: recent, invitedCode: 'XYZ999', isFile: false, now }) }, { rejoin: false, clearStale: true });
  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: expired, invitedCode: 'ABC123', isFile: false, now }) }, { rejoin: false, clearStale: true });
  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: recent, invitedCode: 'ABC123', isFile: false, now }) }, { rejoin: true, clearStale: false });
  assert.deepEqual({ ...Perf.shouldAutoRejoin({ last: recent, invitedCode: '', isFile: true, now }) }, { rejoin: true, clearStale: false });
});

test('stepAudioMeter applies fast attack, smooth release, 520ms peak hold, and smooth peak decay', () => {
  let st = { level: 0, peak: 0, holdMs: 0, zone: 'ok' };

  for (let i = 0; i < 8; i++) st = Perf.stepAudioMeter(st, 0.92, 16.67);
  assert.ok(st.level > 0.85, `expected fast attack > 0.85, got ${st.level}`);
  assert.ok(st.peak >= st.level);
  assert.equal(st.holdMs, 520);
  assert.equal(st.zone, 'hot');

  const peakAtBurst = st.peak;
  for (let i = 0; i < 24; i++) st = Perf.stepAudioMeter(st, 0, 16.67);
  assert.ok(st.level < peakAtBurst * 0.2, `expected level release, got ${st.level}`);
  assert.equal(st.peak, peakAtBurst, 'peak should stay held during 520ms hold window');
  assert.ok(st.holdMs > 0 && st.holdMs < 200);

  for (let i = 0; i < 30; i++) st = Perf.stepAudioMeter(st, 0, 16.67);
  assert.ok(st.peak < peakAtBurst && st.peak > 0.3, `expected smooth mid-decay peak, got ${st.peak}`);
  assert.ok(st.zone === 'warn' || st.zone === 'ok');

  for (let i = 0; i < 120; i++) st = Perf.stepAudioMeter(st, 0, 16.67);
  assert.equal(st.level, 0);
  assert.equal(st.peak, 0);
  assert.equal(st.zone, 'ok');
});

test('all window.__telaoFns debug exports are defined in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const m = html.match(/window\.__telaoFns\s*=\s*\{([^}]+)\}/);
  assert.ok(m, 'Expected window.__telaoFns export in index.html');
  const cleaned = m[1].replace(/[A-Za-z_$][\w$]*\s*:\s*[^,]+(?:\([^)]*\))?/g, '');
  const entries = cleaned.split(',').map(s => s.trim()).filter(s => /^[A-Za-z_$][\w$]*$/.test(s));
  assert.ok(entries.length >= 25, `Expected >=25 shorthand exports, got ${entries.length}`);
  for (const entry of entries) {
    assert.match(html, new RegExp(`(?:function|const|let|var)\\s+${entry}\\b`), `Missing declaration for __telaoFns.${entry}`);
  }
});



