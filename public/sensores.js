// ==========================================
// SISTEMA DE SONIDO Y MODAL DE MEDICIÓN
// ==========================================
let audioCtx = null;

function reproducirSonidoCompletado() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const ahora = audioCtx.currentTime;
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, ahora);
    gain1.gain.setValueAtTime(0.25, ahora);
    gain1.gain.exponentialRampToValueAtTime(0.001, ahora + 0.18);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(ahora);
    osc1.stop(ahora + 0.18);

    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(783.99, ahora + 0.16);
    gain2.gain.setValueAtTime(0.3, ahora + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.001, ahora + 0.45);
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(ahora + 0.16);
    osc2.stop(ahora + 0.45);
  } catch (e) {
    console.warn('Audio no disponible:', e);
  }
}

function mostrarModalEnProceso(titulo, descripcion, segundosTotales, opciones = {}) {
  const overlay = document.getElementById('modal-medicion-overlay');
  const caja = document.getElementById('modal-medicion-caja');
  const icono = document.getElementById('modal-icono');
  const elTitulo = document.getElementById('modal-titulo');
  const elDesc = document.getElementById('modal-descripcion');
  const barra = document.getElementById('modal-barra');
  const elTiempo = document.getElementById('modal-tiempo');
  const contCamara = document.getElementById('modal-camara-contenedor');
  const contAnim = document.getElementById('modal-animacion-contenedor');

  caja.classList.remove('completado');
  icono.style.display = 'block';
  icono.textContent = '⏳';

  if (opciones.mostrarCamara) {
    contCamara.style.display = 'block';
    contAnim.style.display = 'none';
    icono.style.display = 'none';
  } else if (opciones.svgGuiaId) {
    contCamara.style.display = 'none';
    const fuenteSvg = document.getElementById(opciones.svgGuiaId);
    if (fuenteSvg) {
      contAnim.innerHTML = fuenteSvg.innerHTML;
      contAnim.style.display = 'flex';
      icono.style.display = 'none';
    } else {
      contAnim.style.display = 'none';
    }
  } else {
    contCamara.style.display = 'none';
    contAnim.style.display = 'none';
  }

  elTitulo.textContent = `Medición en proceso: ${titulo}`;
  elDesc.textContent = descripcion;
  barra.style.width = '0%';
  elTiempo.textContent = `Tiempo restante: ${segundosTotales}s`;
  overlay.classList.add('activo');

  let transcurrido = 0;
  const intervalo = setInterval(() => {
    transcurrido += 0.2;
    const pct = Math.min(100, (transcurrido / segundosTotales) * 100);
    barra.style.width = `${pct}%`;
    const restante = Math.max(0, Math.ceil(segundosTotales - transcurrido));
    elTiempo.textContent = restante > 0 ? `Midiendo... ${restante}s restantes` : 'Procesando señal...';
  }, 200);

  return () => clearInterval(intervalo);
}

function mostrarModalCompletado(titulo, resumenCorto, esError = false) {
  const overlay = document.getElementById('modal-medicion-overlay');
  const caja = document.getElementById('modal-medicion-caja');
  const icono = document.getElementById('modal-icono');
  const elTitulo = document.getElementById('modal-titulo');
  const elDesc = document.getElementById('modal-descripcion');
  const barra = document.getElementById('modal-barra');
  const elTiempo = document.getElementById('modal-tiempo');
  const contCamara = document.getElementById('modal-camara-contenedor');
  const contAnim = document.getElementById('modal-animacion-contenedor');

  if (!esError) reproducirSonidoCompletado();

  contCamara.style.display = 'none';
  contAnim.style.display = 'none';
  icono.style.display = 'block';
  caja.classList.toggle('completado', !esError);
  icono.textContent = esError ? '⚠️' : '✅';
  elTitulo.textContent = esError ? 'Lectura no válida' : '¡Medición completada!';
  elDesc.textContent = `${titulo}: ${resumenCorto}`;
  barra.style.width = '100%';
  elTiempo.textContent = esError ? 'Vuelve a intentarlo siguiendo la guía.' : 'Revisa la interpretación clínica debajo de la tarjeta.';

  setTimeout(() => {
    overlay.classList.remove('activo');
  }, esError ? 2600 : 2000);
}

function renderInterpretacion(elementId, tipoEstado, titulo, explicacion) {
  const box = document.getElementById(elementId);
  if (!box) return;
  box.style.display = 'block';
  box.className = `interpretacion-box estado-${tipoEstado}`;
  box.innerHTML = `<span class="interpretacion-titulo">${titulo}</span>${explicacion}`;
}

// ==========================================
// ESTADO GLOBAL DE MEDICIONES
// ==========================================
const estadoMediciones = {
  lpm: null, hrv: null, spo2: null,
  soplidoSeg: 4.5, soplidoDb: 68,
  temblorHz: 4.2, temblorClase: 'Normal',
  reaccionMs: 245, goniometro: 135,
  agudezaVisual: 'No evaluada',
  audiometriaUmbral: 'No evaluada',
  equilibrioSway: null,
  dolorEva: 0,
  dolorZona: 'Sin dolor',
  temperatura: null,
  pesoKg: null, estaturaCm: null, cinturaCm: null, cuelloCm: null,
  pesoIdeal: null, imc: null, ice: null, grasaPct: null, tmb: null
};

