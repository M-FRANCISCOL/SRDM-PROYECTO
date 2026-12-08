async function cargarNavegacion() {
  const contenedor = document.getElementById('navbar');
  if (!contenedor) return;

  const res = await fetch('/api/sesion', { credentials: 'same-origin' });
  if (res.redirected || !res.ok) return location.assign('/login');
  const sesion = await res.json();
  window.sesionActual = sesion;

  const rol = String(sesion.tipo_usuario || '').trim();
  let enlaces = [];

  if (rol === 'admin') {
    enlaces = [
      `<a href="/index.html">Panel de Administración</a>`,
      `<a href="/expedientes.html">Auditoría, Documentos y Analítica</a>`
    ];
  } else if (rol === 'medico') {
    enlaces = [
      `<a href="/index.html">Consultorio y Pacientes</a>`,
      `<a href="/evaluacion.html">Recolección Clínica</a>`,
      `<a href="/expedientes.html">Expedientes PDF/Excel y Analítica</a>`
    ];
  } else {
    enlaces = [
      `<a href="/index.html">Mi Ficha Clínica</a>`,
      `<a href="/evaluacion.html">Auto-Recolección</a>`,
      `<a href="/expedientes.html">Mis Estudios y Resultados</a>`
    ];
  }

  contenedor.innerHTML = `
    <div class="marca">SRDM · <span style="font-weight:400;">Sistema de Recolección de Datos Médicos | ${sesion.nombre_usuario} (${rol === 'medico' ? 'Médico' : rol})</span></div>
    <nav>
      ${enlaces.join('')}
      <form action="/logout" method="post" style="margin:0;">
        <button type="submit">Cerrar sesión</button>
      </form>
    </nav>
  `;

  if (rol !== 'paciente') {
    const panelAlta = document.getElementById('panel-alta-paciente');
    if (panelAlta) panelAlta.hidden = false;
    const panelSubida = document.getElementById('panel-subir-doc');
    if (panelSubida) panelSubida.hidden = false;
  }
}

document.addEventListener('DOMContentLoaded', cargarNavegacion);