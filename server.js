const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const Database = require('better-sqlite3');

const app = express();
const port = Number(process.env.PORT) || 3000;
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('Defina SESSION_SECRET antes de iniciar em producao.');
}

const dataDirectory = path.join(__dirname, 'data');
fs.mkdirSync(dataDirectory, { recursive: true });

const databasePath = process.env.DATABASE_PATH || path.join(dataDirectory, 'clinic.sqlite');
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = new Database(databasePath);
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(path.join(__dirname, 'saep_db.sql'), 'utf8'));

app.disable('x-powered-by');
app.use(helmet({
  strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false
}));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  name: 'vetcare.sid',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 8
  }
}));
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  index: 'index.html'
}));

function cleanText(value, label, maxLength, required = true) {
  if (typeof value !== 'string') {
    if (!required && (value === undefined || value === null || value === '')) return null;
    throw new Error(`${label} invalido.`);
  }
  const text = value.trim();
  if (required && !text) throw new Error(`${label} e obrigatorio.`);
  if (text.length > maxLength) throw new Error(`${label} excede o limite de ${maxLength} caracteres.`);
  return text || null;
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth &&
    hour <= 23 && minute <= 59;
}

function validCalendarDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  return validDate(`${year}-${month}-${day}T00:00`);
}

function routeError(res, error) {
  const message = error.message || 'Nao foi possivel concluir a operacao.';
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: 'Ja existe um registro com esses dados unicos.' });
  }
  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(400).json({ error: 'O tutor ou pet selecionado nao existe.' });
  }
  return res.status(400).json({ error: message });
}

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Sessao expirada. Entre novamente.' });
  next();
}

function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.session.csrfToken || req.get('x-csrf-token') !== req.session.csrfToken) {
    return res.status(403).json({ error: 'Token de seguranca invalido. Atualize a pagina.' });
  }
  next();
}

function verifyPassword(password, encodedHash) {
  const [algorithm, saltHex, hashHex] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

app.get('/api/session', (req, res) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.json({
    csrfToken: req.session.csrfToken,
    user: req.session.user || null
  });
});

app.post('/api/login', requireCsrf, (req, res, next) => {
  try {
    const email = cleanText(req.body.email, 'E-mail', 254).toLowerCase();
    if (typeof req.body.password !== 'string' || !req.body.password || req.body.password.length > 128) {
      return res.status(400).json({ error: 'Informe uma senha valida.' });
    }
    const password = req.body.password;
    const user = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    }
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.user = { id: user.id, name: user.name, email: user.email };
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
      res.json({ user: req.session.user, csrfToken: req.session.csrfToken });
    });
  } catch (error) {
    routeError(res, error);
  }
});

app.post('/api/logout', requireAuth, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('vetcare.sid', { httpOnly: true, sameSite: 'strict' });
    res.json({ message: 'Sessao encerrada.' });
  });
});

app.use('/api', requireAuth, requireCsrf);

app.get('/api/dashboard', (req, res) => {
  res.json({
    tutors: db.prepare('SELECT COUNT(*) AS count FROM tutors').get().count,
    pets: db.prepare('SELECT COUNT(*) AS count FROM pets').get().count,
    appointments: db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'Agendado'").get().count,
    upcoming: db.prepare(`
      SELECT a.id, a.appointment_date, a.reason, a.status,
             p.name AS pet_name, t.name AS tutor_name
      FROM appointments a
      JOIN pets p ON p.id = a.pet_id
      JOIN tutors t ON t.id = p.tutor_id
      WHERE a.status = 'Agendado'
      ORDER BY a.appointment_date
      LIMIT 5
    `).all()
  });
});

app.get('/api/tutors', (req, res) => {
  const term = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const pattern = `%${term}%`;
  const tutors = db.prepare(`
    SELECT id, name, cpf, phone, email
    FROM tutors
    WHERE name LIKE ? OR cpf LIKE ? OR phone LIKE ? OR email LIKE ?
    ORDER BY name
  `).all(pattern, pattern, pattern, pattern);
  res.json(tutors);
});

app.post('/api/tutors', (req, res) => {
  try {
    const tutor = {
      name: cleanText(req.body.name, 'Nome', 120),
      cpf: cleanText(req.body.cpf, 'CPF', 20),
      phone: cleanText(req.body.phone, 'Telefone', 30),
      email: cleanText(req.body.email, 'E-mail', 254).toLowerCase()
    };
    if (!validEmail(tutor.email)) return res.status(400).json({ error: 'Informe um e-mail valido.' });
    const result = db.prepare(
      'INSERT INTO tutors (name, cpf, phone, email) VALUES (@name, @cpf, @phone, @email)'
    ).run(tutor);
    res.status(201).json({ id: Number(result.lastInsertRowid), ...tutor });
  } catch (error) {
    routeError(res, error);
  }
});

