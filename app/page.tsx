"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

type PlayMode = "theremin" | "notes";
type Waveform = OscillatorType;
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const frequencyToName = (frequency: number) => {
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  const names = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
  return `${names[(midi + 120) % 12]}${Math.floor(midi / 12) - 1}`;
};

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const animationRef = useRef<number | null>(null);
  const frameLoopRef = useRef<() => void>(() => undefined);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<{ context: AudioContext; oscillator: OscillatorNode; harmonic: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null>(null);
  const smoothRef = useRef({ x: 0.5, y: 0.5 });
  const settingsRef = useRef({ mode: "theremin" as PlayMode, waveform: "sine" as Waveform, sensitivity: 0.72, muted: false });
  const [cameraState, setCameraState] = useState<"idle" | "loading" | "active" | "error">("idle");
  const [status, setStatus] = useState("Kamera kapalı");
  const [frequency, setFrequency] = useState(440);
  const [volume, setVolume] = useState(0);
  const [mode, setMode] = useState<PlayMode>("theremin");
  const [waveform, setWaveform] = useState<Waveform>("sine");
  const [sensitivity, setSensitivity] = useState(0.72);
  const [muted, setMuted] = useState(false);
  const [handCount, setHandCount] = useState(0);

  useEffect(() => {
    settingsRef.current = { mode, waveform, sensitivity, muted };
    if (audioRef.current) {
      audioRef.current.oscillator.type = waveform;
      audioRef.current.harmonic.type = waveform === "sine" ? "triangle" : waveform;
    }
  }, [mode, waveform, sensitivity, muted]);

  const ensureAudio = useCallback(async () => {
    if (audioRef.current) return void (await audioRef.current.context.resume());
    const context = new AudioContext({ latencyHint: "interactive" });
    const oscillator = context.createOscillator();
    const harmonic = context.createOscillator();
    const harmonicGain = context.createGain();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = waveform; harmonic.type = "triangle";
    oscillator.frequency.value = 440; harmonic.frequency.value = 880;
    harmonicGain.gain.value = 0.12; filter.type = "lowpass"; filter.frequency.value = 2200; filter.Q.value = 2.4; gain.gain.value = 0;
    oscillator.connect(filter); harmonic.connect(harmonicGain).connect(filter); filter.connect(gain).connect(context.destination);
    oscillator.start(); harmonic.start();
    audioRef.current = { context, oscillator, harmonic, filter, gain };
  }, [waveform]);

  const silence = useCallback(() => {
    const audio = audioRef.current;
    if (audio) audio.gain.gain.setTargetAtTime(0, audio.context.currentTime, 0.035);
    setVolume(0);
  }, []);

  const drawHands = useCallback((
    hands: Array<{ landmarks: Array<{ x: number; y: number }>; role: "pitch" | "volume" }>,
    width: number,
    height: number,
  ) => {
    const ctx = canvasRef.current?.getContext("2d"); if (!ctx) return;
    const links = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
    ctx.clearRect(0, 0, width, height); ctx.lineWidth = 3;
    hands.forEach(({ landmarks, role }) => {
      const color = role === "pitch" ? "#57edf2" : "#f8e869";
      ctx.strokeStyle = color; ctx.shadowBlur = 12; ctx.shadowColor = color;
      links.forEach(([a,b]) => { ctx.beginPath(); ctx.moveTo((1-landmarks[a].x)*width, landmarks[a].y*height); ctx.lineTo((1-landmarks[b].x)*width, landmarks[b].y*height); ctx.stroke(); });
      landmarks.forEach((point,index) => { ctx.beginPath(); ctx.fillStyle = index === 8 ? "#fff" : color; ctx.arc((1-point.x)*width, point.y*height, index === 8 ? 7 : 4, 0, Math.PI*2); ctx.fill(); });
      const wristX = (1-landmarks[0].x)*width, wristY = landmarks[0].y*height;
      ctx.shadowBlur = 0; ctx.fillStyle = color; ctx.font = "700 12px Arial"; ctx.textAlign = "center";
      ctx.fillText(role === "pitch" ? "PERDE" : "SES", wristX, Math.max(18, wristY + 28));
    });
    ctx.shadowBlur = 0;
  }, []);

  const processFrame = useCallback(() => {
    const video = videoRef.current, canvas = canvasRef.current, landmarker = landmarkerRef.current;
    if (!video || !canvas || !landmarker || video.readyState < 2) { animationRef.current = requestAnimationFrame(() => frameLoopRef.current()); return; }
    const width = video.videoWidth || 960, height = video.videoHeight || 540;
    if (canvas.width !== width) { canvas.width = width; canvas.height = height; }
    const result = landmarker.detectForVideo(video, performance.now());
    const detectedHands = result.landmarks ?? [];
    if (detectedHands.length === 0) {
      canvas.getContext("2d")?.clearRect(0,0,width,height); setHandCount(0); setStatus("İki elini kameraya göster"); silence();
      animationRef.current = requestAnimationFrame(() => frameLoopRef.current()); return;
    }
    setHandCount(detectedHands.length);
    const roles = detectedHands.map((landmarks, index) => ({
      landmarks,
      label: result.handedness?.[index]?.[0]?.categoryName ?? "",
    }));
    let pitchHand = roles.find(hand => hand.label === "Right");
    let volumeHand = roles.find(hand => hand.label === "Left");
    if ((!pitchHand || !volumeHand) && roles.length >= 2) {
      const screenOrdered = [...roles].sort((a,b) => (1-a.landmarks[0].x)-(1-b.landmarks[0].x));
      pitchHand = screenOrdered[0]; volumeHand = screenOrdered[1];
    }
    drawHands(roles.map(hand => ({ landmarks: hand.landmarks, role: hand === pitchHand ? "pitch" : "volume" })), width, height);
    if (!pitchHand || !volumeHand) {
      setStatus("İkinci elini de göster — ses beklemede"); silence();
      animationRef.current = requestAnimationFrame(() => frameLoopRef.current()); return;
    }
    setStatus("İki el algılandı — sağ el perde, sol el ses");
    const pitchTip = pitchHand.landmarks[8], volumeTip = volumeHand.landmarks[8], smoothing = .06 + settingsRef.current.sensitivity * .28;
    smoothRef.current.x += ((1-pitchTip.x)-smoothRef.current.x)*smoothing; smoothRef.current.y += (volumeTip.y-smoothRef.current.y)*smoothing;
    const x = clamp((smoothRef.current.x-.08)/.84), y = clamp((smoothRef.current.y-.08)/.84);
    const nextFrequency = settingsRef.current.mode === "notes" ? 220*2**(PENTATONIC[Math.round(x*(PENTATONIC.length-1))]/12) : 110*2**(x*4);
    const nextVolume = clamp((1-y)*.34), audio = audioRef.current;
    if (audio) {
      const now = audio.context.currentTime;
      audio.oscillator.frequency.setTargetAtTime(nextFrequency,now,.018); audio.harmonic.frequency.setTargetAtTime(nextFrequency*2.002,now,.022);
      audio.filter.frequency.setTargetAtTime(900+(1-y)*2800,now,.04); audio.gain.gain.setTargetAtTime(settingsRef.current.muted?0:nextVolume,now,.025);
    }
    setFrequency(Math.round(nextFrequency)); setVolume(settingsRef.current.muted?0:Math.round(nextVolume/.34*100));
    animationRef.current = requestAnimationFrame(() => frameLoopRef.current());
  }, [drawHands, silence]);

  useEffect(() => {
    frameLoopRef.current = processFrame;
  }, [processFrame]);

  const startCamera = useCallback(async () => {
    setCameraState("loading"); setStatus("El takip sistemi hazırlanıyor…");
    try {
      await ensureAudio();
      if (!landmarkerRef.current) {
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        landmarkerRef.current = await HandLandmarker.createFromOptions(vision, { baseOptions:{ modelAssetPath:MODEL_URL, delegate:"GPU" }, runningMode:"VIDEO", numHands:2, minHandDetectionConfidence:.55, minHandPresenceConfidence:.5, minTrackingConfidence:.5 });
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:"user", width:{ideal:1280}, height:{ideal:720} }, audio:false });
      streamRef.current = stream; if (!videoRef.current) return; videoRef.current.srcObject = stream; await videoRef.current.play();
      setCameraState("active"); setStatus("İki elini kameraya göster"); animationRef.current = requestAnimationFrame(processFrame);
    } catch (error) { console.error(error); setCameraState("error"); setStatus("Kamera açılamadı. İzni ve bağlantıyı kontrol et."); silence(); }
  }, [ensureAudio, processFrame, silence]);

  const stopCamera = useCallback(() => {
    if (animationRef.current) cancelAnimationFrame(animationRef.current); animationRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; if (videoRef.current) videoRef.current.srcObject = null;
    const canvas = canvasRef.current; if (canvas) canvas.getContext("2d")?.clearRect(0,0,canvas.width,canvas.height);
    silence(); setHandCount(0); setCameraState("idle"); setStatus("Kamera kapalı");
  }, [silence]);

  useEffect(() => () => { if (animationRef.current) cancelAnimationFrame(animationRef.current); streamRef.current?.getTracks().forEach(track=>track.stop()); audioRef.current?.context.close(); }, []);

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top"><span className="brand-mark"><i/><i/><i/></span><span>AirTheremin</span><small>OPEN SOURCE</small></a>
      <span className="github-link">GitHub sürümü hazırlanıyor ↗</span>
    </header>
    <section className="hero" id="top">
      <div className="hero-copy"><span className="eyebrow"><b/> KAMERAN SENİN ENSTRÜMANIN</span>
        <h1>Ellerinle<br/><em>sesin şeklini</em> çiz.</h1>
        <p>Kameranı aç. Sağ elinle perdeyi, sol elinle ses seviyesini aynı anda kontrol ederek gerçek bir theremin gibi çal.</p>
        <div className="hero-actions">
          <button className="primary" onClick={cameraState==="active"?stopCamera:startCamera} disabled={cameraState==="loading"}><span>{cameraState==="active"?"■":"●"}</span>{cameraState==="loading"?"Hazırlanıyor…":cameraState==="active"?"Kamerayı kapat":"Kamerayı aç ve çal"}</button>
          <span className="privacy"><i>✓</i> Görüntün cihazından çıkmaz</span>
        </div>
      </div><div className="orb" aria-hidden="true"><span/><span/><span/></div>
    </section>
    <section className="instrument" aria-label="Sanal theremin">
      <div className="camera-card">
        <div className={`camera-stage ${handCount===2?"tracking":""}`}><video ref={videoRef} muted playsInline/><canvas ref={canvasRef}/>
          {cameraState!=="active"&&<div className="camera-placeholder"><div className="hand-symbol">☝ ☝</div><strong>{cameraState==="loading"?"Hazırlanıyor":"Kamera bekliyor"}</strong><span>Başlamak için yukarıdaki düğmeye bas</span></div>}
          <div className="hand-role pitch-role"><b>SAĞ EL</b><span>PERDE</span></div><div className="hand-role volume-role"><b>SOL EL</b><span>SES</span></div>
          <div className="pitch-axis"><span>ALÇAK</span><i/><span>YÜKSEK</span></div><div className="volume-axis"><span>YÜKSEK</span><i/><span>SESSİZ</span></div>
        </div>
        <div className="camera-status"><span className={cameraState==="active"?"live-dot":"idle-dot"}/><strong>{status}</strong><span className="device-label">YEREL İŞLEME</span></div>
      </div>
      <aside className="control-panel">
        <div className="readout"><div><span>PERDE</span><strong>{frequency}<small>Hz</small></strong></div><div><span>NOTA</span><strong>{frequencyToName(frequency)}</strong></div></div>
        <div className="meter"><span style={{width:`${volume}%`}}/></div><div className="meter-label"><span>SES</span><b>{volume}%</b></div>
        <fieldset><legend>ÇALMA MODU</legend><div className="segmented"><button className={mode==="theremin"?"selected":""} onClick={()=>setMode("theremin")}>Kesintisiz</button><button className={mode==="notes"?"selected":""} onClick={()=>setMode("notes")}>Nota modu</button></div><p>{mode==="theremin"?"Notalar arasında özgürce kay.":"Hareketlerin pentatonik gama kilitlenir."}</p></fieldset>
        <fieldset><legend>SES KARAKTERİ</legend><div className="wave-options">{(["sine","triangle","sawtooth"] as Waveform[]).map((wave,index)=><button key={wave} className={waveform===wave?"selected":""} onClick={()=>setWaveform(wave)}><span>{index===0?"∿":index===1?"⌃⌄":"⋀⋀"}</span>{index===0?"Saf":index===1?"Yumuşak":"Parlak"}</button>)}</div></fieldset>
        <fieldset><div className="range-title"><legend>HAREKET TEPKİSİ</legend><b>{Math.round(sensitivity*100)}%</b></div><input aria-label="Hareket tepkisi" type="range" min=".2" max="1" step=".01" value={sensitivity} onChange={e=>setSensitivity(Number(e.target.value))}/></fieldset>
        <button className={`mute ${muted?"active":""}`} onClick={()=>setMuted(v=>!v)}>{muted?"Sesi aç":"Sesi sustur"}<span>{muted?"○":"◉"}</span></button>
      </aside>
    </section>
    <section className="steps">
      <article><b>01</b><h2>Kamerayı aç</h2><p>Tarayıcıdan kamera izni ver. Görüntü yalnızca cihazında işlenir.</p></article>
      <article><b>02</b><h2>İki elini göster</h2><p>Sağ ve sol elini aydınlık bir ortamda çerçevenin içine yerleştir.</p></article>
      <article><b>03</b><h2>İki kontrol, tek ses</h2><p>Sağ elin perdeyi, sol elin ses seviyesini birbirinden bağımsız yönetir.</p></article>
    </section>
    <section className="open-source"><span>ÜCRETSİZ · REKLAMSIZ · AÇIK KAYNAK</span><h2>Müzik yapmak için<br/>yalnızca <em>ellerin</em> yeterli.</h2><p>AirTheremin, MediaPipe ve Web Audio API ile tamamen tarayıcında çalışır. Hesap, indirme veya ücretli servis gerekmez.</p></section>
    <footer><span>AirTheremin — ellerinle ses üret.</span><span>MIT Lisansı · 2026</span></footer>
  </main>;
}