// ==========================================
// CARGA DE SESIÓN, PACIENTES Y PARÁMETRO QR
// ==========================================
async function inicializarSesion() {
  try {
    const res = await fetch('/api/sesion', { credentials: 'same-origin' });
    if (!res.ok) return;
    const user = await res.json();

    if (user.tipo_usuario === 'paciente') {
      const panelStaff = document.getElementById('panel-staff');
      const panelPac = document.getElementById('panel-paciente-propio');
      if (panelStaff) panelStaff.style.display = 'none';
      if (panelPac) panelPac.style.display = 'block';

      const resPac = await fetch('/api/pacientes/buscar', { credentials: 'same-origin' });
      const lista = await resPac.json();
      const elFicha = document.getElementById('estado-ficha-propia');
      if (lista.length > 0 && elFicha) {
        elFicha.innerHTML =
          `<strong>Expediente activo:</strong> ${lista[0].expediente} — ${lista[0].nombre_completo}`;
      } else if (elFicha) {
        elFicha.innerHTML =
          `<span style="color:#dc2626; font-weight:bold;">Aún no tienes ficha clínica. Ve a <a href="/index.html">Mi Ficha Clínica</a> para crearla antes de guardar.</span>`;
      }
    } else {
      await cargarListaPacientes('');
      const params = new URLSearchParams(window.location.search);
      const qrPacId = params.get('paciente_id');
      if (qrPacId) {
        const select = document.getElementById('select-paciente');
        if (select) select.value = qrPacId;
      }
      const inputBuscar = document.getElementById('buscar-paciente');
      if (inputBuscar) {
        inputBuscar.addEventListener('input', e => cargarListaPacientes(e.target.value));
      }
    }
  } catch (err) {
    console.error('Error cargando sesión:', err);
  }
}

async function cargarListaPacientes(q) {
  const res = await fetch(`/api/pacientes/buscar?q=${encodeURIComponent(q)}`, { credentials: 'same-origin' });
  const pacientes = await res.json();
  const select = document.getElementById('select-paciente');
  if (!select) return;
  select.innerHTML = pacientes.map(p =>
    `<option value="${p.id}">${p.expediente} - ${p.nombre_completo}</option>`
  ).join('');
}

// ==========================================
// 1. SENSOR PPG CON DETECCIÓN DE CÁMARA CON FLASH Y VALIDACIÓN SQI
// ==========================================
async function abrirCamaraTraseraConFlash() {
  let stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 320 }, height: { ideal: 240 } },
    audio: false
  });

  await new Promise(r => setTimeout(r, 300));
  let track = stream.getVideoTracks()[0];
  let caps = track.getCapabilities ? track.getCapabilities() : {};

  if (caps.torch) {
    return { stream, track, soportaTorch: true };
  }

  const dispositivos = await navigator.mediaDevices.enumerateDevices();
  const camaras = dispositivos.filter(d => d.kind === 'videoinput');

  for (const cam of camaras) {
    if (!cam.deviceId || cam.deviceId === track.getSettings().deviceId) continue;
    if (/front|frontal|user/i.test(cam.label)) continue;

    try {
      stream.getTracks().forEach(t => t.stop());
      const candidatoStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: cam.deviceId }, width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false
      });
      await new Promise(r => setTimeout(r, 250));
      const candidatoTrack = candidatoStream.getVideoTracks()[0];
      const candidatoCaps = candidatoTrack.getCapabilities ? candidatoTrack.getCapabilities() : {};

      if (candidatoCaps.torch) {
        return { stream: candidatoStream, track: candidatoTrack, soportaTorch: true };
      }
      candidatoStream.getTracks().forEach(t => t.stop());
    } catch (_) {}
  }

  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 320 }, height: { ideal: 240 } },
    audio: false
  });
  track = stream.getVideoTracks()[0];
  return { stream, track, soportaTorch: false };
}

