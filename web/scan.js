/* Guided face capture and photo import. Everything stays on the device. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const STEPS = [
    { id: 'front', title: 'Look straight ahead', arrow: '', yaw: y => Math.abs(y) < 9 },
    { id: 'left', title: 'Turn your head a little to your left', arrow: '←', yaw: y => y > 15 && y < 38 },
    { id: 'right', title: 'Now a little to your right', arrow: '→', yaw: y => y < -15 && y > -38 }
  ];
  const HOLD = 900; // ms of good framing before the shutter fires

  /* Head angles in degrees from MediaPipe's column-major 4x4 matrix. Positive yaw: the subject turned to their left. */
  function angles(m) {
    const deg = 180 / Math.PI;
    return { yaw: Math.atan2(m[8], m[10]) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, -m[9]))) * deg, roll: Math.atan2(m[1], m[5]) * deg };
  }

  /* Returns the checks for one video frame, in the order the user should fix them. */
  function assess(result, canvas, ctx, step, previous) {
    const faces = result.faceLandmarks;
    const check = (label, ok, hint) => ({ label, ok, hint });
    if (faces.length !== 1) {
      return { checks: [check('One face', false, faces.length ? 'Only one person in the frame' : 'Put your face inside the oval')] };
    }
    const lm = faces[0], xs = lm.map(p => p.x), ys = lm.map(p => p.y);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const height = box.y1 - box.y0, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const px = Math.max(0, box.x0 * canvas.width | 0), py = Math.max(0, box.y0 * canvas.height | 0);
    const w = Math.max(2, (box.x1 - box.x0) * canvas.width | 0), h = Math.max(2, height * canvas.height | 0);
    const data = ctx.getImageData(px, py, w, h).data;
    let left = 0, right = 0, nl = 0, nr = 0;
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) {
      const o = 4 * (y * w + x), l = 0.299 * data[o] + 0.587 * data[o+1] + 0.114 * data[o+2];
      if (x < w / 2) { left += l; nl++; } else { right += l; nr++; }
    }
    left /= nl || 1; right /= nr || 1;
    const light = (left + right) / 2, a = angles(result.facialTransformationMatrixes[0].data);
    const shapes = Object.fromEntries((result.faceBlendshapes[0]?.categories || []).map(c => [c.categoryName, c.score]));
    const moved = previous ? Math.hypot(lm[1].x - previous[1].x, lm[1].y - previous[1].y) : 1;
    const checks = [
      check('Distance', height > 0.38 && height < 0.82, height <= 0.38 ? 'Come closer' : 'Move back a little'),
      check('Centred', Math.abs(cx - 0.5) < 0.12 && Math.abs(cy - 0.5) < 0.14, 'Centre your face in the oval'),
      check('Light', light > 65 && light < 215 && Math.min(left, right) / Math.max(left, right) > 0.62,
        light <= 65 ? 'Find more light' : light >= 215 ? 'Too bright' : 'Light your face evenly'),
      check('Angle', step.yaw(a.yaw) && Math.abs(a.pitch) < 16 && Math.abs(a.roll) < 12,
        !step.yaw(a.yaw) ? step.title : Math.abs(a.roll) >= 12 ? 'Keep your head upright' : 'Hold the camera at eye level'),
      check('Neutral', (shapes.jawOpen || 0) < 0.2 && ((shapes.mouthSmileLeft || 0) + (shapes.mouthSmileRight || 0)) / 2 < 0.35 &&
        (shapes.eyeBlinkLeft || 0) < 0.55 && (shapes.eyeBlinkRight || 0) < 0.55, 'Relax: mouth closed, eyes open'),
      check('Still', moved < 0.012, 'Hold still')
    ];
    return { checks, landmarks: lm, angles: a };
  }

  const toView = (canvas, landmarks) => ({ width: canvas.width, height: canvas.height, landmarks,
    image: canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height) });

  /* Opens the camera dialog. Resolves with the captured views, or null if cancelled. */
  async function capture() {
    const dlg = $('#scan'), video = $('video', dlg), title = $('#scanTitle'), hint = $('#scanHint');
    const list = $('#scanChecks'), ring = $('#scanRing'), shutter = $('#shutter');
    let stream, stopped = false, views = [], step = 0, since = 0, previous = null, latest = null;
    title.textContent = 'Starting the camera…'; hint.textContent = ''; list.innerHTML = ''; ring.style.strokeDashoffset = 100;
    shutter.disabled = true;
    dlg.showModal();
    const done = new Promise(resolve => {
      const finish = value => {
        if (stopped) return;
        stopped = true; stream?.getTracks().forEach(t => t.stop()); video.srcObject = null;
        if (dlg.open) dlg.close();
        resolve(value);
      };
      dlg.onclose = () => finish(null);
      $('#scanCancel').onclick = () => finish(null);
      (async () => {
        let tracker;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
          if (stopped) return stream.getTracks().forEach(t => t.stop());
          video.srcObject = stream; await video.play();
          title.textContent = 'Loading face tracking…';
          tracker = await window.FaceTracker();
        } catch (e) {
          console.error(e);
          title.textContent = stream ? 'Face tracking could not start' : 'No camera access';
          hint.textContent = stream ? 'Update your browser or WebView, then try again.' : 'Allow the camera, or close this and use “Import photos”.';
          return;
        }
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
        const take = () => {
          if (!latest) return;
          views.push(toView(canvas, latest));
          step++; since = 0; previous = null; latest = null; shutter.disabled = true;
          dlg.classList.add('flash'); setTimeout(() => dlg.classList.remove('flash'), 250);
          navigator.vibrate?.(60);
          if (step === STEPS.length) finish(views);
        };
        shutter.onclick = take;
        let pause = 0;
        const tick = () => {
          if (stopped) return;
          const s = STEPS[step];
          title.textContent = `${step + 1}/${STEPS.length}  ${s.arrow} ${s.title}`;
          if (video.videoWidth) {
            const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = video.videoWidth * k; canvas.height = video.videoHeight * k;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const r = assess(tracker.detect(canvas), canvas, ctx, s, previous);
            previous = r.landmarks || null; latest = r.landmarks || null; shutter.disabled = !latest;
            const bad = r.checks.find(c => !c.ok);
            list.innerHTML = r.checks.map(c => `<li class="${c.ok ? 'ok' : ''}">${c.label}</li>`).join('');
            hint.textContent = bad ? bad.hint : 'Perfect, hold it…';
            const now = performance.now();
            if (bad || now < pause) since = 0; else since ||= now;
            const progress = since ? Math.min(1, (now - since) / HOLD) : 0;
            ring.style.strokeDashoffset = 100 - 100 * progress;
            if (progress >= 1) { take(); pause = now + 900; }
          }
          if (!stopped) setTimeout(tick, 90);
        };
        tick();
      })();
    });
    return done;
  }

  /* Imported photos: keeps those with exactly one face, front-most first. */
  async function fromFiles(files) {
    const tracker = await window.FaceTracker(), found = [], skipped = [];
    for (const file of [...files].slice(0, 6)) {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width * k; canvas.height = bmp.height * k;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const r = tracker.detect(canvas);
        if (r.faceLandmarks.length !== 1) { skipped.push(file.name); continue; }
        const a = angles(r.facialTransformationMatrixes[0].data);
        found.push({ view: toView(canvas, r.faceLandmarks[0]), yaw: Math.abs(a.yaw) });
      } catch (e) { console.error(e); skipped.push(file.name); }
    }
    found.sort((a, b) => a.yaw - b.yaw);
    return { views: found.map(f => f.view), skipped, frontYaw: found[0]?.yaw };
  }

  /* Saved faces live in IndexedDB; if it is unavailable they last for this session. */
  const memory = new Map();
  const db = () => new Promise((ok, ko) => {
    const r = indexedDB.open('facebuild3r', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('faces', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  async function store(mode, fn) {
    const d = await db();
    return new Promise((ok, ko) => {
      const t = d.transaction('faces', mode), req = fn(t.objectStore('faces'));
      t.oncomplete = () => ok(req.result); t.onerror = t.onabort = () => ko(t.error);
    });
  }
  const faces = {
    async all() { try { return await store('readonly', s => s.getAll()); } catch { return [...memory.values()]; } },
    async put(f) { memory.set(f.id, f); try { await store('readwrite', s => s.put(f)); return true; } catch { return false; } },
    async remove(id) { memory.delete(id); try { await store('readwrite', s => s.delete(id)); } catch {} }
  };

  window.FaceScan = { capture, fromFiles, faces, assess, angles, STEPS };
})();
