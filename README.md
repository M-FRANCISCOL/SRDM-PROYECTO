# 🏥 SRDM — Sistema de Recolección de Datos Médicos

Plataforma web responsiva con base de datos relacional en **MySQL (InnoDB)** diseñada para digitalizar, automatizar y centralizar la evaluación clínica inicial mediante sensores integrados en dispositivos móviles.

---

## 📋 Datos Académicos
* **Institución:** Instituto Tecnológico de Tijuana (TecNM)
* **Carrera:** Ingeniería Biomédica
* **Materia:** Tecnología de Base de Datos
* **Alumno:** Francisco Lopez Marvin Isai (`24212113`)
* **Docente:** Fortunato Ramirez Arzate

---

## 🛠️ Arquitectura y Tecnologías
* **Base de Datos:** MySQL (`srdm_db`) con 7 tablas normalizadas (`usuarios`, `codigos_acceso`, `pacientes`, `evaluaciones_sensores`, `antropometria`, `documentos_clinicos`, `logs_auditoria`) y vista consolidada (`vista_resumen_clinico`).
* **Backend:** Node.js + Express (`bcrypt`, `express-session`, `multer`, `ExcelJS`).
* **Frontend:** HTML5, CSS3, JavaScript modular, APIs nativas de sensores (`MediaDevices`, `Web Audio API`, `DeviceMotion`) y `Chart.js`.

---

## 📂 Estructura del Código Fuente

```text
SRDM-PROYECTO/
├── public/
│   ├── database.sql        # Script completo de creación de tablas, vistas y relaciones (MySQL)
│   ├── index.html          # Panel principal, lector QR y resumen clínico
│   ├── login.html          # Inicio de sesión con autenticación cifrada
│   ├── registro.html       # Registro validado por códigos de autorización y rol
│   ├── evaluacion.html     # Interfaz de pruebas biomédicas y antropometría
│   ├── expedientes.html    # Historial clínico, gráficas longitudinales y carga de estudios
│   ├── sensores.js         # Procesamiento en tiempo real de cámara, micrófono y acelerómetro
│   ├── reportes.js         # Generación dinámica de reportes clínicos en PDF y Excel
│   ├── navegacion.js       # Control de interfaz y rutas por perfil de usuario
│   └── styles.css          # Hoja de estilos responsiva y semáforo de triaje
├── server.js               # Servidor Express, API REST, transacciones InnoDB y auditoría
├── package.json            # Dependencias y scripts de ejecución del proyecto
└── .gitignore              # Exclusión de credenciales (.env), certificados y node_modules