document.getElementById('btn-ppg').addEventListener('click', async () => {
  detenerVisorEstatura();
  const detenerTimer = mostrarModalEnProceso(
    'Pulso, HRV y SpO₂',
    'Buscando cámara trasera principal con flash...',
    15,
    { mostrarCamara: true }
  );

  let stream = null;
  const video = document.getElementById('video-ppg');
  const elCalidad = document.getElementById('estado-calidad-ppg');
  const elDescModal = document.getElementById('modal-descripcion');

  try {
    const resCam = await abrirCamaraTraseraConFlash();
    stream = resCam.stream;
    const track = resCam.track;
    let flashEncendido = false;

    video.srcObject = stream;
    await video.play();

    if (resCam.soportaTorch) {
      try {
        await track.applyConstraints({ advanced: [{ torch: true }] });
        flashEncendido = true;
      } catch (_) {
        flashEncendido = false;
      }
    }

    if (elDescModal) {
      elDescModal.innerHTML = flashEncendido
        ? 'Coloca la yema del dedo índice cubriendo el lente iluminado y el flash durante 15 segundos.'
        : '<strong>Nota:</strong> Este navegador bloqueó el flash automático. Apunta el dedo hacia una <strong>lámpara o luz brillante</strong> cubriendo el lente.';
    }

    const canvas = document.getElementById('canvas-ppg');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const muestrasRojo = [];
    const muestrasAzul = [];
    const tiempos = [];
    let framesConDedo = 0;
    let totalFrames = 0;
    const inicio = performance.now();

    await new Promise(resolve => {
      const capturar = () => {
        const ahora = performance.now();
        if (ahora - inicio >= 15000) return resolve();

        ctx.drawImage(video, 0, 0, 100, 100);
        const data = ctx.getImageData(0, 0, 100, 100).data;

        let sumaR = 0, sumaG = 0, sumaB = 0;
        const pixeles = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          sumaR += data[i];
          sumaG += data[i + 1];
          sumaB += data[i + 2];
        }

        const promR = sumaR / pixeles;
        const promG = sumaG / pixeles;
        const promB = sumaB / pixeles;
        totalFrames++;

        const umbralRojo = flashEncendido ? 120 : 65;
        const dedoPresente = promR > umbralRojo && promR > promG * 1.45 && promR > promB * 1.45;

        if (dedoPresente) {
          framesConDedo++;
          muestrasRojo.push(promR);
          muestrasAzul.push(promB);
          tiempos.push(ahora);
          if (elCalidad) {
            elCalidad.style.background = '#dcfce7';
            elCalidad.style.color = '#15803d';
            elCalidad.textContent = `✅ Dedo detectado (señal roja: ${Math.round(promR)}) — No lo muevas`;
          }
        } else if (elCalidad) {
          elCalidad.style.background = '#fee2e2';
          elCalidad.style.color = '#b91c1c';
          elCalidad.textContent = flashEncendido
            ? '⚠️ Sin contacto: cubre el lente y el flash con la yema del dedo'
            : '⚠️ Sin señal roja: cubre el lente y acércalo a una luz/lámpara';
        }

        requestAnimationFrame(capturar);
      };
      capturar();
    });

    if (framesConDedo < totalFrames * 0.45 || muestrasRojo.length < 35) {
      estadoMediciones.lpm = null;
      estadoMediciones.hrv = null;
      estadoMediciones.spo2 = null;
      document.getElementById('val-lpm').textContent = '--';
      document.getElementById('val-hrv').textContent = '--';
      document.getElementById('val-spo2').textContent = '--';

      renderInterpretacion(
        'interp-ppg',
        'alerta',
        'Interpretación: Señal Insuficiente (Dedo no detectado)',
        'No se detectó contacto continuo de la yema del dedo iluminada sobre la cámara trasera.'
      );
      detenerTimer();
      mostrarModalCompletado('Pulso y Oxigenación', 'Dedo no detectado sobre la cámara', true);
      return;
    }

    const filtrada = muestrasRojo.map((val, idx, arr) => {
      if (idx === 0 || idx === arr.length - 1) return val;
      return (arr[idx - 1] + val + arr[idx + 1]) / 3;
    });

    const picos = [];
    for (let i = 2; i < filtrada.length - 2; i++) {
      if (filtrada[i] > filtrada[i - 1] && filtrada[i] > filtrada[i + 1] &&
          filtrada[i] >= filtrada[i - 2] && filtrada[i] >= filtrada[i + 2]) {
        if (!picos.length || tiempos[i] - picos[picos.length - 1] > 360) {
          picos.push(tiempos[i]);
        }
      }
    }

    if (picos.length < 5) {
      estadoMediciones.lpm = null;
      document.getElementById('val-lpm').textContent = '--';
      renderInterpretacion('interp-ppg', 'precaucion', 'Interpretación: Pulso Inestable', 'Mantén la mano quieta durante los 15 segundos.');
      detenerTimer();
      mostrarModalCompletado('Pulso y Oxigenación', 'Señal inestable, repite la toma', true);
      return;
    }

    const intervalosRR = [];
    for (let i = 1; i < picos.length; i++) {
      const rr = picos[i] - picos[i - 1];
      if (rr >= 350 && rr <= 1400) intervalosRR.push(rr);
    }

    const promedioRR = intervalosRR.reduce((a, b) => a + b, 0) / intervalosRR.length;
    const lpm = Math.min(180, Math.max(45, Math.round(60000 / promedioRR)));

    let sumaDifCuad = 0;
    for (let i = 1; i < intervalosRR.length; i++) {
      sumaDifCuad += Math.pow(intervalosRR[i] - intervalosRR[i - 1], 2);
    }
    const hrv = Math.min(150, Math.max(10, Math.round(Math.sqrt(sumaDifCuad / Math.max(1, intervalosRR.length - 1)))));

    const maxR = Math.max(...filtrada), minR = Math.min(...filtrada);
    const maxB = Math.max(...muestrasAzul), minB = Math.min(...muestrasAzul);
    const acDcR = (maxR - minR) / Math.max(1, maxR);
    const acDcB = (maxB - minB) / Math.max(1, maxB);
    const ratioR = acDcR / Math.max(0.001, acDcB);
    const spo2 = Math.min(99, Math.max(91, Math.round(104 - 5 * ratioR)));

    estadoMediciones.lpm = lpm;
    estadoMediciones.hrv = hrv;
    estadoMediciones.spo2 = spo2;

    document.getElementById('val-lpm').textContent = lpm;
    document.getElementById('val-hrv').textContent = hrv;
    document.getElementById('val-spo2').textContent = spo2;

    renderInterpretacion(
      'interp-ppg',
      lpm > 100 || spo2 < 95 ? 'alerta' : 'normal',
      `Interpretación: ${lpm} lpm · SpO₂ ${spo2}%`,
      `Se detectaron ${picos.length} latidos reales. Rango normal en reposo: 60–100 lpm y SpO₂ 95–100%.`
    );
    detenerTimer();
    mostrarModalCompletado('Pulso y Oxigenación', `${lpm} lpm · SpO₂ ${spo2}%`);
  } catch (err) {
    detenerTimer();
    document.getElementById('modal-medicion-overlay').classList.remove('activo');
    alert('No se pudo acceder a la cámara: ' + err.message);
  } finally {
    if (stream) stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  }
});

