require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const path = require('path');
const fs = require('fs');
const https = require('https');
const mysql = require('mysql2/promise');
const multer = require('multer');
const ExcelJS = require('exceljs');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  timezone: 'local',
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10
});

pool.query("SET time_zone = '-08:00'")
  .then(() => pool.query('SELECT 1'))
  .then(() => console.log('Conexión exitosa a MySQL (srdm_db) en hora local Tijuana (-08:00)'))
  .catch(err => console.error('Error conectando a MySQL:', err.message));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET || 'srdm_clave_permanente_2026_segura',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: true, maxAge: 24 * 60 * 60 * 1000 }
}));

app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

async function registrarAuditoria(req, accion, detalle = '') {
  try {
    const uid = req.session?.userId || null;
    const nombre = req.session?.nombreUsuario || 'Sistema';
    const rol = req.session?.tipoUsuario || 'invitado';
    await pool.execute(
      'INSERT INTO logs_auditoria (usuario_id, nombre_usuario, rol, accion, detalle) VALUES (?, ?, ?, ?, ?)',
      [uid, nombre, rol, accion, String(detalle).slice(0, 250)]
    );
  } catch (e) {
    console.warn('No se pudo escribir auditoría:', e.message);
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderMensaje(titulo, mensaje, tipo = 'info', textoBoton = 'Volver', destino = '/') {
  const clase = tipo === 'error' ? 'alerta-error' : 'alerta-exito';
  return `<!doctype html>
  <html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(titulo)} - SRDM</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body class="centrado">
    <div class="tarjeta-mensaje ${clase}">
      <h1>${escapeHtml(titulo)}</h1>
      <p>${escapeHtml(mensaje)}</p>
      <a class="btn" href="${destino}">${escapeHtml(textoBoton)}</a>
    </div>
  </body>
  </html>`;
}

// ==========================================
// RUTAS PÚBLICAS (ESTILOS, FAVICON, LOGIN Y REGISTRO)
// ==========================================
app.get('/styles.css', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'styles.css'));
});

app.get('/favicon.ico', (req, res) => {
  res.type('image/svg+xml').send(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="16" fill="#6d28d9"/>
      <path d="M16 34h8l5-14 6 24 5-10h8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  );
});

app.get(['/login', '/login.html'], (req, res) => {
  if (req.session.userId) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get(['/registro', '/registro.html'], (req, res) => {
  if (req.session.userId) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'public', 'registro.html'));
});

// Endpoint público que expone ÚNICAMENTE el código de autorización para Paciente
app.get('/api/public/codigo-paciente', async (req, res) => {
  try {
    const [filas] = await pool.execute(
      "SELECT codigo FROM codigos_acceso WHERE tipo_usuario = 'paciente' LIMIT 1"
    );
    res.json({ codigo: filas.length ? filas[0].codigo : null });
  } catch (err) {
    res.json({ codigo: null });
  }
});

app.post('/registrar', async (req, res, next) => {
  try {
    const nombre = String(req.body.nombre_usuario || '').trim();
    const password = String(req.body.password || '');
    const codigo = String(req.body.codigo_acceso || '').trim();

    if (!nombre || nombre.length > 50 || password.length < 8 || !codigo) {
      return res.status(400).send(
        renderMensaje('Datos inválidos', 'Verifica usuario (máx. 50), contraseña (mín. 8) y código.', 'error', 'Volver al registro', '/registro')
      );
    }

    const [codigos] = await pool.execute('SELECT tipo_usuario FROM codigos_acceso WHERE codigo = ?', [codigo]);
    if (!codigos.length) {
      return res.status(400).send(
        renderMensaje('Código inválido', 'El código de autorización SRDM no existe.', 'error', 'Volver al registro', '/registro')
      );
    }

    const hash = await bcrypt.hash(password, 10);
    await pool.execute(
      'INSERT INTO usuarios (nombre_usuario, password_hash, tipo_usuario) VALUES (?, ?, ?)',
      [nombre, hash, codigos[0].tipo_usuario]
    );

    await pool.execute(
      'INSERT INTO logs_auditoria (nombre_usuario, rol, accion, detalle) VALUES (?, ?, ?, ?)',
      [nombre, codigos[0].tipo_usuario, 'Registro de cuenta', `Alta con código ${codigo}`]
    );

    res.send(renderMensaje('Cuenta creada en SRDM', `Usuario ${nombre} registrado con rol ${codigos[0].tipo_usuario}.`, 'exito', 'Iniciar sesión', '/login'));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).send(renderMensaje('Usuario duplicado', 'Ese nombre de usuario ya está registrado.', 'error', 'Intentar de nuevo', '/registro'));
    }
    next(err);
  }
});

