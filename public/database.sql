CREATE DATABASE IF NOT EXISTS srdm_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE srdm_db;

CREATE TABLE codigos_acceso (
  codigo VARCHAR(30) PRIMARY KEY,
  tipo_usuario ENUM('admin', 'biomedico', 'paciente') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre_usuario VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  tipo_usuario ENUM('admin', 'biomedico', 'paciente') NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE pacientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  expediente VARCHAR(20) NOT NULL UNIQUE,
  nombre_completo VARCHAR(100) NOT NULL,
  fecha_nacimiento DATE NOT NULL,
  sexo ENUM('M', 'F') NOT NULL,
  usuario_id INT NULL,
  registrado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE evaluaciones_sensores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  paciente_id INT NOT NULL,
  evaluador_id INT NOT NULL,
  frecuencia_cardiaca_lpm INT NOT NULL,
  hrv_rmssd_ms DECIMAL(6,2) NOT NULL,
  spo2_estimada DECIMAL(4,1) NOT NULL,
  soplido_duracion_seg DECIMAL(4,2) NOT NULL,
  soplido_indice_db DECIMAL(5,2) NOT NULL,
  temblor_hz DECIMAL(4,2) NOT NULL,
  temblor_clasificacion ENUM('Normal', 'Fisiológico leve', 'Marcado') NOT NULL,
  reaccion_ms INT NOT NULL,
  goniometro_grados DECIMAL(5,1) NOT NULL,
  temperatura_c DECIMAL(4,1) NOT NULL,
  fecha_evaluacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (paciente_id) REFERENCES pacientes(id) ON DELETE CASCADE,
  FOREIGN KEY (evaluador_id) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE antropometria (
  id INT AUTO_INCREMENT PRIMARY KEY,
  evaluacion_id INT NOT NULL UNIQUE,
  peso_kg DECIMAL(5,2) NOT NULL,
  estatura_cm DECIMAL(5,2) NOT NULL,
  cintura_cm DECIMAL(5,2) NOT NULL,
  cuello_cm DECIMAL(5,2) NOT NULL,
  peso_ideal_kg DECIMAL(5,2) NOT NULL,
  imc DECIMAL(4,2) NOT NULL,
  indice_cintura_estatura DECIMAL(4,2) NOT NULL,
  grasa_corporal_pct DECIMAL(4,2) NOT NULL,
  tmb_kcal INT NOT NULL,
  FOREIGN KEY (evaluacion_id) REFERENCES evaluaciones_sensores(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE documentos_clinicos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  paciente_id INT NOT NULL,
  nombre_original VARCHAR(150) NOT NULL,
  tipo_archivo ENUM('PDF', 'XLSX') NOT NULL,
  ruta_servidor VARCHAR(255) NOT NULL,
  contenido_blob LONGBLOB NOT NULL,
  subido_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (paciente_id) REFERENCES pacientes(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Requerimiento 2: ALTER TABLE (agregar y eliminar columna)
ALTER TABLE pacientes ADD COLUMN alergias VARCHAR(200) DEFAULT 'Ninguna';
ALTER TABLE pacientes ADD COLUMN columna_temporal VARCHAR(40);
ALTER TABLE pacientes DROP COLUMN columna_temporal;

-- Requerimiento 3: Vista consolidada (VIEW)
CREATE OR REPLACE VIEW vista_resumen_clinico AS
SELECT
  p.id AS paciente_id,
  p.expediente,
  p.nombre_completo,
  p.sexo,
  e.id AS evaluacion_id,
  e.frecuencia_cardiaca_lpm,
  e.hrv_rmssd_ms,
  e.spo2_estimada,
  e.soplido_duracion_seg,
  e.temblor_hz,
  e.temblor_clasificacion,
  e.reaccion_ms,
  e.goniometro_grados,
  e.temperatura_c,
  a.peso_kg,
  a.peso_ideal_kg,
  a.imc,
  a.indice_cintura_estatura,
  a.grasa_corporal_pct,
  a.tmb_kcal,
  e.fecha_evaluacion
FROM pacientes p
INNER JOIN evaluaciones_sensores e ON e.paciente_id = p.id
INNER JOIN antropometria a ON a.evaluacion_id = e.id;

-- Requerimiento 1: Usuario personalizado sin privilegios administrativos
CREATE USER IF NOT EXISTS 'srdm_app'@'localhost' IDENTIFIED BY 'SRDM_Medica2026!';
GRANT SELECT, INSERT, UPDATE, DELETE ON srdm_db.* TO 'srdm_app'@'localhost';
FLUSH PRIVILEGES;

-- Códigos iniciales para crear cuentas en SRDM
INSERT INTO codigos_acceso (codigo, tipo_usuario) VALUES
  ('SRDM-ADMIN-26', 'admin'),
  ('SRDM-MED-26', 'biomedico'),
  ('SRDM-PAC-26', 'paciente');