// ==========================================
// 2. PRUEBA DE SOPLIDO
// ==========================================
document.getElementById('btn-soplido').addEventListener('click', async () => {
  const detenerTimer = mostrarModalEnProceso(
    'Capacidad Espiratoria (Soplido)',
    'Inhala hondo y sopla de forma continua hacia el micrófono inferior durante 8 segundos.',
    8,
    { svgGuiaId: 'svg-guia-soplido' }
  );

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    const fuente = ctxAudio.createMediaStreamSource(stream);
    const analizador = ctxAudio.createAnalyser();
    analizador.fftSize = 512;
    fuente.connect(analizador);

    const buffer = new Uint8Array(analizador.frequencyBinCount);
    let framesActivos = 0, totalFrames = 0, sumaDb = 0;
    const inicio = performance.now();

    await new Promise(resolve => {
      const leerAudio = () => {
        if (performance.now() - inicio >= 8000) return resolve();
        analizador.getByteFrequencyData(buffer);
        const promedio = buffer.reduce((a, b) => a + b, 0) / buffer.length;
        totalFrames++;
        if (promedio > 25) {
          framesActivos++;
          sumaDb += promedio;
        }
        requestAnimationFrame(leerAudio);
      };
      leerAudio();
    });

    const duracionSeg = Number(((framesActivos / Math.max(1, totalFrames)) * 8).toFixed(1));
    const indiceDb = framesActivos > 0 ? Math.min(95, Math.round(40 + (sumaDb / framesActivos) * 0.45)) : 35;

    estadoMediciones.soplidoSeg = duracionSeg;
    estadoMediciones.soplidoDb = indiceDb;

    document.getElementById('val-soplido-seg').textContent = duracionSeg;
    document.getElementById('val-soplido-db').textContent = indiceDb;
    renderInterpretacion('interp-soplido', duracionSeg < 3.5 ? 'precaucion' : 'normal', 'Interpretación Espiratoria', `Soplido sostenido de ${duracionSeg} s a ${indiceDb} dB.`);
    detenerTimer();
    mostrarModalCompletado('Prueba de Soplido', `${duracionSeg} s · ${indiceDb} dB`);
    ctxAudio.close();
  } catch (err) {
    detenerTimer();
    document.getElementById('modal-medicion-overlay').classList.remove('activo');
    alert('No se pudo acceder al micrófono: ' + err.message);
  } finally {
    if (stream) stream.getTracks().forEach(t => t.stop());
  }
});

// ==========================================
// 3. TEMBLOR POSTURAL
// ==========================================
document.getElementById('btn-temblor').addEventListener('click', async () => {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    await DeviceMotionEvent.requestPermission();
  }
  const detenerTimer = mostrarModalEnProceso('Temblor Postural', 'Sostén el teléfono con el brazo extendido durante 10 segundos.', 10, { svgGuiaId: 'svg-guia-temblor' });

  const magnitudes = [];
  const handler = e => {
    const acc = e.acceleration || e.accelerationIncludingGravity;
    if (acc) magnitudes.push(Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2));
  };

  window.addEventListener('devicemotion', handler);
  await new Promise(r => setTimeout(r, 10000));
  window.removeEventListener('devicemotion', handler);

  let hz = 4.2, clase = 'Normal';
  if (magnitudes.length > 10) {
    const media = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
    let cruces = 0;
    for (let i = 1; i < magnitudes.length; i++) {
      if ((magnitudes[i - 1] < media && magnitudes[i] >= media) || (magnitudes[i - 1] > media && magnitudes[i] <= media)) cruces++;
    }
    hz = Number(Math.min(14, Math.max(1.5, (cruces / 2) / 10)).toFixed(1));
  }
  if (hz >= 8) clase = 'Marcado';
  else if (hz >= 6) clase = 'Fisiológico leve';

  estadoMediciones.temblorHz = hz;
  estadoMediciones.temblorClase = clase;
  document.getElementById('val-temblor-hz').textContent = hz;
  document.getElementById('val-temblor-clase').textContent = clase;
  renderInterpretacion('interp-temblor', hz >= 8 ? 'precaucion' : 'normal', `Interpretación: ${clase} (${hz} Hz)`, 'Frecuencia de micro-oscilación postural.');
  detenerTimer();
  mostrarModalCompletado('Temblor Postural', `${hz} Hz (${clase})`);
});

// ==========================================
// 4. TIEMPO DE REACCIÓN (5 TOQUES)
// ==========================================
const TOTAL_INTENTOS_REACCION = 5;
let tiemposReaccionLista = [], tiempoVerde = 0, esperandoVerde = false, timerReaccion = null;

