const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vetcare-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'clinic.sqlite');
const { app, db } = require('../server');

const server = app.listen(0, '127.0.0.1');
const baseUrl = new Promise((resolve) => {
  server.once('listening', () => resolve(`http://127.0.0.1:${server.address().port}`));
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

function sessionCookie(response) {
  const setCookie = response.headers.getSetCookie()[0];
  assert.ok(setCookie, 'server should set the session cookie');
  return setCookie.split(';')[0];
}

test('authenticates and manages tutors, pets, and appointments securely', async () => {
  for (const table of ['users', 'tutors', 'pets', 'appointments']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count, 3);
  }

  const base = await baseUrl;
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /VetCare/);

  const sessionResponse = await fetch(`${base}/api/session`);
  const cookie = sessionCookie(sessionResponse);
  const sessionInfo = await sessionResponse.json();
  assert.equal(sessionInfo.user, null);

  const request = (url, method = 'GET', body, csrfToken = sessionInfo.csrfToken, currentCookie = cookie) => fetch(`${base}${url}`, {
    method,
    headers: {
      cookie: currentCookie,
      ...(method === 'GET' ? {} : { 'content-type': 'application/json', 'x-csrf-token': csrfToken })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  const invalidLogin = await request('/api/login', 'POST', {
    email: 'admin@vetcare.local',
    password: 'wrong-password'
  });
  assert.equal(invalidLogin.status, 401);
  assert.match((await invalidLogin.json()).error, /incorretos/);

  const login = await request('/api/login', 'POST', {
    email: 'admin@vetcare.local',
    password: 'admin123'
  });
  assert.equal(login.status, 200);
  const loginData = await login.json();
  const authenticatedCookie = sessionCookie(login);
  assert.equal(loginData.user.name, 'Administracao');
  const renewedSession = await fetch(`${base}/api/session`, { headers: { cookie: authenticatedCookie } });
  const renewedSessionData = await renewedSession.json();
  assert.equal(renewedSessionData.csrfToken, loginData.csrfToken, 'login should persist its new CSRF token');

  const authRequest = (url, method = 'GET', body) => request(
    url, method, body, loginData.csrfToken, authenticatedCookie
  );
  const dashboard = await authRequest('/api/dashboard');
  const dashboardData = await dashboard.json();
  assert.equal(dashboard.status, 200, dashboardData.error);
  assert.equal(dashboardData.tutors, 3);

  const tutorResponse = await authRequest('/api/tutors', 'POST', {
    name: 'Diego Ferreira',
    cpf: '444.555.666-77',
    phone: '(11) 99999-1004',
    email: 'diego.ferreira@email.com'
  });
  assert.equal(tutorResponse.status, 201);
  const tutor = await tutorResponse.json();

  const updateTutor = await authRequest(`/api/tutors/${tutor.id}`, 'PUT', {
    name: 'Diego Ferreira Silva',
    cpf: tutor.cpf,
    phone: tutor.phone,
    email: tutor.email
  });
  assert.equal(updateTutor.status, 200);
  const search = await authRequest('/api/tutors?q=Diego%20Ferreira%20Silva');
  assert.equal((await search.json())[0].name, 'Diego Ferreira Silva');

  const petResponse = await authRequest('/api/pets', 'POST', {
    tutor_id: tutor.id,
    name: 'Pipoca',
    species: 'Cachorro',
    breed: '',
    birth_date: ''
  });
  assert.equal(petResponse.status, 201);
  const pet = await petResponse.json();

  const updatePet = await authRequest(`/api/pets/${pet.id}`, 'PUT', {
    tutor_id: tutor.id,
    name: pet.name,
    species: pet.species,
    breed: 'SRD',
    birth_date: '2023-01-10'
  });
  assert.equal(updatePet.status, 200);

  const appointmentResponse = await authRequest('/api/appointments', 'POST', {
    pet_id: pet.id,
    appointment_date: '2026-12-10T09:30',
    reason: 'Consulta inicial'
  });
  assert.equal(appointmentResponse.status, 201);
  const appointment = await appointmentResponse.json();

  const appointmentsResponse = await authRequest('/api/appointments');
  const appointments = await appointmentsResponse.json();
  const joinedAppointment = appointments.find((entry) => entry.id === appointment.id);
  assert.equal(joinedAppointment.pet_name, 'Pipoca');
  assert.equal(joinedAppointment.pet_breed, 'SRD');
  assert.equal(joinedAppointment.pet_birth_date, '2023-01-10');
  assert.equal(joinedAppointment.tutor_name, 'Diego Ferreira Silva');
  assert.equal(joinedAppointment.tutor_cpf, tutor.cpf);
  assert.equal(joinedAppointment.tutor_email, tutor.email);
  assert.ok(appointments.findIndex((entry) => entry.id === 1) < appointments.findIndex((entry) => entry.id === appointment.id));

  const invalidDate = await authRequest(`/api/appointments/${appointment.id}/date`, 'PATCH', {
    appointment_date: '2026-02-31T10:00'
  });
  assert.equal(invalidDate.status, 400);

  const reschedule = await authRequest(`/api/appointments/${appointment.id}/date`, 'PATCH', {
    appointment_date: '2026-12-11T11:00'
  });
  assert.equal(reschedule.status, 200);
  assert.equal((await reschedule.json()).appointment_date, '2026-12-11T11:00');

  const invalidPet = await authRequest('/api/pets', 'POST', {
    tutor_id: 9999,
    name: 'Orfao',
    species: 'Gato',
    breed: '',
    birth_date: ''
  });
  assert.equal(invalidPet.status, 400);

  const logout = await authRequest('/api/logout', 'POST');
  assert.equal(logout.status, 200);
  const unauthorized = await authRequest('/api/dashboard');
  assert.equal(unauthorized.status, 401);
});
