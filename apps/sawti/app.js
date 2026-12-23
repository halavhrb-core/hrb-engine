"use strict";
const el = id => document.getElementById(id);
const player = el("player"), wave = el("wave"), download = el("download");
const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let original, sourceUrl, processedUrl, edited, busy = false;
let markers = [];
const statusText = text => el("status").textContent = text;
function clock(seconds) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(x => String(x).padStart(2,"0")).join(":");
}
function lock(on) {
  busy = on;
  el("pick").disabled = el("preset").disabled = on;
  el("exportRaw").disabled = el("mark").disabled = el("render").disabled = on || !original;
  for (const name of ["rewind","togglePlay","speed","stamp","transcript"]) el(name).disabled = on || !original;
  el("compare").disabled = on || !processedUrl;
}
function draw(buffer) {
  wave.hidden = false;
  el("placeholder").hidden = true;
  wave.width = 1440;
  wave.height = 270;
  const g = wave.getContext("2d");
  const samples = buffer.getChannelData(0);
  for (let x = 0; x < wave.width; x += 5) {
    const start = Math.floor(samples.length * x / wave.width);
    const stop = Math.floor(samples.length * (x + 5) / wave.width);
    let peak = 0;
    for (let i = start; i < stop; i++) peak = Math.max(peak, Math.abs(samples[i]));
    g.fillStyle = edited ? "#8ef0d5" : "#bca3ff";
    const h = Math.min(128, 1 + peak * 128);
    g.fillRect(x,135-h,3,h*2);
  }
}
wave.onclick = event => {
  if (original) player.currentTime = original.duration * event.offsetX / wave.clientWidth;
};
async function openFile(file) {
  if (!file || busy) return;
  if (!Offline) return statusText("متصفحك لا يدعم معالجة الصوت المحلية.");
  if (file.size > 80 * 1024 * 1024) return statusText("اختر ملفًا أصغر من 80 ميغابايت.");
  lock(true);
  statusText("جارٍ قراءة الملف…");
  try {
    const context = new Offline(1,1,44100);
    const data = await context.decodeAudioData(await file.arrayBuffer());
    if (data.duration > 600 || data.numberOfChannels > 2) {
      statusText("اختر مقطعًا لا يتجاوز عشر دقائق وبقناتين كحد أقصى.");
      return;
    }
    if (el("transcript").value.trim() && !confirm("فتح المقطع يمسح التفريغ الحالي. هل تريد المتابعة؟")) {
      statusText("احتُفظ بالمقطع والتفريغ الحاليين.");
      return;
    }
    player.pause();
    el("transcript").value = "";
    el("saveText").disabled = true;
    el("speed").value = "1";
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (processedUrl) URL.revokeObjectURL(processedUrl);
    original = data;
    sourceUrl = URL.createObjectURL(file);
    player.src = sourceUrl;
    edited = false;
    processedUrl = null;
    download.hidden = true;
    markers = [];
    showMarkers();
    el("track").textContent = file.name;
    el("info").textContent = clock(data.duration);
    el("compare").textContent = "استمع للأصل";
    draw(data);
    statusText("تستمع إلى التسجيل الأصلي.");
  } catch {
    statusText("تعذّرت قراءة الملف. جرّب ملف WAV أو MP3 صالحًا.");
  } finally {lock(false);}
}
// Little-endian interleaved PCM, retaining both channels if present.
function wav(audio) {
  const channels = Array.from({length:audio.numberOfChannels},(_, i) => audio.getChannelData(i));
  const stride = channels.length * 2;
  const bytes = new DataView(new ArrayBuffer(44 + stride * audio.length));
  function label(pos, text) {Array.from(text).forEach((c,i) => bytes.setUint8(pos+i,c.charCodeAt(0)));}
  const uint = (pos, n) => bytes.setUint32(pos,n,true);
  const short = (pos, n) => bytes.setUint16(pos,n,true);
  label(0,"RIFF"); uint(4,bytes.byteLength-8); label(8,"WAVEfmt ");
  uint(16,16); short(20,1); short(22,channels.length); uint(24,audio.sampleRate);
  uint(28,audio.sampleRate * stride); short(32,stride); short(34,16);
  label(36,"data"); uint(40,bytes.byteLength-44);
  let pos = 44;
  for (let i=0; i<audio.length; i++) {
    for (const channel of channels) {
      const v = Math.max(-1,Math.min(1,channel[i]));
      bytes.setInt16(pos,Math.round(v * (v<0 ? 32768 : 32767)),true);
      pos += 2;
    }
  }
  return new Blob([bytes],{type:"audio/wav"});
}
// Export decoded PCM, never a filtered mix or a recording sent to a server.
el("exportRaw").onclick = () => {
  if (!original || busy) return;
  const link = document.createElement("a");
  const url = URL.createObjectURL(wav(original));
  link.href = url;
  link.download = "Sawti-input.wav";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
const descriptions = {
  voice:"يخفّف الترددات المنخفضة ويوازن جهارة الحديث.",
  rumble:"يمرّر الترددات فوق 120 هرتز لتخفيف الدويّ.",
  soft:"يخفّف الترددات العالية فوق 6 كيلوهرتز.",
};
el("preset").onchange = () => {el("hint").textContent = descriptions[el("preset").value];};
function switchTrack(useEdit) {
  const t = player.currentTime;
  player.pause();
  edited = useEdit;
  player.src = edited ? processedUrl : sourceUrl;
  player.currentTime = t;
  el("compare").textContent = edited ? "استمع للأصل" : "استمع للمعالَج";
  statusText(edited ? "النسخة المعالَجة جاهزة للاستماع والتنزيل." : "تستمع إلى التسجيل الأصلي.");
  draw(edited ? rendered : original);
}
let rendered;
el("render").onclick = async () => {
  if (!original || busy) return;
  lock(true);
  player.pause();
  statusText("جارٍ تطبيق المعالجة على التسجيل الأصلي…");
  try {
    const mode = el("preset").value;
    const context = new Offline(original.numberOfChannels,original.length,original.sampleRate);
    const source = context.createBufferSource();
    source.buffer = original;
    const filter = context.createBiquadFilter();
    filter.type = mode === "soft" ? "lowpass" : "highpass";
    filter.frequency.value = mode === "soft" ? 6000 : mode === "voice" ? 80 : 120;
    source.connect(filter);
    if (mode === "voice") {
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.ratio.value = 3;
      filter.connect(compressor);
      compressor.connect(context.destination);
    } else filter.connect(context.destination);
    source.start();
    const output = await context.startRendering();
    const url = URL.createObjectURL(wav(output));
    if (processedUrl) URL.revokeObjectURL(processedUrl);
    processedUrl = url;
    rendered = output;
    download.href = url;
    download.hidden = false;
    switchTrack(true);
  } catch {statusText("تعذّرت المعالجة. جرّب مقطعًا أقصر.");}
  finally {lock(false);}
};
el("compare").onclick = () => switchTrack(!edited);
el("pick").onclick = () => el("file").click();
el("file").onchange = event => {openFile(event.target.files[0]); event.target.value = "";};
el("drop").ondragover = event => {event.preventDefault(); el("drop").classList.add("drag");};
el("drop").ondragleave = () => el("drop").classList.remove("drag");
el("drop").ondrop = event => {
  event.preventDefault();
  el("drop").classList.remove("drag");
  openFile(event.dataTransfer.files[0]);
};
function showMarkers() {
  el("empty").hidden = markers.length > 0;
  el("save").disabled = !markers.length;
  el("markers").replaceChildren();
  markers.forEach((m,i) => {
    const item = document.createElement("li");
    const jump = document.createElement("button"), remove = document.createElement("button");
    jump.className = remove.className = "text";
    jump.textContent = clock(m.time) + " · " + m.label;
    jump.onclick = () => {player.currentTime = m.time;};
    remove.textContent = "حذف";
    remove.setAttribute("aria-label", "حذف علامة " + m.label);
    remove.onclick = () => {markers.splice(i,1); showMarkers();};
    item.append(jump,remove);
    el("markers").append(item);
  });
}
el("marker").onsubmit = event => {
  event.preventDefault();
  if (!original || busy) return;
  const time = player.currentTime;
  const label = el("label").value.trim() || "علامة " + clock(time);
  if (markers.some(m => m.label === label && clock(m.time) === clock(time))) return;
  markers.push({time,label});
  markers.sort((a,b) => a.time-b.time);
  el("label").value = "";
  showMarkers();
};
function saveText(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),30000);
}
el("save").onclick = () => saveText("Sawti-index.txt",markers.map(m => clock(m.time) + "  " + m.label).join("\n"));
const transcript = el("transcript");
transcript.oninput = () => { el("saveText").disabled = !transcript.value.trim(); };
el("saveText").onclick = () => saveText("Sawti-transcript.txt", transcript.value);
el("stamp").onclick = () => {
  const at = transcript.selectionStart;
  transcript.setRangeText("[" + clock(player.currentTime) + "] ",at,at,"end");
  transcript.oninput();
  transcript.focus();
};
el("rewind").onclick = () => { player.currentTime = Math.max(0, player.currentTime - 5); };
el("togglePlay").onclick = async () => {
  if (!player.paused) return player.pause();
  try { await player.play(); }
  catch { statusText("تعذّر التشغيل. جرّب مشغّل التسجيل أعلاه."); }
};
el("speed").onchange = () => { player.playbackRate = Number(el("speed").value); };
player.addEventListener("loadedmetadata", el("speed").onchange);