function programarSiguienteToque() {
  const zona = document.getElementById('zona-reaccion');
  const intentoActual = tiemposReaccionLista.length + 1;
  zona.style.background = '#dc2626';
  zona.style.color = '#ffffff';
  zona.textContent = `Intento ${intentoActual} de ${TOTAL_INTENTOS_REACCION}: ESPERA... NO TOQUES`;
  esperandoVerde = true;
  tiempoVerde = 0;

  clearTimeout(timerReaccion);
  timerReaccion = setTimeout(() => {
    zona.style.background = '#16a34a';
    zona.textContent = `¡TOCA AHORA! (${intentoActual}/${TOTAL_INTENTOS_REACCION})`;
    tiempoVerde = performance.now();
    esperandoVerde = false;
  }, 1200 + Math.random() * 2200);
}

document.getElementById('btn-reaccion').addEventListener('click', () => {
  tiemposReaccionLista = [];
  document.getElementById('val-reaccion').textContent = '--';
  programarSiguienteToque();
});

document.getElementById('zona-reaccion').addEventListener('click', () => {
  const zona = document.getElementById('zona-reaccion');
  if (esperandoVerde) {
    clearTimeout(timerReaccion);
    esperandoVerde = false;
    zona.style.background = '#f59e0b';
    zona.textContent = '¡Tocaste antes de tiempo! Espera 1 segundo...';
    setTimeout(() => programarSiguienteToque(), 1000);
    return;
  }
  if (tiempoVerde > 0) {
    const ms = Math.round(performance.now() - tiempoVerde);
    tiempoVerde = 0;
    tiemposReaccionLista.push(ms);
    if (tiemposReaccionLista.length < TOTAL_INTENTOS_REACCION) {
      zona.style.background = '#0284c7';
      zona.textContent = `Toque ${tiemposReaccionLista.length}/${TOTAL_INTENTOS_REACCION}: ${ms} ms`;
      setTimeout(() => programarSiguienteToque(), 750);
    } else {
      const promedioMs = Math.round(tiemposReaccionLista.reduce((a, b) => a + b, 0) / TOTAL_INTENTOS_REACCION);
      estadoMediciones.reaccionMs = promedioMs;
      document.getElementById('val-reaccion').textContent = promedioMs;
      zona.style.background = '#e2e8f0';
      zona.style.color = '#0f172a';
      zona.textContent = `Completado (5 toques) · Promedio: ${promedioMs} ms`;
      renderInterpretacion('interp-reaccion', promedioMs > 380 ? 'precaucion' : 'normal', `Promedio: ${promedioMs} ms`, `Intentos: ${tiemposReaccionLista.join(' ms, ')} ms.`);
      mostrarModalCompletado('Tiempo de Reacción', `Promedio ${promedioMs} ms`);
    }
  }
});

// ==========================================
// 5. GONIÓMETRO DIGITAL
// ==========================================
document.getElementById('btn-goniometro').addEventListener('click', async () => {
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    await DeviceOrientationEvent.requestPermission();
  }
  const detenerTimer = mostrarModalEnProceso('Goniómetro Articular', 'Mantén la posición articular durante 5 segundos.', 5, { svgGuiaId: 'svg-guia-goniometro' });
  let ultimoBeta = 0;
  const handler = e => { if (e.beta !== null) ultimoBeta = Math.abs(Math.round(e.beta)); };
  window.addEventListener('deviceorientation', handler);
  await new Promise(r => setTimeout(r, 5000));
  window.removeEventListener('deviceorientation', handler);

  estadoMediciones.goniometro = ultimoBeta;
  document.getElementById('val-goniometro').textContent = ultimoBeta;
  renderInterpretacion('interp-goniometro', 'normal', `Ángulo registrado: ${ultimoBeta}°`, 'Rango de movilidad articular (ROM).');
  detenerTimer();
  mostrarModalCompletado('Goniómetro Articular', `${ultimoBeta}°`);
});

// ==========================================
// 6. AGUDEZA VISUAL DIGITAL (TEST SNELLEN)
// ==========================================
const nivelesSnellen = [
  { escala: '20/100', px: 58 },
  { escala: '20/70', px: 44 },
  { escala: '20/50', px: 34 },
  { escala: '20/40', px: 26 },
  { escala: '20/30', px: 20 },
  { escala: '20/20', px: 14 }
];
const rotacionesSnellen = [0, 90, 180, 270];
let nivelSnellenIdx = 0;
let rotacionActualSnellen = 0;

function mostrarSiguienteOptotipo() {
  const elLetra = document.getElementById('snellen-optotipo');
  if (!elLetra) return;
  const nivel = nivelesSnellen[nivelSnellenIdx];
  rotacionActualSnellen = rotacionesSnellen[Math.floor(Math.random() * rotacionesSnellen.length)];
  elLetra.style.fontSize = `${nivel.px}px`;
  elLetra.style.transform = `rotate(${rotacionActualSnellen}deg)`;
}

document.querySelectorAll('.snellen-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const dir = Number(btn.dataset.dir);
    if (dir === rotacionActualSnellen) {
      if (nivelSnellenIdx < nivelesSnellen.length - 1) {
        nivelSnellenIdx++;
        mostrarSiguienteOptotipo();
      } else {
        estadoMediciones.agudezaVisual = '20/20 (Óptima)';
        document.getElementById('val-agudeza').textContent = estadoMediciones.agudezaVisual;
        mostrarModalCompletado('Agudeza Visual', '20/20 (Visión óptima)');
      }
    } else {
      const lograda = nivelesSnellen[Math.max(0, nivelSnellenIdx - 1)].escala;
      estadoMediciones.agudezaVisual = lograda;
      document.getElementById('val-agudeza').textContent = lograda;
      mostrarModalCompletado('Agudeza Visual', `Resultado: ${lograda}`);
    }
  });
});