app.put('/api/tutors/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Tutor invalido.' });
    const tutor = {
      id,
      name: cleanText(req.body.name, 'Nome', 120),
      cpf: cleanText(req.body.cpf, 'CPF', 20),
      phone: cleanText(req.body.phone, 'Telefone', 30),
      email: cleanText(req.body.email, 'E-mail', 254).toLowerCase()
    };
    if (!validEmail(tutor.email)) return res.status(400).json({ error: 'Informe um e-mail valido.' });
    const result = db.prepare(`
      UPDATE tutors SET name = @name, cpf = @cpf, phone = @phone, email = @email
      WHERE id = @id
    `).run(tutor);
    if (!result.changes) return res.status(404).json({ error: 'Tutor nao encontrado.' });
    res.json(tutor);
  } catch (error) {
    routeError(res, error);
  }
});

app.get('/api/pets', (req, res) => {
  res.json(db.prepare(`
    SELECT p.id, p.tutor_id, p.name, p.species, p.breed, p.birth_date,
           t.name AS tutor_name
    FROM pets p JOIN tutors t ON t.id = p.tutor_id
    ORDER BY p.name
  `).all());
});

function petInput(body) {
  const pet = {
    tutor_id: Number(body.tutor_id),
    name: cleanText(body.name, 'Nome do pet', 100),
    species: cleanText(body.species, 'Especie', 60),
    breed: cleanText(body.breed || '', 'Raca', 100, false) || '',
    birth_date: cleanText(body.birth_date || '', 'Data de nascimento', 10, false)
  };
  if (!Number.isSafeInteger(pet.tutor_id) || pet.tutor_id < 1) {
    throw new Error('Selecione um tutor valido.');
  }
  if (pet.birth_date && !validCalendarDate(pet.birth_date)) {
    throw new Error('Data de nascimento invalida.');
  }
  return pet;
}

app.post('/api/pets', (req, res) => {
  try {
    const pet = petInput(req.body);
    const result = db.prepare(`
      INSERT INTO pets (tutor_id, name, species, breed, birth_date)
      VALUES (@tutor_id, @name, @species, @breed, @birth_date)
    `).run(pet);
    res.status(201).json({ id: Number(result.lastInsertRowid), ...pet });
  } catch (error) {
    routeError(res, error);
  }
});

app.put('/api/pets/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Pet invalido.' });
    const pet = { id, ...petInput(req.body) };
    const result = db.prepare(`
      UPDATE pets SET tutor_id = @tutor_id, name = @name, species = @species,
                      breed = @breed, birth_date = @birth_date
      WHERE id = @id
    `).run(pet);
    if (!result.changes) return res.status(404).json({ error: 'Pet nao encontrado.' });
    res.json(pet);
  } catch (error) {
    routeError(res, error);
  }
});

app.get('/api/appointments', (req, res) => {
  res.json(db.prepare(`
    SELECT a.id, a.pet_id, a.appointment_date, a.reason, a.status,
           p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed,
           p.birth_date AS pet_birth_date,
           t.id AS tutor_id, t.name AS tutor_name, t.cpf AS tutor_cpf,
           t.phone AS tutor_phone, t.email AS tutor_email
    FROM appointments a
    JOIN pets p ON p.id = a.pet_id
    JOIN tutors t ON t.id = p.tutor_id
    ORDER BY a.appointment_date, a.id
  `).all());
});

app.post('/api/appointments', (req, res) => {
  try {
    const appointment = {
      pet_id: Number(req.body.pet_id),
      appointment_date: cleanText(req.body.appointment_date, 'Data do agendamento', 16),
      reason: cleanText(req.body.reason, 'Motivo', 250)
    };
    if (!Number.isSafeInteger(appointment.pet_id) || appointment.pet_id < 1) {
      return res.status(400).json({ error: 'Selecione um pet valido.' });
    }
    if (!validDate(appointment.appointment_date)) {
      return res.status(400).json({ error: 'Informe uma data e horario validos.' });
    }
    const result = db.prepare(`
      INSERT INTO appointments (pet_id, appointment_date, reason)
      VALUES (@pet_id, @appointment_date, @reason)
    `).run(appointment);
    res.status(201).json({ id: Number(result.lastInsertRowid), ...appointment, status: 'Agendado' });
  } catch (error) {
    routeError(res, error);
  }
});

app.patch('/api/appointments/:id/date', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Agendamento invalido.' });
    }
    const appointment_date = cleanText(req.body.appointment_date, 'Data do agendamento', 16);
    if (!validDate(appointment_date)) {
      return res.status(400).json({ error: 'Informe uma data e horario validos.' });
    }
    const result = db.prepare(
      'UPDATE appointments SET appointment_date = ? WHERE id = ?'
    ).run(appointment_date, id);
    if (!result.changes) return res.status(404).json({ error: 'Agendamento nao encontrado.' });
    res.json({ id, appointment_date });
  } catch (error) {
    routeError(res, error);
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Recurso nao encontrado.' }));

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`VetCare disponivel em http://localhost:${port}`);
  });
}

module.exports = { app, db };
