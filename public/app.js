const state = { csrfToken: '', user: null, toastTimer: null, tutorSearchTimer: null };
const content = document.querySelector('#page-content');
const loginView = document.querySelector('#login-view');
const appView = document.querySelector('#app-view');

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.method && options.method !== 'GET') headers['X-CSRF-Token'] = state.csrfToken;
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const payload = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    if (response.status === 401 && state.user) showLogin();
    throw new Error(payload?.error || 'Nao foi possivel concluir a operacao.');
  }
  return payload;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function showToast(message, isError = false) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function showLogin() {
  state.user = null;
  appView.hidden = true;
  loginView.hidden = false;
}

function showApp(user) {
  state.user = user;
  loginView.hidden = true;
  appView.hidden = false;
  document.querySelector('#user-name').textContent = user.name;
  document.querySelector('#greeting-name').textContent = user.name.split(' ')[0];
  document.querySelector('#user-avatar').textContent = user.name.charAt(0).toUpperCase();
  document.querySelector('#today-label').textContent = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  }).format(new Date());
  navigate('dashboard');
}

function formatDate(value, includeTime = true) {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat('pt-BR', includeTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function appointmentRows(appointments, editable = false) {
  if (!appointments.length) return '<tr><td colspan="5"><div class="empty-state"><strong>Nenhum agendamento por aqui.</strong>Quando houver consultas, elas aparecerao nesta lista.</div></td></tr>';
  return appointments.map((appointment) => `
    <tr>
      <td><strong>${formatDate(appointment.appointment_date)}</strong></td>
      <td><strong>${escapeHtml(appointment.pet_name)}</strong><span class="secondary-cell">${escapeHtml(appointment.pet_species)}${appointment.pet_breed ? ` · ${escapeHtml(appointment.pet_breed)}` : ''}${appointment.pet_birth_date ? ` · Nasc. ${formatDate(appointment.pet_birth_date, false)}` : ''}</span></td>
      <td><strong>${escapeHtml(appointment.tutor_name)}</strong><span class="secondary-cell">${escapeHtml(appointment.tutor_phone || '')} · ${escapeHtml(appointment.tutor_cpf || '')}</span><span class="secondary-cell">${escapeHtml(appointment.tutor_email || '')}</span></td>
      <td>${escapeHtml(appointment.reason)}</td>
      <td><span class="status-pill">${escapeHtml(appointment.status)}</span>${editable ? ` <button class="table-action" data-reschedule="${appointment.id}" data-date="${escapeHtml(appointment.appointment_date)}">Alterar data</button>` : ''}</td>
    </tr>`).join('');
}

function appointmentTable(appointments, editable = false) {
  return `<div class="panel"><div class="table-wrap"><table><thead><tr><th>DATA E HORARIO</th><th>PET</th><th>TUTOR</th><th>MOTIVO</th><th>STATUS${editable ? ' / ACAO' : ''}</th></tr></thead><tbody>${appointmentRows(appointments, editable)}</tbody></table></div></div>`;
}

async function renderDashboard() {
  const dashboard = await api('/api/dashboard');
  content.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">SUA ROTINA DE CUIDADO</p><h1>Visao geral</h1><p>Acompanhe o que esta acontecendo na sua clinica.</p></div><button class="button button-primary" data-action="new-appointment">＋ Novo agendamento</button></div>
    <div class="stats-grid">
      <article class="stat-card"><div class="stat-heading"><span>Tutores cadastrados</span><span class="stat-icon">♙</span></div><strong class="stat-value">${dashboard.tutors}</strong><span class="stat-note">Pessoas que confiam no nosso cuidado</span></article>
      <article class="stat-card"><div class="stat-heading"><span>Pets acompanhados</span><span class="stat-icon">♡</span></div><strong class="stat-value">${dashboard.pets}</strong><span class="stat-note">Cada um com sua propria historia</span></article>
      <article class="stat-card"><div class="stat-heading"><span>Consultas agendadas</span><span class="stat-icon">▦</span></div><strong class="stat-value">${dashboard.appointments}</strong><span class="stat-note">Consultas futuras na agenda</span></article>
    </div>
    <section class="panel"><div class="panel-heading"><h2>Proximos atendimentos</h2><button class="text-button" data-page="appointments">Ver agenda completa →</button></div>${appointmentTable(dashboard.upcoming)}</section>`;
}

async function renderTutors(search = '') {
  const tutors = await api(`/api/tutors?q=${encodeURIComponent(search)}`);
  content.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">RELACIONAMENTO</p><h1>Tutores</h1><p>Encontre e mantenha os dados de cada tutor atualizados.</p></div><button class="button button-primary" data-action="new-tutor">＋ Cadastrar tutor</button></div>
    <div class="toolbar"><label class="search-box"><span>⌕</span><input id="tutor-search" type="search" value="${escapeHtml(search)}" placeholder="Buscar por nome, CPF, telefone ou e-mail"></label></div>
    <section class="panel"><div class="panel-heading"><h2>Lista de tutores</h2><span id="tutor-count" class="muted">${tutors.length} registro(s)</span></div><div id="tutor-results" class="table-wrap">${tutorTable(tutors)}</div></section>`;
}

function tutorTable(tutors) {
  return `<table><thead><tr><th>NOME</th><th>CPF</th><th>TELEFONE</th><th>E-MAIL</th><th>ACAO</th></tr></thead><tbody>${tutors.length ? tutors.map((tutor) => `<tr><td><strong>${escapeHtml(tutor.name)}</strong></td><td>${escapeHtml(tutor.cpf)}</td><td>${escapeHtml(tutor.phone)}</td><td>${escapeHtml(tutor.email)}</td><td><button class="table-action" data-edit-tutor="${tutor.id}">Editar</button></td></tr>`).join('') : '<tr><td colspan="5"><div class="empty-state"><strong>Nenhum tutor encontrado.</strong>Tente outro termo ou cadastre um novo tutor.</div></td></tr>'}</tbody></table>`;
}

async function renderPets() {
  const pets = await api('/api/pets');
  content.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">CUIDADO INDIVIDUAL</p><h1>Pets</h1><p>Todos os animais cadastrados e seus tutores responsaveis.</p></div><button class="button button-primary" data-action="new-pet">＋ Cadastrar pet</button></div>
    <section class="panel"><div class="panel-heading"><h2>Pets cadastrados</h2><span class="muted">${pets.length} registro(s)</span></div><div class="table-wrap"><table><thead><tr><th>PET</th><th>ESPECIE / RACA</th><th>NASCIMENTO</th><th>TUTOR RESPONSAVEL</th><th>ACAO</th></tr></thead><tbody>${pets.length ? pets.map((pet) => `<tr><td><strong>${escapeHtml(pet.name)}</strong></td><td>${escapeHtml(pet.species)}<span class="secondary-cell">${escapeHtml(pet.breed || 'Raca nao informada')}</span></td><td>${pet.birth_date ? formatDate(pet.birth_date, false) : '—'}</td><td><strong>${escapeHtml(pet.tutor_name)}</strong></td><td><button class="table-action" data-edit-pet="${pet.id}">Editar</button></td></tr>`).join('') : '<tr><td colspan="5"><div class="empty-state"><strong>Nenhum pet cadastrado.</strong>Cadastre o pet e vincule-o a um tutor.</div></td></tr>'}</tbody></table></div></section>`;
}

async function renderAppointments() {
  const appointments = await api('/api/appointments');
  content.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">ROTINA DA CLINICA</p><h1>Agendamentos</h1><p>Consultas em ordem cronologica, com os dados do tutor e do pet.</p></div><button class="button button-primary" data-action="new-appointment">＋ Novo agendamento</button></div>
    ${appointmentTable(appointments, true)}`;
}

const pages = { dashboard: renderDashboard, tutors: renderTutors, pets: renderPets, appointments: renderAppointments };

async function navigate(page) {
  const render = pages[page];
  if (!render) return;
  document.querySelectorAll('.nav-link').forEach((item) => item.classList.toggle('active', item.dataset.page === page));
  try {
    await render();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function openTutorDialog(tutor = null) {
  const dialog = document.querySelector('#tutor-dialog');
  const form = document.querySelector('#tutor-form');
  form.reset();
  form.elements.id.value = tutor?.id || '';
  form.elements.name.value = tutor?.name || '';
  form.elements.cpf.value = tutor?.cpf || '';
  form.elements.phone.value = tutor?.phone || '';
  form.elements.email.value = tutor?.email || '';
  document.querySelector('#tutor-dialog-title').textContent = tutor ? 'Editar tutor' : 'Novo tutor';
  dialog.showModal();
}

async function openPetDialog(pet = null) {
  const tutors = await api('/api/tutors');
  if (!tutors.length) {
    showToast('Cadastre um tutor antes de adicionar um pet.', true);
    return;
  }
  const select = document.querySelector('#pet-tutor');
  select.innerHTML = `<option value="">Selecione um tutor</option>${tutors.map((tutor) => `<option value="${tutor.id}">${escapeHtml(tutor.name)}</option>`).join('')}`;
  const form = document.querySelector('#pet-form');
  form.reset();
  form.elements.id.value = pet?.id || '';
  form.elements.name.value = pet?.name || '';
  form.elements.tutor_id.value = pet?.tutor_id || '';
  form.elements.species.value = pet?.species || '';
  form.elements.breed.value = pet?.breed || '';
  form.elements.birth_date.value = pet?.birth_date || '';
  document.querySelector('#pet-dialog-title').textContent = pet ? 'Editar pet' : 'Novo pet';
  document.querySelector('#pet-dialog').showModal();
}

async function openAppointmentDialog() {
  const pets = await api('/api/pets');
  if (!pets.length) {
    showToast('Cadastre um pet antes de criar um agendamento.', true);
    return;
  }
  document.querySelector('#appointment-pet').innerHTML = `<option value="">Selecione um pet</option>${pets.map((pet) => `<option value="${pet.id}">${escapeHtml(pet.name)} — ${escapeHtml(pet.tutor_name)}</option>`).join('')}`;
  document.querySelector('#appointment-form').reset();
  document.querySelector('#appointment-dialog').showModal();
}

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const errorBox = document.querySelector('#login-error');
  errorBox.textContent = '';
  try {
    const result = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: form.elements.email.value, password: form.elements.password.value })
    });
    state.csrfToken = result.csrfToken;
    form.reset();
    showApp(result.user);
  } catch (error) {
    errorBox.textContent = error.message;
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  try {
    await api('/api/logout', { method: 'POST' });
    state.user = null;
    const sessionInfo = await api('/api/session');
    state.csrfToken = sessionInfo.csrfToken;
    showLogin();
  } catch (error) {
    showToast(error.message, true);
  }
});