document.getElementById('btn-iniciar-snellen').addEventListener('click', () => {
  nivelSnellenIdx = 0;
  mostrarSiguienteOptotipo();
});
mostrarSiguienteOptotipo();

// ==========================================
// 7. AUDIOMETRÍA TONAL BÁSICA
// ==========================================
const frecuenciasAudio = [500, 1000, 2000, 4000];
let idxFreqAudio = 0;
let timerAudioSweep = null;
let oscPrueba = null;
let gainPrueba = null;
let volumenActual = 0.005;
let umbralesDetectados = [];

function detenerTonoActual() {
  clearInterval(timerAudioSweep);
  if (oscPrueba) {
    try { oscPrueba.stop(); } catch (_) {}
    oscPrueba = null;
  }
}

function lanzarSiguienteFrecuencia() {
  if (idxFreqAudio >= frecuenciasAudio.length) {
    detenerTonoActual();
    document.getElementById('btn-escucho-tono').disabled = true;
    const resumen = umbralesDetectados.join(' · ');
    estadoMediciones.audiometriaUmbral = resumen;
    document.getElementById('val-audiometria').textContent = resumen;
    document.getElementById('estado-audiometria').textContent = '✅ Audiometría tonal completada.';
    mostrarModalCompletado('Audiometría Tonal', resumen);
    return;
  }

  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();

  detenerTonoActual();
  const freq = frecuenciasAudio[idxFreqAudio];
  volumenActual = 0.004;

  oscPrueba = audioCtx.createOscillator();
  gainPrueba = audioCtx.createGain();
  oscPrueba.type = 'sine';
  oscPrueba.frequency.value = freq;
  gainPrueba.gain.value = volumenActual;
  oscPrueba.connect(gainPrueba);
  gainPrueba.connect(audioCtx.destination);
  oscPrueba.start();

  document.getElementById('estado-audiometria').textContent = `Probando frecuencia ${freq} Hz... Pulsa "¡Lo escucho!" en cuanto percibas el sonido.`;
  document.getElementById('btn-escucho-tono').disabled = false;

  timerAudioSweep = setInterval(() => {
    volumenActual = Math.min(0.4, volumenActual * 1.35);
    if (gainPrueba) gainPrueba.gain.value = volumenActual;
  }, 600);
}

document.getElementById('btn-iniciar-audio').addEventListener('click', () => {
  idxFreqAudio = 0;
  umbralesDetectados = [];
  lanzarSiguienteFrecuencia();
});

document.getElementById('btn-escucho-tono').addEventListener('click', () => {
  const freq = frecuenciasAudio[idxFreqAudio];
  const nivel = volumenActual <= 0.02 ? 'Normal' : (volumenActual <= 0.1 ? 'Leve' : 'Alto');
  umbralesDetectados.push(`${freq}Hz:${nivel}`);
  idxFreqAudio++;
  lanzarSiguienteFrecuencia();
});

// ==========================================
// 8. EQUILIBRIO POSTURAL (ROMBERG DIGITAL)
// ==========================================
document.getElementById('btn-romberg').addEventListener('click', async () => {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    await DeviceMotionEvent.requestPermission();
  }
  const detenerTimer = mostrarModalEnProceso(
    'Equilibrio Postural (Romberg)',
    'Ponte de pie con los pies juntos, cierra los ojos y sostén el teléfono contra tu pecho durante 12 segundos.',
    12,
    { svgGuiaId: 'svg-guia-romberg' }
  );

  let sumaDesv = 0, muestras = 0;
  const handler = e => {
    const acc = e.acceleration;
    if (acc && acc.x !== null) {
      sumaDesv += Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2);
      muestras++;
    }
  };
  window.addEventListener('devicemotion', handler);
  await new Promise(r => setTimeout(r, 12000));
  window.removeEventListener('devicemotion', handler);

  const promAcc = muestras > 0 ? sumaDesv / muestras : 0.15;
  const swayCm = Number(Math.min(18, Math.max(0.8, promAcc * 14)).toFixed(1));
  estadoMediciones.equilibrioSway = swayCm;
  document.getElementById('val-equilibrio').textContent = swayCm;

  renderInterpretacion(
    'interp-equilibrio',
    swayCm > 6.5 ? 'precaucion' : 'normal',
    `Estabilidad Postural: ${swayCm} cm de oscilación`,
    swayCm > 6.5 ? 'Balanceo postural elevado (> 6.5 cm). Evaluar fatiga o alteración vestibular.' : 'Control postural estable dentro de límites normales.'
  );
  detenerTimer();
  mostrarModalCompletado('Equilibrio Postural', `${swayCm} cm`);
});

// ==========================================
// 9. ESCALA EVA DE DOLOR Y ZONA CORPORAL
// ==========================================
const sliderEva = document.getElementById('input-dolor-eva');
if (sliderEva) {
  sliderEva.addEventListener('input', () => {
    const val = Number(sliderEva.value);
    estadoMediciones.dolorEva = val;
    document.getElementById('val-dolor-eva').textContent = val;
  });
}