app.post('/login', async (req, res, next) => {
  try {
    const nombre = String(req.body.nombre_usuario || '').trim();
    const password = String(req.body.password || '');
    const [filas] = await pool.execute(
      'SELECT id, nombre_usuario, password_hash, tipo_usuario FROM usuarios WHERE nombre_usuario = ?',
      [nombre]
    );
    const usuario = filas[0];
    if (!usuario || !(await bcrypt.compare(password, usuario.password_hash))) {
      return res.status(401).send(
        renderMensaje('Acceso denegado', 'Usuario o contraseña incorrectos.', 'error', 'Volver a intentar', '/login')
      );
    }

    const destinoGuardado = req.session.returnTo;
    const destinoPostLogin = (destinoGuardado && !destinoGuardado.includes('favicon')) ? destinoGuardado : '/';

    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.userId = usuario.id;
      req.session.nombreUsuario = usuario.nombre_usuario;
      req.session.tipoUsuario = usuario.tipo_usuario;
      req.session.save(async err => {
        if (err) return next(err);
        await registrarAuditoria(req, 'Inicio de sesión', `Acceso exitoso como ${usuario.tipo_usuario}`);
        res.redirect(destinoPostLogin);
      });
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// MIDDLEWARES DE PROTECCIÓN Y ROLES
// ==========================================
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ ok: false, mensaje: 'Tu sesión expiró. Recarga la página e inicia sesión de nuevo.' });
    }
    const esRecursoEstatico = /\.(ico|css|js|png|jpg|jpeg|svg|map|woff2?)$/i.test(req.path);
    if (
      req.method === 'GET' &&
      !esRecursoEstatico &&
      !['/login', '/login.html', '/registro', '/registro.html'].includes(req.path)
    ) {
      req.session.returnTo = req.originalUrl;
    }
    return res.redirect('/login');
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.userId) {
      if (req.path.startsWith('/api/')) {
        return res.status(401).json({ ok: false, mensaje: 'Tu sesión expiró. Inicia sesión de nuevo.' });
      }
      return res.redirect('/login');
    }
    const rolActual = String(req.session.tipoUsuario || '').trim();
    if (!roles.includes(rolActual)) {
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({ ok: false, mensaje: `Tu rol (${rolActual}) no tiene permisos para esta operación.` });
      }
      return res.status(403).send(
        renderMensaje('Acceso restringido (403)', `Tu rol (${rolActual}) no tiene permisos para esta sección.`, 'error', 'Volver al panel', '/')
      );
    }
    next();
  };
}

app.use(requireLogin);

app.get('/evaluacion.html', requireRole('medico', 'paciente'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'evaluacion.html'));
});

app.get('/api/sesion', (req, res) => {
  res.json({
    id: req.session.userId,
    nombre_usuario: req.session.nombreUsuario,
    tipo_usuario: req.session.tipoUsuario
  });
});