document.querySelectorAll('.close-dialog').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

document.querySelector('#tutor-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const id = form.elements.id.value;
  const body = Object.fromEntries(new FormData(form).entries());
  delete body.id;
  try {
    await api(id ? `/api/tutors/${id}` : '/api/tutors', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(body)
    });
    document.querySelector('#tutor-dialog').close();
    showToast(id ? 'Dados do tutor atualizados.' : 'Tutor cadastrado com sucesso.');
    await renderTutors(document.querySelector('#tutor-search')?.value || '');
  } catch (error) {
    showToast(error.message, true);
  }
});

document.querySelector('#pet-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const id = form.elements.id.value;
  const body = Object.fromEntries(new FormData(form).entries());
  delete body.id;
  try {
    await api(id ? `/api/pets/${id}` : '/api/pets', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(body)
    });
    document.querySelector('#pet-dialog').close();
    showToast(id ? 'Dados do pet atualizados.' : 'Pet cadastrado e vinculado ao tutor.');
    await renderPets();
  } catch (error) {
    showToast(error.message, true);
  }
});

document.querySelector('#appointment-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget).entries());
  try {
    await api('/api/appointments', { method: 'POST', body: JSON.stringify(body) });
    document.querySelector('#appointment-dialog').close();
    showToast('Agendamento criado com sucesso.');
    await renderAppointments();
  } catch (error) {
    showToast(error.message, true);
  }
});

