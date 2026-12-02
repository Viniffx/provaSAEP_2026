PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tutors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    cpf TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tutor_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    species TEXT NOT NULL,
    breed TEXT NOT NULL DEFAULT '',
    birth_date TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tutor_id) REFERENCES tutors(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS agendamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER NOT NULL,
    agendamento_date TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Agendado'
        CHECK (status IN ('Agendado', 'Concluido', 'Cancelado')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (pet_id) REFERENCES pets(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_pets_tutor_id ON pets(tutor_id);
CREATE INDEX IF NOT EXISTS idx_agendamentos_date ON agendamentos(agendamento_date);
CREATE INDEX IF NOT EXISTS idx_agendamentos_pet_id ON agendamentos(pet_id);

INSERT OR IGNORE INTO users (id, name, email, password_hash) VALUES
(1, 'Administracao', 'admin@vetcare.local', 'scrypt$78dea11568d7faf7b57979ac67ed9216$b3de420c400f5748fc37b9a6dc238b43384d3c0a0a14269145dd26c96c1fc25f33adef68c03b9147f7c70156a7c4ad540a68ae1d24881696750450f3d2b4e075'),
(2, 'Mariana Costa', 'mariana@vetcare.local', 'scrypt$28a2c96eef85ee74c79b8fd107a544a1$bfa835f855875ebb66390552549646ab101873545f9c12cc90b4917e885faed7139c464175d1a19e8268dbc39411ceea5c9ff33ad4a259b2082035edbe9bfb1a'),
(3, 'Rafael Lima', 'rafael@vetcare.local', 'scrypt$b0638ae9cfc70367b78fb9ee00b026de$a7232339afa69295ba6b2f76f8c1a355058cbd49d277c239d541b7286332e4276c1902109859f1f1e852d594e60d7718a66e84bde81064f5fa334f3b9471357f');

INSERT OR IGNORE INTO tutors (id, name, cpf, phone, email) VALUES
(1, 'Ana Souza', '111.222.333-44', '(11) 99999-1001', 'ana.souza@email.com'),
(2, 'Bruno Martins', '222.333.444-55', '(11) 99999-1002', 'bruno.martins@email.com'),
(3, 'Carla Oliveira', '333.444.555-66', '(11) 99999-1003', 'carla.oliveira@email.com');

INSERT OR IGNORE INTO pets (id, tutor_id, name, species, breed, birth_date) VALUES
(1, 1, 'Mel', 'Cachorro', 'Labrador', '2021-05-10'),
(2, 2, 'Nina', 'Gato', 'Siamês', '2022-08-15'),
(3, 3, 'Thor', 'Cachorro', 'Golden Retriever', '2020-03-22');

INSERT OR IGNORE INTO agendamentos (id, pet_id, agendamento_date, reason, status) VALUES
(1, 1, '2026-12-03T09:00', 'Consulta de rotina', 'Agendado'),
(2, 2, '2026-12-04T10:30', 'Vacinacao', 'Agendado'),
(3, 3, '2026-12-05T14:00', 'Retorno', 'Agendado');