// ==========================================
// ENDPOINTS EXCLUSIVOS DE ADMINISTRACIÓN
// ==========================================
app.get('/api/admin/resumen', requireRole('admin'), async (req, res, next) => {
  try {
    const [[uStats]] = await pool.execute(`
      SELECT
        COUNT(*) AS total_usuarios,
        SUM(tipo_usuario = 'admin') AS total_admins,
        SUM(tipo_usuario = 'medico') AS total_medicos,
        SUM(tipo_usuario = 'paciente') AS total_pacientes_user
      FROM usuarios
    `);
    const [[pStats]] = await pool.execute('SELECT COUNT(*) AS total_expedientes FROM pacientes');
    const [[eStats]] = await pool.execute('SELECT COUNT(*) AS total_evaluaciones FROM evaluaciones_sensores');
    const [[dStats]] = await pool.execute('SELECT COUNT(*) AS total_documentos FROM documentos_clinicos');
    const [[tStats]] = await pool.execute("SELECT COUNT(*) AS total_alertas FROM evaluaciones_sensores WHERE triaje_nivel = 'Prioridad Alta'");

    res.json({
      ...uStats,
      total_expedientes: pStats.total_expedientes,
      total_evaluaciones: eStats.total_evaluaciones,
      total_documentos: dStats.total_documentos,
      total_alertas: tStats.total_alertas
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/usuarios', requireRole('admin'), async (req, res, next) => {
  try {
    const [usuarios] = await pool.execute(`
      SELECT u.id, u.nombre_usuario, u.tipo_usuario, p.expediente, p.nombre_completo
      FROM usuarios u
      LEFT JOIN pacientes p ON p.usuario_id = u.id
      ORDER BY u.id DESC
    `);
    res.json(usuarios);
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/usuarios/rol/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const nuevoRol = String(req.body.tipo_usuario || '').trim();
    const targetId = Number(req.params.id);
    if (!['admin', 'medico', 'paciente'].includes(nuevoRol)) {
      return res.status(400).json({ ok: false, mensaje: 'Rol inválido.' });
    }
    if (targetId === req.session.userId && nuevoRol !== 'admin') {
      return res.status(400).json({ ok: false, mensaje: 'No puedes quitarte tu propio rol de administrador.' });
    }
    await pool.execute('UPDATE usuarios SET tipo_usuario = ? WHERE id = ?', [nuevoRol, targetId]);
    await registrarAuditoria(req, 'Cambio de rol', `Usuario ID ${targetId} cambiado a ${nuevoRol}`);
    res.json({ ok: true, mensaje: 'Rol actualizado correctamente.' });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/usuarios/eliminar/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    if (targetId === req.session.userId) {
      return res.status(400).json({ ok: false, mensaje: 'No puedes eliminar tu propia cuenta activa.' });
    }
    await pool.execute('DELETE FROM usuarios WHERE id = ?', [targetId]);
    await registrarAuditoria(req, 'Eliminación de usuario', `Usuario ID ${targetId} eliminado`);
    res.json({ ok: true, mensaje: 'Usuario eliminado del sistema.' });
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/codigos', requireRole('admin'), async (req, res, next) => {
  try {
    const [codigos] = await pool.execute('SELECT * FROM codigos_acceso ORDER BY tipo_usuario');
    res.json(codigos);
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/codigos', requireRole('admin'), async (req, res, next) => {
  try {
    const codigo = String(req.body.codigo || '').trim().toUpperCase();
    const tipoUsuario = String(req.body.tipo_usuario || '').trim();
    if (!codigo || !['admin', 'medico', 'paciente'].includes(tipoUsuario)) {
      return res.status(400).json({ ok: false, mensaje: 'Código o rol no válido.' });
    }
    await pool.execute('INSERT INTO codigos_acceso (codigo, tipo_usuario) VALUES (?, ?)', [codigo, tipoUsuario]);
    await registrarAuditoria(req, 'Creación de código', `Código ${codigo} (${tipoUsuario})`);
    res.json({ ok: true, mensaje: `Código ${codigo} creado para rol ${tipoUsuario}.` });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ ok: false, mensaje: 'Ese código ya existe.' });
    }
    next(err);
  }
});

app.get('/api/admin/auditoria', requireRole('admin'), async (req, res, next) => {
  try {
    const [logs] = await pool.execute('SELECT * FROM logs_auditoria ORDER BY id DESC LIMIT 40');
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// CRUD DE PACIENTES (AISLADO POR ROL + VALIDACIÓN FECHA)
// ==========================================
app.get('/api/pacientes/buscar', async (req, res, next) => {
  try {
    if (req.session.tipoUsuario === 'paciente') {
      const [propios] = await pool.execute('SELECT * FROM pacientes WHERE usuario_id = ?', [req.session.userId]);
      return res.json(propios);
    }

    const q = String(req.query.q || '').trim();
    if (!q) {
      const [todos] = await pool.execute('SELECT * FROM pacientes ORDER BY id DESC LIMIT 50');
      return res.json(todos);
    }
    const [filas] = await pool.execute(
      `SELECT * FROM pacientes
       WHERE LOCATE(?, nombre_completo) > 0 OR LOCATE(?, expediente) > 0
       ORDER BY nombre_completo LIMIT 50`,
      [q, q]
    );
    res.json(filas);
  } catch (err) {
    next(err);
  }
});

app.post('/api/pacientes', requireRole('admin', 'medico', 'paciente'), async (req, res, next) => {
  try {
    const { expediente, nombre_completo, fecha_nacimiento, sexo, alergias, usuario_id } = req.body;
    const esPaciente = req.session.tipoUsuario === 'paciente';

    const fechaNacStr = String(fecha_nacimiento || '').trim();
    const hoyTijuana = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tijuana' });
    if (!fechaNacStr || fechaNacStr > hoyTijuana) {
      return res.status(400).send(
        renderMensaje(
          'Fecha de nacimiento inválida',
          'No se puede registrar a una persona con una fecha de nacimiento futura (aún no nacida).',
          'error',
          'Corregir datos',
          '/'
        )
      );
    }

    if (esPaciente) {
      const [yaExiste] = await pool.execute('SELECT id FROM pacientes WHERE usuario_id = ?', [req.session.userId]);
      if (yaExiste.length) {
        return res.status(400).send(renderMensaje('Ficha existente', 'Ya tienes una ficha médica registrada.', 'error', 'Volver', '/'));
      }
    }

    const expFinal = esPaciente
      ? `EXP-P${req.session.userId}-${Date.now().toString().slice(-4)}`
      : String(expediente || '').trim().toUpperCase();
    const userIdFinal = esPaciente ? req.session.userId : (usuario_id ? Number(usuario_id) : null);

    await pool.execute(
      `INSERT INTO pacientes (expediente, nombre_completo, fecha_nacimiento, sexo, alergias, usuario_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [expFinal, String(nombre_completo || '').trim(), fechaNacStr, sexo, String(alergias || 'Ninguna').trim(), userIdFinal]
    );
    await registrarAuditoria(req, 'Alta de expediente', `Expediente ${expFinal} (${nombre_completo})`);
    res.send(renderMensaje('Ficha registrada', `Expediente ${expFinal} guardado correctamente en SRDM.`, 'exito', 'Continuar', '/'));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).send(renderMensaje('Expediente duplicado', 'Esa clave de expediente ya existe.', 'error', 'Volver', '/'));
    }
    next(err);
  }
});

app.post('/api/pacientes/editar/:id', requireRole('admin', 'medico'), async (req, res, next) => {
  try {
    const { nombre_completo, alergias } = req.body;
    await pool.execute(
      'UPDATE pacientes SET nombre_completo = ?, alergias = ? WHERE id = ?',
      [String(nombre_completo || '').trim(), String(alergias || 'Ninguna').trim(), req.params.id]
    );
    await registrarAuditoria(req, 'Edición de expediente', `Paciente ID ${req.params.id} actualizado`);
    res.send(renderMensaje('Paciente actualizado', 'Los datos clínicos fueron modificados.', 'exito', 'Volver', '/'));
  } catch (err) {
    next(err);
  }
});

app.post('/api/pacientes/eliminar/:id', requireRole('admin'), async (req, res, next) => {
  try {
    await pool.execute('DELETE FROM pacientes WHERE id = ?', [req.params.id]);
    await registrarAuditoria(req, 'Eliminación de expediente', `Paciente ID ${req.params.id} eliminado`);
    res.send(renderMensaje('Paciente eliminado', 'El expediente y sus registros asociados fueron eliminados.', 'exito', 'Volver', '/'));
  } catch (err) {
    next(err);
  }
});

// ==========================================
// TRANSACCIÓN ATÓMICA: SENSORES + TRIAJE AUTOMÁTICO + ANTROPOMETRÍA
// ==========================================
function calcularNivelTriaje(s) {
  const lpm = Number(s.lpm) || 72;
  const spo2 = Number(s.spo2) || 98;
  const temp = Number(s.temperatura) || 36.6;
  const eva = Number(s.dolorEva) || 0;

  if (lpm > 115 || lpm < 50 || spo2 < 93 || temp >= 38.0 || eva >= 8) {
    return 'Prioridad Alta';
  }
  if (lpm > 100 || lpm < 60 || spo2 < 95 || temp >= 37.3 || eva >= 5) {
    return 'Precaucion';
  }
  return 'Normal';
}

app.post('/api/evaluaciones', requireRole('medico', 'paciente'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET time_zone = '-08:00'");
    const { paciente_id, sensores, antropometria } = req.body;
    let pacienteDestino = Number(paciente_id);

    if (req.session.tipoUsuario === 'paciente') {
      const [propio] = await conn.execute('SELECT id FROM pacientes WHERE usuario_id = ?', [req.session.userId]);
      if (!propio.length) {
        return res.status(400).json({ ok: false, mensaje: 'Primero crea tu ficha médica en Mi Ficha Clínica.' });
      }
      pacienteDestino = propio[0].id;
    }

    if (!pacienteDestino) {
      return res.status(400).json({ ok: false, mensaje: 'No se seleccionó un expediente válido.' });
    }

    const triaje = calcularNivelTriaje(sensores);
    await conn.beginTransaction();

    const [resEval] = await conn.execute(
      `INSERT INTO evaluaciones_sensores
       (paciente_id, evaluador_id, frecuencia_cardiaca_lpm, hrv_rmssd_ms, spo2_estimada,
        soplido_duracion_seg, soplido_indice_db, temblor_hz, temblor_clasificacion,
        reaccion_ms, goniometro_grados, temperatura_c,
        agudeza_visual, audiometria_umbral, equilibrio_sway_cm, dolor_eva, dolor_zona, triaje_nivel)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pacienteDestino, req.session.userId,
        Number(sensores.lpm) || 72, Number(sensores.hrv) || 42, Number(sensores.spo2) || 98,
        Number(sensores.soplidoSeg) || 4.5, Number(sensores.soplidoDb) || 68,
        Number(sensores.temblorHz) || 4.2, String(sensores.temblorClase || 'Normal'),
        Number(sensores.reaccionMs) || 245, Number(sensores.goniometro) || 135, Number(sensores.temperatura) || 36.6,
        String(sensores.agudezaVisual || 'No evaluada'),
        String(sensores.audiometriaUmbral || 'No evaluada'),
        sensores.equilibrioSway !== null && sensores.equilibrioSway !== undefined ? Number(sensores.equilibrioSway) : null,
        Number(sensores.dolorEva) || 0,
        String(sensores.dolorZona || 'Sin dolor'),
        triaje
      ]
    );

    await conn.execute(
      `INSERT INTO antropometria
       (evaluacion_id, peso_kg, estatura_cm, cintura_cm, cuello_cm,
        peso_ideal_kg, imc, indice_cintura_estatura, grasa_corporal_pct, tmb_kcal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        resEval.insertId,
        Number(antropometria.pesoKg) || 70, Number(antropometria.estaturaCm) || 170,
        Number(antropometria.cinturaCm) || 80, Number(antropometria.cuelloCm) || 37,
        Number(antropometria.pesoIdeal) || 66, Number(antropometria.imc) || 24.22,
        Number(antropometria.ice) || 0.47, Number(antropometria.grasaPct) || 16.5, Number(antropometria.tmb) || 1643
      ]
    );

    await conn.commit();
    await registrarAuditoria(req, 'Evaluación biomédica', `Paciente ID ${pacienteDestino} · Triaje: ${triaje}`);
    res.json({ ok: true, triaje, mensaje: `Evaluación guardada correctamente (Triaje automático: ${triaje}).` });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ==========================================
// NOTAS CLÍNICAS Y DIAGNÓSTICO DEL MÉDICO
// ==========================================
app.post('/api/evaluaciones/nota/:id', requireRole('medico', 'admin'), async (req, res, next) => {
  try {
    const diagnostico = String(req.body.diagnostico_medico || '').trim();
    const nota = String(req.body.nota_medica || '').trim();
    await pool.execute(
      'UPDATE evaluaciones_sensores SET diagnostico_medico = ?, nota_medica = ? WHERE id = ?',
      [diagnostico, nota, req.params.id]
    );
    await registrarAuditoria(req, 'Nota clínica agregada', `Evaluación ID ${req.params.id} · Dx: ${diagnostico}`);
    res.json({ ok: true, mensaje: 'Diagnóstico y nota clínica guardados en el expediente.' });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// CONSULTAS AVANZADAS (AISLADAS PARA PACIENTE)
// ==========================================
app.get('/api/estadisticas', async (req, res, next) => {
  try {
    if (req.session.tipoUsuario === 'paciente') {
      const [rows] = await pool.execute(
        `SELECT v.* FROM vista_resumen_clinico v
         INNER JOIN pacientes p ON p.id = v.paciente_id
         WHERE p.usuario_id = ? ORDER BY v.fecha_evaluacion DESC`,
        [req.session.userId]
      );
      return res.json({ esPaciente: true, promedios: null, riesgoImc: [], historialVista: rows });
    }

    const [[promedios]] = await pool.execute(`
      SELECT
        COUNT(*) AS total_evaluaciones,
        COALESCE(ROUND(AVG(frecuencia_cardiaca_lpm), 1), 0) AS promedio_lpm,
        COALESCE(ROUND(AVG(spo2_estimada), 1), 0) AS promedio_spo2,
        COALESCE(MAX(temperatura_c), 0) AS temperatura_maxima
      FROM evaluaciones_sensores
    `);

    const [riesgoImc] = await pool.execute(`
      SELECT expediente, nombre_completo, imc, grasa_corporal_pct, tmb_kcal
      FROM vista_resumen_clinico
      WHERE imc > (SELECT AVG(imc) FROM antropometria)
      ORDER BY imc DESC
    `);

    const [historialVista] = await pool.execute(
      'SELECT * FROM vista_resumen_clinico ORDER BY fecha_evaluacion DESC LIMIT 40'
    );

    res.json({ esPaciente: false, promedios, riesgoImc, historialVista });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// MANEJO DE ARCHIVOS: PDF Y EXCEL (SERVIDOR + BD)
// ==========================================
const uploadDoc = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
}).single('documento');

app.post('/api/documentos', requireRole('admin', 'medico'), uploadDoc, async (req, res, next) => {
  try {
    const pacienteId = Number(req.body.paciente_id);
    if (!pacienteId || !req.file) {
      return res.status(400).send(renderMensaje('Archivo faltante', 'Selecciona un paciente y un archivo PDF o Excel (.xlsx).', 'error', 'Volver', '/expedientes.html'));
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!['.pdf', '.xlsx'].includes(ext)) {
      return res.status(400).send(renderMensaje('Formato no válido', 'Solo se admiten archivos .pdf o .xlsx.', 'error', 'Volver', '/expedientes.html'));
    }

    const tipo = ext === '.pdf' ? 'PDF' : 'XLSX';
    const nombreLimpio = `${Date.now()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const rutaFisica = path.join(__dirname, 'uploads', nombreLimpio);

    await fs.promises.writeFile(rutaFisica, req.file.buffer);
    await pool.execute(
      `INSERT INTO documentos_clinicos (paciente_id, nombre_original, tipo_archivo, ruta_servidor, contenido_blob)
       VALUES (?, ?, ?, ?, ?)`,
      [pacienteId, req.file.originalname, tipo, `uploads/${nombreLimpio}`, req.file.buffer]
    );
    await registrarAuditoria(req, 'Carga de documento clínico', `${req.file.originalname} para Paciente ID ${pacienteId}`);

    res.send(renderMensaje('Documento guardado', `El archivo ${tipo} se almacenó en el servidor y en MySQL.`, 'exito', 'Ver documentos', '/expedientes.html'));
  } catch (err) {
    next(err);
  }
});

app.get('/api/documentos', async (req, res, next) => {
  try {
    if (req.session.tipoUsuario === 'paciente') {
      const [filas] = await pool.execute(
        `SELECT d.id, d.nombre_original, d.tipo_archivo, d.subido_en, p.expediente, p.nombre_completo
         FROM documentos_clinicos d
         INNER JOIN pacientes p ON p.id = d.paciente_id
         WHERE p.usuario_id = ? ORDER BY d.id DESC`,
        [req.session.userId]
      );
      return res.json(filas);
    }
    const [filas] = await pool.execute(
      `SELECT d.id, d.nombre_original, d.tipo_archivo, d.subido_en, p.expediente, p.nombre_completo
       FROM documentos_clinicos d
       INNER JOIN pacientes p ON p.id = d.paciente_id
       ORDER BY d.id DESC LIMIT 30`
    );
    res.json(filas);
  } catch (err) {
    next(err);
  }
});

app.get('/api/documentos/descargar/:id', async (req, res, next) => {
  try {
    if (req.session.tipoUsuario === 'paciente') {
      const [filas] = await pool.execute(
        `SELECT d.nombre_original, d.tipo_archivo, d.contenido_blob
         FROM documentos_clinicos d
         INNER JOIN pacientes p ON p.id = d.paciente_id
         WHERE d.id = ? AND p.usuario_id = ?`,
        [req.params.id, req.session.userId]
      );
      if (!filas.length) return res.status(403).send(renderMensaje('Acceso denegado', 'No tienes permiso para descargar este documento.', 'error', 'Volver', '/expedientes.html'));
      const doc = filas[0];
      res.setHeader('Content-Type', doc.tipo_archivo === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${doc.nombre_original}"`);
      return res.send(doc.contenido_blob);
    }

    const [filas] = await pool.execute(
      'SELECT nombre_original, tipo_archivo, contenido_blob FROM documentos_clinicos WHERE id = ?',
      [req.params.id]
    );
    if (!filas.length) return res.status(404).send(renderMensaje('No encontrado', 'El documento solicitado no existe.', 'error', 'Volver', '/expedientes.html'));
    const doc = filas[0];
    res.setHeader('Content-Type', doc.tipo_archivo === 'PDF' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.nombre_original}"`);
    res.send(doc.contenido_blob);
  } catch (err) {
    next(err);
  }
});

app.get('/api/reportes/excel', requireRole('admin', 'medico'), async (req, res, next) => {
  try {
    const [filas] = await pool.execute('SELECT * FROM vista_resumen_clinico ORDER BY fecha_evaluacion DESC');
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Datos_Medicos_SRDM');
    hoja.columns = [
      { header: 'Expediente', key: 'expediente', width: 16 },
      { header: 'Paciente', key: 'nombre_completo', width: 28 },
      { header: 'Triaje', key: 'triaje_nivel', width: 16 },
      { header: 'FC (lpm)', key: 'frecuencia_cardiaca_lpm', width: 12 },
      { header: 'HRV (ms)', key: 'hrv_rmssd_ms', width: 12 },
      { header: 'SpO2 (%)', key: 'spo2_estimada', width: 12 },
      { header: 'Soplido (s)', key: 'soplido_duracion_seg', width: 14 },
      { header: 'Temblor', key: 'temblor_clasificacion', width: 18 },
      { header: 'Reacción (ms)', key: 'reaccion_ms', width: 15 },
      { header: 'Goniómetro (°)', key: 'goniometro_grados', width: 16 },
      { header: 'Agudeza Visual', key: 'agudeza_visual', width: 16 },
      { header: 'Audiometría', key: 'audiometria_umbral', width: 22 },
      { header: 'Equilibrio (cm)', key: 'equilibrio_sway_cm', width: 16 },
      { header: 'Dolor EVA', key: 'dolor_eva', width: 12 },
      { header: 'Zona Dolor', key: 'dolor_zona', width: 18 },
      { header: 'IMC', key: 'imc', width: 10 },
      { header: 'Grasa (%)', key: 'grasa_corporal_pct', width: 12 },
      { header: 'TMB (kcal)', key: 'tmb_kcal', width: 12 },
      { header: 'Diagnóstico Médico', key: 'diagnostico_medico', width: 30 }
    ];
    hoja.addRows(filas);
    const buffer = await libro.xlsx.writeBuffer();
    await registrarAuditoria(req, 'Exportación Excel', 'Descarga global de vista_resumen_clinico');
    res.attachment('Reporte_SRDM_Datos_Medicos.xlsx').send(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post('/logout', async (req, res, next) => {
  await registrarAuditoria(req, 'Cierre de sesión', 'Logout manual');
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie('connect.sid', { path: '/' });
    res.redirect('/login');
  });
});

// ==========================================
// MANEJADORES DE ERRORES (404 Y 500 CON DISEÑO)
// ==========================================
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, mensaje: `La ruta ${req.originalUrl} no existe en la API.` });
  }
  res.status(404).send(
    renderMensaje(
      'Página no encontrada (404)',
      `La dirección "${req.originalUrl}" no existe en el sistema SRDM.`,
      'error',
      'Ir al panel principal',
      '/'
    )
  );
});

app.use((err, req, res, next) => {
  console.error(err);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ ok: false, mensaje: err.message || 'Error interno en el servidor.' });
  }
  res.status(500).send(renderMensaje('Error interno', err.message || 'Ocurrió un error en el servidor.', 'error', 'Volver al inicio', '/'));
});

const sslOptions = {
  key: fs.readFileSync(path.join(__dirname, 'key.pem')),
  cert: fs.readFileSync(path.join(__dirname, 'cert.pem'))
};

https.createServer(sslOptions, app).listen(PORT, '0.0.0.0', () => {
  console.log(`SRDM activo con HTTPS permanente en https://localhost:${PORT}`);
});