document.addEventListener('click', async (event) => {
  const pageButton = event.target.closest('[data-page]');
  if (pageButton) {
    event.preventDefault();
    await navigate(pageButton.dataset.page);
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  try {
    if (action === 'new-tutor') await openTutorDialog();
    if (action === 'new-pet') await openPetDialog();
    if (action === 'new-appointment') await openAppointmentDialog();
    const edit = event.target.closest('[data-edit-tutor]');
    if (edit) {
      const tutors = await api('/api/tutors');
      const tutor = tutors.find((item) => item.id === Number(edit.dataset.editTutor));
      if (tutor) await openTutorDialog(tutor);
    }
    const editPet = event.target.closest('[data-edit-pet]');
    if (editPet) {
      const pets = await api('/api/pets');
      const pet = pets.find((item) => item.id === Number(editPet.dataset.editPet));
      if (pet) await openPetDialog(pet);
    }
    const reschedule = event.target.closest('[data-reschedule]');
    if (reschedule) {
      const nextDate = prompt('Nova data e horario (AAAA-MM-DDTHH:MM):', reschedule.dataset.date);
      if (nextDate === null) return;
      await api(`/api/appointments/${reschedule.dataset.reschedule}/date`, {
        method: 'PATCH',
        body: JSON.stringify({ appointment_date: nextDate })
      });
      showToast('Data do agendamento atualizada.');
      await renderAppointments();
    }
  } catch (error) {
    showToast(error.message, true);
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id !== 'tutor-search') return;
  const search = event.target.value;
  clearTimeout(state.tutorSearchTimer);
  state.tutorSearchTimer = setTimeout(async () => {
    try {
      const tutors = await api(`/api/tutors?q=${encodeURIComponent(search)}`);
      const results = document.querySelector('#tutor-results');
      const count = document.querySelector('#tutor-count');
      if (!results || !count) return;
      count.textContent = `${tutors.length} registro(s)`;
      results.innerHTML = tutorTable(tutors);
    } catch (error) {
      showToast(error.message, true);
    }
  }, 250);
});

async function initialize() {
  try {
    const sessionInfo = await api('/api/session');
    state.csrfToken = sessionInfo.csrfToken;
    if (sessionInfo.user) showApp(sessionInfo.user);
    else showLogin();
  } catch (error) {
    showLogin();
    showToast(error.message, true);
  }
}

initialize();
