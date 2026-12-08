const formatoTijuana = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Tijuana', dateStyle: 'medium', timeStyle: 'short'
});

async function cargarAnalitica() {
  const res = await fetch('/api/estadisticas');
  if (!res.ok) return;
  const { esPaciente, promedios, riesgoImc, historialVista } = await res.json();

  if (!esPaciente && promedios) {
    document.getElementById('sec-kpis-globales').hidden = false;
    document.getElementById('sec-riesgo-global').hidden = false;

    document.getElementById('kpis-generales').innerHTML = `
      <div class="kpi"><span>Registros Totales</span><strong>${promedios.total_evaluaciones}</strong></div>
      <div class="kpi"><span>Pulso Promedio</span><strong>${promedios.promedio_lpm} lpm</strong></div>
      <div class="kpi"><span>SpO₂ Promedio</span><strong>${promedios.promedio_spo2}%</strong></div>
      <div class="kpi"><span>Temp. Máxima</span><strong>${promedios.temperatura_maxima} °C</strong></div>
    `;

    document.getElementById('tabla-riesgo').innerHTML = riesgoImc.length
      ? riesgoImc.map(r => `<tr><td>${r.expediente}</td><td>${r.nombre_completo}</td><td><b>${r.imc}</b></td><td>${r.grasa_corporal_pct}%</td><td>${r.tmb_kcal}</td></tr>`).join('')
      : '<tr><td colspan="5">Sin registros por encima del promedio todavía.</td></tr>';
  }

  document.getElementById('tabla-vista').innerHTML = historialVista.length
    ? historialVista.map(v => `
      <tr>
        <td><span class="badge">${v.expediente}</span></td>
        <td>${v.nombre_completo}</td>
        <td>${v.frecuencia_cardiaca_lpm} lpm</td>
        <td>${v.spo2_estimada}%</td>
        <td>${v.soplido_duracion_seg} s</td>
        <td>${v.temblor_clasificacion}</td>
        <td>${v.reaccion_ms} ms</td>
        <td>${v.imc}</td>
        <td>${formatoTijuana.format(new Date(v.fecha_evaluacion))}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="9">Aún no hay evaluaciones registradas.</td></tr>';
}

async function cargarDocumentos() {
  const resPac = await fetch('/api/pacientes/buscar');
  if (resPac.ok) {
    const pacs = await resPac.json();
    const sel = document.getElementById('doc-paciente');
    if (sel) sel.innerHTML = pacs.map(p => `<option value="${p.id}">${p.expediente} - ${p.nombre_completo}</option>`).join('');
  }

  const resDocs = await fetch('/api/documentos');
  if (!resDocs.ok) return;
  const docs = await resDocs.json();
  document.getElementById('tabla-docs').innerHTML = docs.length
    ? docs.map(d => `
      <tr>
        <td>${d.expediente}</td>
        <td>${d.nombre_completo}</td>
        <td>${d.nombre_original}</td>
        <td><span class="badge">${d.tipo_archivo}</span></td>
        <td>${formatoTijuana.format(new Date(d.subido_en))}</td>
        <td><a class="btn" href="/api/documentos/descargar/${d.id}">Descargar ${d.tipo_archivo}</a></td>
      </tr>
    `).join('')
    : '<tr><td colspan="6">No hay documentos clínicos adjuntos.</td></tr>';
}

document.addEventListener('DOMContentLoaded', () => {
  cargarAnalitica();
  cargarDocumentos();
});