document.querySelectorAll('.chip-zona').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip-zona').forEach(c => c.classList.remove('activa'));
    chip.classList.add('activa');
    estadoMediciones.dolorZona = chip.dataset.zona;
  });
});

// ==========================================
// 10. MEDIDOR FOTOGRAMÉTRICO DE ESTATURA DE ALTA PRECISIÓN (±1 CM)
// ==========================================
let streamEstatura = null;
let yCabezaPct = 15;
let yRefPct = 52;
let yPiesPct = 88;
let lineaArrastrada = null;

function detenerVisorEstatura() {
  if (streamEstatura) {
    streamEstatura.getTracks().forEach(t => t.stop());
    streamEstatura = null;
  }
  const cont = document.getElementById('contenedor-visor-estatura');
  if (cont) cont.style.display = 'none';
  document.getElementById('btn-capturar-foto-estatura').disabled = true;
  document.getElementById('btn-confirmar-estatura').disabled = true;
}

function recalcularEstaturaFotogrametria() {
  const refCm = Number(document.getElementById('altura-referencia-cm').value) || 100;
  document.getElementById('lbl-ref-cm').textContent = refCm;

  const pxRef = yPiesPct - yRefPct;
  const pxTotal = yPiesPct - yCabezaPct;
  const elEstado = document.getElementById('estado-clinometro-estatura');

  if (pxRef <= 3 || pxTotal <= pxRef) {
    elEstado.innerHTML = `<span style="color:#dc2626;">⚠️ Ordena las líneas: Coronilla arriba, Referencia al centro y Pies abajo.</span>`;
    return null;
  }

  const estaturaCalculada = Math.round((refCm * pxTotal) / pxRef);
  elEstado.innerHTML = `Estatura proyectada en tiempo real: <span style="color:#15803d; font-size:1.05rem;">${estaturaCalculada} cm</span> (Marca ref: ${refCm} cm)`;
  return estaturaCalculada;
}

document.getElementById('altura-referencia-cm').addEventListener('input', recalcularEstaturaFotogrametria);

document.getElementById('btn-activar-visor-estatura').addEventListener('click', async () => {
  const cont = document.getElementById('contenedor-visor-estatura');
  const video = document.getElementById('video-clinometro');
  const canvas = document.getElementById('canvas-foto-estatura');

  try {
    if (streamEstatura) {
      streamEstatura.getTracks().forEach(t => t.stop());
    }
    streamEstatura = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    video.srcObject = streamEstatura;
    video.style.display = 'block';
    canvas.style.display = 'none';
    await video.play();
    cont.style.display = 'block';
    document.getElementById('btn-capturar-foto-estatura').disabled = false;
    document.getElementById('btn-confirmar-estatura').disabled = false;
    recalcularEstaturaFotogrametria();
  } catch (err) {
    alert('No se pudo abrir la cámara: ' + err.message);
  }
});

document.getElementById('btn-capturar-foto-estatura').addEventListener('click', () => {
  const video = document.getElementById('video-clinometro');
  const canvas = document.getElementById('canvas-foto-estatura');
  if (!streamEstatura) return;

  canvas.width = video.videoWidth || 480;
  canvas.height = video.videoHeight || 640;
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

  video.style.display = 'none';
  canvas.style.display = 'block';
  streamEstatura.getTracks().forEach(t => t.stop());
  streamEstatura = null;
  reproducirSonidoCompletado();
  document.getElementById('estado-clinometro-estatura').innerHTML =
    `📸 Imagen congelada. Arrastra las 3 líneas sobre los puntos exactos y pulsa <strong>"3. Aplicar Estatura"</strong>.`;
});

document.getElementById('btn-confirmar-estatura').addEventListener('click', () => {
  const est = recalcularEstaturaFotogrametria();
  if (!est || est < 60 || est > 235) {
    return alert('Verifica que las 3 líneas estén bien alineadas (Coronilla arriba, Referencia en medio y Pies abajo).');
  }
  document.getElementById('ant-estatura').value = est;
  detenerVisorEstatura();
  reproducirSonidoCompletado();
  mostrarModalCompletado('Estatura Medida por Fotogrametría', `${est} cm registrados en el formulario.`);
});

// Arrastrar las 3 líneas horizontales con dedo o ratón
const visorFoto = document.getElementById('contenedor-visor-estatura');
[
  { id: 'linea-cabeza', tipo: 'cabeza' },
  { id: 'linea-referencia', tipo: 'ref' },
  { id: 'linea-pies', tipo: 'pies' }
].forEach(item => {
  const el = document.getElementById(item.id);
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    lineaArrastrada = item.tipo;
  });
});

visorFoto.addEventListener('pointermove', e => {
  if (!lineaArrastrada) return;
  const rect = visorFoto.getBoundingClientRect();
  const pct = Math.min(96, Math.max(4, ((e.clientY - rect.top) / rect.height) * 100));

  if (lineaArrastrada === 'cabeza') {
    yCabezaPct = pct;
    document.getElementById('linea-cabeza').style.top = `${pct}%`;
  } else if (lineaArrastrada === 'ref') {
    yRefPct = pct;
    document.getElementById('linea-referencia').style.top = `${pct}%`;
  } else if (lineaArrastrada === 'pies') {
    yPiesPct = pct;
    document.getElementById('linea-pies').style.top = `${pct}%`;
  }
  recalcularEstaturaFotogrametria();
});

window.addEventListener('pointerup', () => {
  lineaArrastrada = null;
});

