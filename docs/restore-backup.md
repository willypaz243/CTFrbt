# Restaurar el backup de la SCESI CTF 2026 (para revisión)

Este repo levanta la stack completa con `podman compose`; el backup del evento
(`scesi-ctf-2026-evento.sql.gz`, **solo datos**: 26 tablas, sin esquema) se
carga encima del esquema que crean las migraciones del propio repo.

## 0. Obtener el repo

```bash
git clone -b dev https://github.com/willypaz243/CTFrbt.git
cd CTFrbt
```

Los arreglos de esta guía viven en la rama `dev`. Si el repo es privado, pide
acceso al propietario (o recibe un zip del árbol de trabajo — no incluye
secretos ni datos del evento).

## 1. Levantar la stack

```bash
cp .env.example .env
# valores aleatorios para los placeholders: la db NO arranca con
# POSTGRES_PASSWORD vacío (salió con exited(1) y WARN de variable sin setear)
sed -i "s/change-this-to-a-random-password/$(openssl rand -hex 16)/; s/change-this-to-a-random-secret/$(openssl rand -hex 32)/; s/change-this-to-another-random-secret/$(openssl rand -hex 32)/g" .env
podman compose -f docker-compose.prod.yml up -d
podman compose -f docker-compose.prod.yml ps   # ctfrbt-db debe llegar a "healthy"
```

- El contenedor `ctfrbt-db` aplica las migraciones al arrancar
  (`prisma migrate deploy`), así que el esquema existe antes de cargar nada.
- Si al levantar viste `WARN ... "POSTGRES_PASSWORD" variable is not set` y
  `ctfrbt-db exited (1)`: tu `.env` se creó con una versión vieja del repo que
  no definía esa variable. Vuelve a copiar `.env.example` (no tiene cambios
  propios), repite el `sed` de arriba y `up -d` de nuevo.
- Los puertos **3000, 5432 y 8088** deben estar libres en la máquina; si
  alguno está ocupado, ajusta `ports:` en el compose antes del `up -d`.

## 2. Cargar los datos del evento

```bash
{ echo 'SET session_replication_role = replica;';
  echo 'TRUNCATE TABLE "ActivityLog","Announcement","Challenge","ChallengeFile","ChallengeFlag","ChallengeInstance","ContainerConfig","EventSettings","GameConfig","Hint","LoginAttempt","Plaza","PlazaFile","PlazaFlag","Score","SiteConfig","Submission","Team","TeamFlag","TeamHint","TeamJoinAttempt","TeamPointHistory","UnlockCondition","User","UserSession","_prisma_migrations" CASCADE;';
  zcat scesi-ctf-2026-evento.sql.gz; } |
  podman exec -i ctfrbt-db psql -U ctfrbt -d ctfrbt -v ON_ERROR_STOP=1
```

Tres ajustes para que el volcado entre limpio sobre un esquema migrado:

- Los bloques `COPY` van en orden alfabético y algunas filas referencian
  tablas que vienen después (`ActivityLog` → `Team`); con
  `session_replication_role = replica` las foreign keys quedan desactivadas
  durante esa sesión y el snapshot carga en cualquier orden.
- La migración `20261202000000_event_mode` siembra `EventSettings` con id=1 y
  el volcado trae esa misma fila (la configuración real del evento); el
  `TRUNCATE` inicial quita la fila sembrada —los índices únicos no se
  desactivan con el modo replica— y la del snapshot entra en su lugar.
- El `TRUNCATE` vuelve la carga **re-ejecutable**: si una carga anterior
  quedó a medias (o la repites por error), no chocan las claves primarias.

El ajuste de sesión muere con la conexión: al terminar, las constraints
vuelven a exigirse.

## 3. Crear tu admin de revisión

```bash
podman exec -u nextjs ctfrbt-app tsx scripts/bootstrap-admin.ts tu@correo.org
```

Sin SMTP configurado, la contraseña temporal se imprime una sola vez en la
salida. Con eso entras al panel y al terminal.

## 4. Revisar

- Login en `NEXTAUTH_URL` → terminal → comando `scoreboard`: clasificación
  final con el toggle **Presenciales / Virtuales**.
- Los participantes conservan sus contraseñas originales (los hashes viajan
  en el backup); el admin del evento es quien las conoce.
- Panel admin: retos, flota, plazas y puntajes tal como quedaron al cierre.

## Notas

- El backup es **data-only**: asume el esquema de las migraciones del repo
  (misma versión que corrió el evento). Para restaurarlo en un Postgres pelado
  (sin la app) usa el volcado completo, que sí trae `CREATE TABLE`.
- El archivo contiene hashes de contraseñas, sesiones (ya expiradas) y flags:
  trátalo como material sensible y pásalo por un canal seguro.
- Los timestamps viajan en UTC; el evento corrió 10:00–17:00 BOT (UTC-4).
