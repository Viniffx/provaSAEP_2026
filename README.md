# VetCare

Aplicacao web local para cadastro e gestao de tutores, pets e agendamentos.

# pendencia

o banco de dados possui o ceck do status de consulta ('Agendado', 'Concluido', 'Cancelado')
Ainda falta implementar essa etapa no front

## Requisitos

- Node.js 20.19+ ou 22.12+
- npm

## Executar

```powershell
npm install
npm start
```

Abra `http://localhost:3000`. O banco SQLite e criado automaticamente em `data/clinic.sqlite` usando `saep_db.sql`, que cria e popula as quatro tabelas (`users`, `tutors`, `pets` e `appointments`) com tres registros iniciais em cada uma.


## Acesso de demonstracao

- E-mail: `admin@vetcare.local`
- Senha: `admin123`

Os tres usuarios demonstracao usam a senha 'admin123'

Rafael Lima
rafael@vetcare.local
admin123


## Recursos

- Autenticacao com senhas protegidas 
- Busca e edicao de tutores; cadastro de pets associado obrigatoriamente a um tutor.
- Listagem cronologica de agendamentos com dados do pet e do tutor, cadastro e atualizacao de data/horario.
- Chaves estrangeiras, restricoes de unicidade e consultas parametrizadas no SQLite.