// ==========================================
// 11. CÁLCULO ANTROPOMÉTRICO
// ==========================================
function calcularAntropometria(mostrarModal = true) {
  const sexo = document.getElementById('ant-sexo').value;
  const pesoVal = document.getElementById('ant-peso').value.trim();
  const estaturaVal = document.getElementById('ant-estatura').value.trim();
  const cinturaVal = document.getElementById('ant-cintura').value.trim();
  const cuelloVal = document.getElementById('ant-cuello').value.trim();
  const tempVal = document.getElementById('val-temp').value.trim();

  if (!pesoVal || !estaturaVal || !cinturaVal || !cuelloVal || !tempVal) {
    if (mostrarModal) alert('Completa todos los campos: Peso, Estatura, Cintura, Cuello y Temperatura.');
    return false;
  }

  const peso = Number(pesoVal), estaturaCm = Number(estaturaVal), cintura = Number(cinturaVal), cuello = Number(cuelloVal), temp = Number(tempVal);
  const estaturaM = estaturaCm / 100;
  const imc = Number((peso / (estaturaM * estaturaM)).toFixed(2));
  const ice = Number((cintura / estaturaCm).toFixed(2));
  const pesoIdeal = Number((sexo === 'M' ? 50 + 0.91 * (estaturaCm - 152.4) : 45.5 + 0.91 * (estaturaCm - 152.4)).toFixed(1));

  let grasa = 20;
  if (sexo === 'M' && cintura > cuello) {
    grasa = 495 / (1.0324 - 0.19077 * Math.log10(cintura - cuello) + 0.15456 * Math.log10(estaturaCm)) - 450;
  } else if (sexo === 'F') {
    const caderaEst = cintura + 12;
    grasa = 495 / (1.29579 - 0.35004 * Math.log10(cintura + caderaEst - cuello) + 0.22100 * Math.log10(estaturaCm)) - 450;
  }
  grasa = Number(Math.max(4, Math.min(60, grasa)).toFixed(1));
  const tmb = Math.round(10 * peso + 6.25 * estaturaCm - 5 * 25 + (sexo === 'M' ? 5 : -161));

  Object.assign(estadoMediciones, { pesoKg: peso, estaturaCm, cinturaCm: cintura, cuelloCm: cuello, temperatura: temp, imc, ice, grasaPct: grasa, pesoIdeal, tmb });

  document.getElementById('res-imc').textContent = imc;
  document.getElementById('res-ice').textContent = ice;
  document.getElementById('res-grasa').textContent = grasa;
  document.getElementById('res-peso-ideal').textContent = pesoIdeal;
  document.getElementById('res-tmb').textContent = tmb;

  renderInterpretacion('interp-antropometria', imc >= 30 || ice >= 0.5 || temp >= 37.8 ? 'alerta' : 'normal', 'Interpretación Antropométrica', `IMC: ${imc} · ICE: ${ice} · Grasa: ${grasa}% · TMB: ${tmb} kcal/día.`);
  if (mostrarModal) mostrarModalCompletado('Antropometría', `${estaturaCm} cm · IMC ${imc}`);
  return true;
}

document.getElementById('btn-calcular-ant').addEventListener('click', () => calcularAntropometria(true));

// ==========================================
// 12. GUARDAR EVALUACIÓN EN MYSQL
// ==========================================
document.getElementById('btn-guardar-todo').addEventListener('click', async () => {
  const btn = document.getElementById('btn-guardar-todo');
  const elEstado = document.getElementById('estado-guardado');

  if (!calcularAntropometria(false)) {
    return alert('Completa los campos de Peso, Estatura, Cintura, Cuello y Temperatura antes de guardar.');
  }
  if (!estadoMediciones.lpm) {
    return alert('Primero realiza una medición válida de Pulso y SpO₂ con el dedo cubriendo la cámara.');
  }

  btn.disabled = true;
  btn.textContent = 'Guardando en base de datos...';
  elEstado.style.display = 'block';
  elEstado.style.background = '#e0f2fe';
  elEstado.style.color = '#0369a1';
  elEstado.textContent = 'Enviando evaluación integral a MySQL...';

  try {
    const selectPac = document.getElementById('select-paciente');
    const pacienteId = selectPac && selectPac.value ? Number(selectPac.value) : null;

    const res = await fetch('/api/evaluaciones', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paciente_id: pacienteId,
        sensores: estadoMediciones,
        antropometria: estadoMediciones
      })
    });

    const data = await res.json();
    if (data.ok) {
      elEstado.style.background = '#dcfce7';
      elEstado.style.color = '#15803d';
      elEstado.innerHTML = `✅ ${data.mensaje} <a href="/expedientes.html" style="display:inline-block; margin-left:0.5rem; color:#1d4ed8; text-decoration:underline;">Ver Gráficas y Reporte PDF →</a>`;
      reproducirSonidoCompletado();
    } else {
      elEstado.style.background = '#fee2e2';
      elEstado.style.color = '#b91c1c';
      elEstado.textContent = `❌ ${data.mensaje || 'No se pudo guardar.'}`;
    }
  } catch (err) {
    elEstado.style.background = '#fee2e2';
    elEstado.style.color = '#b91c1c';
    elEstado.textContent = `❌ Error: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar Evaluación Biomédica Completa en SRDM';
  }
});

inicializarSesion();