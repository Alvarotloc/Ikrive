# Guía de autoalojamiento

Cómo instalar, configurar, actualizar y hacer copias de seguridad de una instancia de Ikrive, y cómo exponerla a internet para que funcionen los enlaces públicos.

Ikrive se distribuye como una sola imagen Docker (`ghcr.io/alvarotloc/ikrive`) que sirve la API y la web en el puerto `3000`. Todos los datos viven en el volumen `/data`.

## Instalación con docker compose

Requisitos: Docker con el plugin `docker compose`.

1. Descarga el `docker-compose.yml` y el `.env.example` (como `.env`) en una carpeta nueva:

   ```bash
   mkdir ikrive && cd ikrive
   curl -O https://raw.githubusercontent.com/alvarotloc/ikrive/main/docker-compose.yml
   curl -o .env https://raw.githubusercontent.com/alvarotloc/ikrive/main/.env.example
   mkdir data
   ```

   La carpeta `data` es el volumen `/data` y **debe pertenecer al uid 1000**, el usuario `node` con el que se ejecuta el contenedor. Créala tú con `mkdir data` antes del primer arranque (si tu usuario del host no es el uid 1000, después ejecuta `sudo chown -R 1000:1000 data`): si no existe, Docker la crea como `root` y el contenedor no puede escribir en ella.

2. Edita `.env` y fija como mínimo:
   - `BASE_URL`: la URL con la que vas a abrir Ikrive (por ejemplo `http://192.168.1.10:3000` en tu red o `https://ikrive.example.com` detrás de un proxy, ver [Exposición a internet](#exposición-a-internet)).
   - `AUTH_SECRET`: un secreto aleatorio de al menos 32 caracteres. Genéralo con `openssl rand -base64 48`.

3. Arranca:

   ```bash
   docker compose up -d
   ```

   Las migraciones de la base de datos se aplican solas al arrancar. `docker compose logs -f ikrive` muestra el log; si la configuración no es válida, el contenedor no arranca y el log empieza por `Invalid configuration` con la variable que falla. Si la carpeta `data` no es escribible, el contenedor se detiene antes de abrir la base de datos (y `restart: unless-stopped` lo reintenta) con una sola línea en el log:

   ```text
   DATA_DIR /data is not writable by the process (uid 1000, gid 1000): EACCES. Make the folder belong to that user; with Docker Compose, run `sudo chown -R 1000:1000 data` next to docker-compose.yml (or create it with `mkdir data` before the first start) and restart the container.
   ```

   Arréglalo con `sudo chown -R 1000:1000 data` junto al `docker-compose.yml` y `docker compose restart ikrive`.

4. Abre `BASE_URL` en el navegador y crea tu cuenta. **La primera cuenta que se registra es la de administrador**: puede gestionar las demás cuentas en *Usuarios*.

5. Cuando hayas creado todas las cuentas que necesites, cierra los registros: pon `DISABLE_SIGNUP=true` en `.env` y aplica el cambio con `docker compose up -d`.

### Actualizar

```bash
docker compose pull && docker compose up -d
```

Descarga la última imagen y recrea el contenedor; las migraciones nuevas se aplican al arrancar. Haz antes una [copia del volumen](#copia-del-volumen-data). Para fijar una versión concreta en lugar de `latest`, cambia la etiqueta de `image` en `docker-compose.yml` (por ejemplo `ghcr.io/alvarotloc/ikrive:0.5.0` o `:0.5`).

## Variables de entorno

Se leen del `.env` (`env_file` en `docker-compose.yml`). Los booleanos admiten `true`, `false`, `1` y `0`. Un valor no válido impide arrancar (`Invalid configuration`).

| Variable | Por defecto | Descripción |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | URL pública de la instancia, tal como la abres en el navegador. Se usa en las cookies de sesión (con `https://` son `__Secure-`), en los enlaces de las notificaciones y en los enlaces públicos de los informes y del calendario |
| `AUTH_SECRET` | — | Secreto para firmar las sesiones, de al menos 32 caracteres. **Obligatoria en producción**. Si la cambias, se cierran todas las sesiones |
| `TRUSTED_ORIGINS` | `capacitor://localhost,https://localhost` | Orígenes, separados por comas, de los clientes que no se sirven desde `BASE_URL` (la app móvil de Capacitor en iOS y Android). Pueden iniciar sesión y llamar a la API con CORS; la app usa un token de sesión (`Authorization: Bearer`), nunca la cookie. Cada elemento es `esquema://host[:puerto]`, sin ruta ni `*`. Vacía (`TRUSTED_ORIGINS=`) no permite ningún origen. `capacitor://localhost` es la app en iOS y `https://localhost` la de Android: si no usas la app de Android, deja solo `TRUSTED_ORIGINS=capacitor://localhost`, y si no usas ninguna app, déjala vacía. Más en [App móvil](mobile.md#cors-trusted_origins) |
| `DISABLE_SIGNUP` | `false` | Bloquea los registros nuevos. La primera cuenta siempre se puede crear |
| `OIDC_ISSUER_URL` | — | URL del emisor (*issuer*) de tu proveedor de identidad, para iniciar sesión con OIDC/SSO: `http(s)`, sin credenciales, query ni fragmento. Debe coincidir con el `issuer` que publica en `/.well-known/openid-configuration`. Con `http` el tráfico con el proveedor va en claro: úsalo solo en una red de confianza. Las tres `OIDC_` obligatorias van juntas: si falta alguna, ni el servidor ni los jobs arrancan. Vacías, OIDC queda desactivado |
| `OIDC_CLIENT_ID` | — | Identificador de cliente registrado en el proveedor. El `redirect_uri` que hay que registrar allí es `BASE_URL` seguida de `/api/auth/callback/oidc` |
| `OIDC_CLIENT_SECRET` | — | Secreto de ese cliente |
| `OIDC_PROVIDER_NAME` | `SSO` | Nombre del proveedor que se muestra al iniciar sesión. Opcional: por sí sola no activa OIDC y cuenta como configuración incompleta |
| `SMTP_HOST` | — | Servidor de [correo (SMTP)](#correo-smtp) con el que Ikrive envía los avisos y los enlaces para restablecer la contraseña: nombre o IP, sin `smtp://` ni puerto. Obligatoria, con `SMTP_FROM`, si defines cualquier otra `SMTP_`: si falta alguna, ni el servidor ni los jobs arrancan. Vacías, el correo queda desactivado |
| `SMTP_PORT` | `587` (`465` con `SMTP_SECURITY=tls`) | Puerto del servidor de correo, de 1 a 65535 |
| `SMTP_SECURITY` | `starttls` (`tls` con el puerto `465`) | Cifrado de la conexión: `starttls` (obligatorio: si el servidor no lo acepta, no se envía nada), `tls` (TLS desde el principio) o `none` (sin cifrar: la contraseña y los avisos viajan en claro; úsalo solo en una red de confianza) |
| `SMTP_USER` | — | Usuario del servidor de correo. Va junto con `SMTP_PASSWORD`; sin las dos, Ikrive no se autentica |
| `SMTP_PASSWORD` | — | Contraseña de ese usuario. Si contiene `$`, escríbela [entre comillas simples](#correo-smtp) |
| `SMTP_FROM` | — | Remitente de los correos: `ikrive@example.com` o `Ikrive <ikrive@example.com>`, una sola dirección. Sin nombre se usa `Ikrive` |
| `REMINDERS_ENABLED` | `true` | Programa los jobs horarios de recordatorios de mantenimiento (`reminders`), de aviso de kilometraje (`odometer-nudge`) y de gastos recurrentes (`recurring-expenses`). Con `false` los gastos recurrentes no se crean solos. No afecta a su [lanzamiento manual](#lanzar-los-jobs-a-mano) |
| `BACKUP_CRON` | — | Horario de las [copias de seguridad automáticas](#copias-automáticas), como expresión cron de 5 o 6 campos (por ejemplo `0 3 * * *`, cada día a las 3:00 en la zona `TZ` del proceso). Vacía o sin definir, no se hace ninguna copia automática. Una expresión no válida impide arrancar el servidor y los jobs. No afecta al [lanzamiento manual](#lanzar-los-jobs-a-mano) |
| `BACKUP_RETENTION` | `7` | Número de copias automáticas que se conservan en `/data/backups`: después de cada copia correcta se borran las más antiguas. Entero mayor o igual que 1 |
| `MAX_UPLOAD_MB` | `20` | Tamaño máximo, en MB, de cada adjunto (facturas y fotos) |
| `REPORT_MAX_ANNEX_MB` | `100` | Tope total, en MB, de las facturas anexadas a un informe de venta. Las que no caben se omiten con un aviso en el informe |
| `IMPORT_MAX_MB` | `1024` | Tamaño máximo, en MB, del zip de un export que se importa y de su contenido descomprimido. Cada fichero del zip sigue limitado por `MAX_UPLOAD_MB` |
| `LOG_LEVEL` | `info` | Nivel de log: `fatal`, `error`, `warn`, `info`, `debug`, `trace` o `silent` |
| `PORT` | `3000` | Puerto HTTP dentro del contenedor. Si lo cambias, ajusta también `ports` en `docker-compose.yml` |
| `TZ` | — | Zona horaria del proceso (fechas del log y horario de `BACKUP_CRON`; UTC si no se fija). Los recordatorios usan la zona y la hora que cada usuario elige en Ajustes |
| `NODE_ENV` | `development` (`production` en la imagen) | Modo de ejecución. **Lo fija la imagen**: no lo cambies |
| `HOST` | `0.0.0.0` | Interfaz en la que escucha el servidor. **Lo fija la imagen**: no lo cambies |
| `DATA_DIR` | `./data` (`/data` en la imagen) | Carpeta de la base de datos y de los ficheros subidos. **Lo fija la imagen**: monta el volumen en `/data` en lugar de cambiarlo |
| `WEB_DIST_DIR` | — (`/app/public` en la imagen) | Carpeta con la web compilada que sirve la API. **Lo fija la imagen**: no lo cambies |
| `IKRIVE_VERSION` | `0.0.0-dev` (`0.0.0` en una imagen construida sin `--build-arg VERSION`) | Versión que muestra la instancia y que se guarda en los exports. **La fija la imagen** al construirse a partir del tag (por ejemplo `v0.5.0`); un `docker build` local sin `--build-arg VERSION=…` la deja en `0.0.0` |

## Inicio de sesión con OIDC (SSO)

Ikrive puede delegar el inicio de sesión en tu proveedor de identidad (Authentik, Keycloak, Authelia, Zitadel…) con OpenID Connect. Con OIDC configurado, el login de la web y el de la app de Android en «Mi servidor» muestran el botón **Entrar con** y el nombre del proveedor. El inicio de sesión con contraseña sigue disponible.

### Variables

| Qué | Dónde |
|---|---|
| URL del emisor | `OIDC_ISSUER_URL`: tiene que ser exactamente el `issuer` que publica el proveedor en `/.well-known/openid-configuration`, con la barra final si la lleva |
| Cliente | `OIDC_CLIENT_ID` y `OIDC_CLIENT_SECRET`: un cliente **confidencial** registrado en el proveedor |
| Nombre del botón | `OIDC_PROVIDER_NAME` (opcional, `SSO` por defecto) |
| URL de vuelta (`redirect_uri`) | `BASE_URL` seguida de `/api/auth/callback/oidc`, por ejemplo `https://ikrive.example.com/api/auth/callback/oidc`. Regístrala tal cual en el proveedor |

Las tres primeras son obligatorias juntas (detalle en [Variables de entorno](#variables-de-entorno)). Ikrive pide los *scopes* `openid profile email` y usa PKCE (S256). Si el proveedor no responde al arrancar, el botón no aparece; sale solo cuando vuelve, sin reiniciar.

### Ejemplo con Authentik

Con Authentik en `https://auth.example.com` e Ikrive en `https://ikrive.example.com`:

1. En *Applications › Providers*, crea un proveedor **OAuth2/OpenID Provider**:
   - *Client type*: **Confidential**.
   - *Redirect URIs*: `https://ikrive.example.com/api/auth/callback/oidc` (modo *strict*).
   - *Scopes*: deja `openid`, `profile` y `email`.
   - Copia el *Client ID* y el *Client Secret*.
2. En *Applications › Applications*, crea una aplicación con el *slug* `ikrive` y asígnale ese proveedor.
3. Añade al `.env` de Ikrive y recrea el contenedor (`docker compose up -d`):

```dotenv
BASE_URL=https://ikrive.example.com
OIDC_ISSUER_URL=https://auth.example.com/application/o/ikrive/
OIDC_CLIENT_ID=<Client ID de Authentik>
OIDC_CLIENT_SECRET=<Client Secret de Authentik>
OIDC_PROVIDER_NAME=Authentik
```

La barra final de `OIDC_ISSUER_URL` forma parte del `issuer` de Authentik: compruébalo en `https://auth.example.com/application/o/ikrive/.well-known/openid-configuration`. Si no coincide, Ikrive no carga el proveedor y el botón no aparece.

### Cuentas

- **Primer inicio de sesión con el proveedor:** si no hay ninguna cuenta con ese email, se crea una, salvo con `DISABLE_SIGNUP=true` (entonces el login vuelve con un aviso de que el registro está cerrado; la primera cuenta de la instancia siempre se puede crear).
- **Usuarios que ya tienen contraseña:** al entrar con el proveedor reciben «Ya hay una cuenta con ese email». Tienen que entrar con su contraseña y, **desde la web**, vincular la cuenta en *Ajustes › Inicio de sesión con …*. Para vincular, el email del proveedor tiene que ser el de la cuenta y el proveedor tiene que marcarlo como verificado (`email_verified`). La contraseña se conserva y se puede volver a vincular cuando quieras.
- **Cerrar sesión:** cierra la sesión de Ikrive, no la del proveedor. Si el proveedor sigue con la sesión abierta en ese navegador, «Entrar con …» vuelve a entrar sin pedir la contraseña. En un ordenador compartido, cierra también la sesión del proveedor.
- **Aviso: emails reciclados.** Ikrive identifica a cada persona por la cuenta del proveedor y, al vincular, por su email. Si tu proveedor permite que una dirección de email que ya usó alguien pase a otra persona (cuentas borradas cuyo email se reutiliza), quien herede esa dirección podría vincularse a la cuenta de Ikrive que la usaba. Usa un proveedor que no recicle emails o no reasignes direcciones de usuarios que tienen cuenta en Ikrive.

### En la app de Android

- `TRUSTED_ORIGINS` tiene que incluir `https://localhost` (el valor por defecto ya lo hace; ver [App móvil](mobile.md#cors-trusted_origins)).
- El botón abre el proveedor en el **navegador del sistema**, no dentro de la app. Al terminar, el navegador muestra una página de Ikrive con el botón **Abrir la app**: tócalo para volver a la app con la sesión iniciada. Si no has iniciado tú ese inicio de sesión en la app, cierra esa página.
- Al terminar, Ikrive cierra la sesión web que hubiera en ese navegador del móvil.
- Si tardas demasiado en el proveedor (unos minutos), o el inicio de sesión termina en otro navegador, caduca: vuelve a la app y empieza de nuevo. Si caduca a mitad, el aviso sale en el navegador y no en la app.

### Aviso: el log de accesos del proxy

La vuelta del proveedor (`/api/auth/callback/oidc?code=…&state=…`) lleva en la query un código de un solo uso. Ikrive no guarda esa query en su log, pero **el log de accesos de un proxy inverso sí la registra** si no lo configuras para omitirla. El código caduca enseguida y no sirve sin la cookie del navegador, pero no lo dejes en logs que compartas.

## Correo (SMTP)

Con un servidor SMTP, cada usuario puede recibir sus avisos por correo: en *Ajustes › Canales de notificación* aparece el tipo **Correo**. También activa [recuperar la contraseña](#recuperar-la-contraseña). Sin las variables `SMTP_*` no se ofrece ninguna de las dos cosas. Sirve tu propio servidor o el de tu proveedor de correo.

Los avisos se envían **siempre a la dirección de la cuenta**, sin poder elegir otra, en texto plano y en el idioma del usuario. Ikrive no verifica las direcciones al registrarse: si tu instancia es pública, cierra los registros con `DISABLE_SIGNUP=true` para que nadie cree una cuenta con el correo de otra persona. Cada usuario puede hacer como mucho 10 pruebas de canal por minuto.

### Ejemplo

En `.env`:

```dotenv
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURITY=starttls
SMTP_USER=ikrive@example.com
SMTP_PASSWORD='una-contraseña-con-$-dentro'
SMTP_FROM=Ikrive <ikrive@example.com>
```

Aplica el cambio con `docker compose up -d`, añade un canal «Correo» en Ajustes y pulsa **Probar**: Ikrive no se conecta al servidor de correo al arrancar, así que un dato equivocado pero con formato válido solo se ve al enviar.

- **Contraseñas con `$`:** escríbelas entre comillas simples. Sin ellas, Docker Compose sustituye lo que sigue al `$` por el valor de una variable.
- **Puerto y cifrado:** si defines solo uno, el otro se deduce. El puerto `465` usa `tls` y cualquier otro, `starttls`. Si tu servidor interno no cifra, pon `SMTP_SECURITY=none`.
- **Certificado:** se comprueba siempre. Si tu servidor usa una CA propia, monta su certificado en el contenedor y define `NODE_EXTRA_CA_CERTS` con su ruta (por ejemplo `NODE_EXTRA_CA_CERTS=/certs/ca.pem`). `SMTP_HOST` debe ser un nombre que figure en el certificado.
- **Contraseñas de aplicación:** si tu proveedor usa verificación en dos pasos, suele pedir una contraseña de aplicación en lugar de la de la cuenta.
- **Espacios en la contraseña:** los del principio y del final de `SMTP_PASSWORD` se ignoran.
- **Servidor sin autenticación:** si el servidor no anuncia que la admite (`AUTH`), Ikrive envía sin autenticarse aunque haya usuario y contraseña.
- **Formato de los nombres:** escribe en punycode (`xn--…`) los dominios con acentos, `SMTP_HOST` sin punto final y el nombre de `SMTP_FROM` sin `@`. Si no, Ikrive no arranca.

### Errores de envío

El último error se ve en el canal, en Ajustes. Solo lleva códigos, porque lo ve cualquier usuario; un envío correcto lo borra.

| Error | Qué significa |
|---|---|
| `SMTP is not configured on this server` | El canal se creó cuando había SMTP y ya no están las variables `SMTP_*`. Al volver a configurarlas, funciona solo |
| `Timeout after 10000 ms` | El servidor no completó el envío en 10 segundos: revisa `SMTP_HOST`, `SMTP_PORT` y el cortafuegos. También pasa con `starttls` en un puerto que espera TLS desde el principio: usa `SMTP_SECURITY=tls` |
| `SMTP STARTTLS failed` | El servidor no acepta STARTTLS. No se ha enviado ni la contraseña ni el mensaje |
| `SMTP 535 5.7.8` (u otro `SMTP 53x`) | Usuario o contraseña incorrectos, o el servidor exige autenticarse |
| `SMTP 550 5.7.1` (u otro `SMTP 55x`) | El servidor rechaza el remitente (`SMTP_FROM`), el destinatario o el mensaje. Muchos solo aceptan como remitente la dirección de `SMTP_USER` |
| `SMTP 4xx` | Rechazo temporal, por ejemplo por un límite de envíos. Ikrive no reintenta ese aviso, que sigue en la campana de la app |
| `SMTP connection failed: ECONNREFUSED` | No hay ningún servidor de correo en ese host y puerto |
| `SMTP connection failed: ENOTFOUND` (o `EDNS`) | El nombre de `SMTP_HOST` no existe o el contenedor no puede resolverlo |
| `SMTP connection failed: ESOCKET` | El certificado del servidor no es válido o, con `tls`, el puerto no usa TLS desde el principio |
| `SMTP connection failed:` con otro código | La conexión se cortó a mitad (`ECONNECTION`), lo que responde no es un servidor SMTP (`EPROTOCOL`) o la autenticación falló sin un código (`EAUTH`) |

Que un envío termine bien significa que tu servidor de correo aceptó el mensaje; si no llega, mira la carpeta de spam y el log de ese servidor.

### Recuperar la contraseña

Con SMTP, el login muestra **He olvidado mi contraseña**: el usuario escribe su correo y recibe un enlace para elegir una nueva. No hay nada más que activar. Sin SMTP el enlace no aparece y sus rutas responden `404`.

- **`BASE_URL`:** el enlace del correo empieza por ella. Si apunta a `localhost` o a una dirección que el usuario no alcanza, el enlace no se abre en su equipo.
- **El enlace** caduca en 1 hora y sirve una sola vez. Al usarlo se cierran todas las sesiones de la cuenta y se anulan sus demás enlaces. Los [tokens de API](api.md), la URL del calendario y los enlaces públicos de los informes siguen funcionando.
- **Límites:** cada cuenta puede tener 3 enlaces vigentes; hasta que se use o caduque alguno, no se envían más y la web no lo dice. Por IP, se admiten 3 peticiones de enlace y 10 cambios de contraseña seguidos; hay que esperar un minuto para repetir. Para que cada usuario tenga su propio cupo, el proxy inverso debe enviar `X-Forwarded-For` con la IP del cliente.
- **Quién no recibe nada:** una cuenta desactivada y una que solo entra con [OIDC](#inicio-de-sesión-con-oidc-sso), que no tiene contraseña. La web muestra siempre el mismo aviso, exista o no la cuenta. Desactivar una cuenta anula también los enlaces que tuviera pendientes.
- **Correos sin verificar:** Ikrive no comprueba que la dirección de una cuenta sea de quien la registró. Quien controle ese buzón puede restablecer la contraseña y entrar en la cuenta, así que conviene revisar que cada usuario tenga bien la suya.
- **Si no llega el correo**, mira el log del servidor: un envío fallido deja `Password reset email could not be sent` y, en `reason`, uno de los errores de la tabla anterior. El usuario no ve el fallo.

## Copias de seguridad

Hay tres formas complementarias: las copias automáticas y la copia del volumen guardan la instancia entera; el export guarda los datos de una cuenta y sirve para moverlos a otra cuenta o instancia.

### Copia del volumen `/data`

El volumen (la carpeta `./data` junto al `docker-compose.yml`) contiene todo:

- `ikrive.db`: la base de datos SQLite (cuentas, sesiones, vehículos, ajustes, notificaciones, enlaces públicos…), y `ikrive.db-wal` e `ikrive.db-shm` si existen: forman parte de la base de datos mientras está abierta.
- `uploads/`: facturas adjuntas y fotos de los vehículos.

Para copiarlo de forma consistente, **para el contenedor**: así SQLite vuelca el WAL y nadie escribe durante la copia.

```bash
docker compose stop
tar -czf ikrive-$(date +%F).tar.gz data
docker compose start
```

Para **restaurar**:

```bash
docker compose stop
rm -rf data && tar -xzf ikrive-AAAA-MM-DD.tar.gz
docker compose start
```

El contenedor se ejecuta como el usuario `node` (uid 1000) y es el dueño de los ficheros de `data`: si tu usuario del host no es el uid 1000, borrar o sustituir la carpeta (`rm -rf data`) puede fallar por permisos y necesitar `sudo` (`sudo rm -rf data`). Después de restaurar con otro usuario, devuelve la carpeta a su dueño con `sudo chown -R 1000:1000 data`. Si la copia es de una versión anterior, las migraciones pendientes se aplican al arrancar.

### Copias automáticas

Con `BACKUP_CRON` configurada, el servidor hace una copia de la instancia en `/data/backups` sin pararse, con el horario que indiques. Por ejemplo, cada día a las 3:00 y conservando las 14 últimas:

```dotenv
BACKUP_CRON=0 3 * * *
BACKUP_RETENTION=14
TZ=Europe/Madrid
```

- Cada copia es un zip `ikrive-backup-AAAAMMDDTHHmmssSSSZ.zip` (fecha y hora en UTC) con `ikrive.db` y la carpeta `uploads/` (facturas, documentos y fotos). La base de datos se copia con la API de copia en caliente de SQLite: la copia es coherente aunque alguien esté escribiendo, y no hace falta parar el contenedor. No incluye `ikrive.db-wal` ni `ikrive.db-shm`: la copia ya es una base completa.
- El horario usa la zona del proceso (`TZ`; UTC si no la fijas). Sin `BACKUP_CRON` no se hace ninguna copia automática, pero puedes [lanzarla a mano](#lanzar-los-jobs-a-mano).
- Después de cada copia correcta se borran las más antiguas hasta dejar `BACKUP_RETENTION` (7 por defecto). Solo se tocan los ficheros `ikrive-backup-*.zip`: puedes guardar otros ficheros en la carpeta.
- Mientras se escribe, el zip se llama `….zip.partial` y solo toma su nombre final cuando está completo. Si una copia falla, se borran sus ficheros a medias, no se borra ninguna copia anterior y los **administradores** reciben una notificación «Copia de seguridad fallida» en la app y por sus canales (como mucho una al día). El siguiente intento se hace con normalidad.
- No incluye la configuración: guarda aparte tu `.env` (sobre todo `AUTH_SECRET`; si cambia, se cierran todas las sesiones).

**Espacio en disco:** cada copia duplica `uploads/`, así que con `BACKUP_RETENTION=7` las copias pueden ocupar hasta ocho veces lo que ocupan tus adjuntos. **Una copia en el mismo disco no te protege si ese disco falla:** monta `/data/backups` en otro disco y sácalas también del servidor (con `rsync`, `rclone` o tu herramienta habitual). Por ejemplo, en `docker-compose.yml`:

```yaml
    volumes:
      - ./data:/data
      - /mnt/otro-disco/ikrive-backups:/data/backups
```

La carpeta del host tiene que poder escribirla el uid 1000 (`sudo chown 1000:1000 /mnt/otro-disco/ikrive-backups`).

### Restaurar una copia automática

1. Para el contenedor y aparta la carpeta `data` actual (no la borres hasta comprobar que la restauración funciona).
2. Extrae el zip en una carpeta `data` vacía.
3. Si quieres conservar las copias (y no tienes `/data/backups` montada aparte), vuelve a ponerlas en `data/backups`.
4. Devuelve la carpeta al uid 1000 y arranca.

```bash
docker compose stop
mv data data.old
mkdir data
unzip data.old/backups/ikrive-backup-AAAAMMDDTHHmmssSSSZ.zip -d data
mv data.old/backups data/backups   # opcional: conservar las copias
sudo chown -R 1000:1000 data
docker compose start
```

Arranca con los mismos datos y adjuntos que había al hacer la copia, con la misma `AUTH_SECRET` de tu `.env`. Si la copia es de una versión anterior, las migraciones pendientes se aplican al arrancar.

### Export e import por usuario

Cada usuario puede descargar sus datos en *Ajustes › Descargar mis datos* (`GET /api/me/export`): un zip con `data.json` (ajustes, vehículos, lecturas del odómetro, mantenimientos, programaciones, repostajes, otros gastos, documentos y canales de notificación) y los ficheros de las facturas, de los documentos y las fotos.

Para restaurarlo, en otra cuenta o en otra instancia, usa *Ajustes › Importar datos*:

- Los datos se **añaden** a la cuenta: no se borra ni se modifica nada de lo que ya tiene.
- La moneda y las unidades del export deben coincidir con las de los ajustes de la cuenta.
- El zip no puede superar `IMPORT_MAX_MB` (ni su contenido descomprimido) y cada fichero sigue limitado por `MAX_UPLOAD_MB`.
- Un mismo export no se importa dos veces en la misma cuenta: el segundo intento se rechaza (`409`) con el aviso «Este export ya se importó en tu cuenta».
- Cada dato debe cumplir los mismos límites que al crearlo: si alguno no los cumple, se rechaza el import entero (`400`) sin guardar nada.
- Importa el zip en la misma versión de Ikrive o en una posterior. En una anterior a v0.4.0 se pierden sin aviso los otros gastos y los documentos con sus archivos; en v0.4.0, los gastos recurrentes se importan como gastos normales, también sin aviso. Una versión sin canales de correo (v0.5.0 o anterior) rechaza con `400` un zip que tenga alguno: bórralo antes de exportar. Y v0.5.0 o anterior no conoce el campo `energy` de los repostajes: importa las cargas de un híbrido enchufable como combustible, con los kWh como litros o galones y sin aviso.

Para traer el historial de otra app (Fuelio, Drivvo, LubeLogger o un CSV cualquiera) a un vehículo, usa *Ajustes › Importar desde otra app*, con vista previa antes de guardar.

El export **no sustituye** a la copia del volumen: no incluye la cuenta ni su contraseña, las sesiones, las notificaciones recibidas, los enlaces públicos de los informes ni la URL del calendario. Los tokens de los canales de notificación no se exportan, así que los canales que tenían token no se importan: vuelve a crearlos en Ajustes. Los canales de correo sí se importan, sin ninguna dirección: envían a la de la cuenta que los importa.

## Exposición a internet

Ikrive funciona entero en tu red local. Solo necesitas exponerlo a internet si quieres compartir el **enlace público del informe de venta** con un comprador o suscribirte al **calendario** desde un servicio externo como Google Calendar. Las rutas que se sirven sin sesión son:

- `/api/public/reports/:token`: el informe de venta compartido (con el token del enlace).
- `/api/calendar/:file`: el feed iCal de los próximos mantenimientos (con el token privado del usuario).
- `/api/auth/*`: el registro y el inicio de sesión. Con OIDC configurado incluye `/api/auth/oidc/login` (también el de la app, `?client=app`), `/api/auth/callback/oidc`, `/api/auth/oidc/complete`, `/api/auth/oidc/link` (vincular la cuenta desde Ajustes, con sesión) y `/api/auth/oidc/exchange` (la app canjea el código de un solo uso por su sesión). Cada una admite 20 peticiones por minuto y por IP. Ikrive no guarda su query en el log, pero el log de accesos de un proxy inverso sí la registra si no lo configuras. Con SMTP incluye `/api/auth/request-password-reset` y `/api/auth/reset-password`, para [recuperar la contraseña](#recuperar-la-contraseña); el token del enlace va en el cuerpo de la petición, no en la URL.
- `/api/public/auth-config`: si hay login con OIDC disponible, el nombre del proveedor y si se puede recuperar la contraseña (`passwordReset`), sin ningún secreto.
- `/api/health`: el estado y la versión de la instancia.
- `/api/docs` y `/api/openapi.json`: la [documentación de la API](api.md#referencia-de-la-api), sin ningún dato de los usuarios.

El resto de la API exige sesión (cookie o token de la app) o un [token personal de API](api.md#crear-un-token).

La [app de Android](mobile.md) necesita llegar al servidor desde el móvil: en casa le basta la LAN; fuera, una VPN o el proxy inverso con HTTPS de abajo.

### Proxy inverso con HTTPS

Pon un proxy inverso con HTTPS delante del contenedor y fija `BASE_URL` a la URL pública exacta (`BASE_URL=https://ikrive.example.com`). Con [Caddy](https://caddyserver.com/), que obtiene el certificado solo, basta con:

```caddy
ikrive.example.com {
	reverse_proxy ikrive:3000
}
```

(si Caddy corre fuera de la red de compose, usa `127.0.0.1:3000`). Nginx o Traefik sirven igual: reenvía el tráfico a `ikrive:3000` y pasa las cabeceras `Host`, `X-Forwarded-Proto` y `X-Forwarded-For`.

La API confía en las cabeceras del proxy (`trustProxy`) para saber la IP del cliente, que es la que cuenta en los límites de peticiones (por ejemplo, del inicio de sesión y de los enlaces públicos). Por eso:

- **El proxy tiene que sobrescribir `X-Forwarded-For`** con la IP real del cliente, no añadirla a la que envíe el cliente. Caddy y Traefik lo hacen por defecto; en Nginx usa `proxy_set_header X-Forwarded-For $remote_addr;`. Si no, cualquiera puede inventarse la cabecera y saltarse los límites por IP.
- **No expongas el puerto `3000` directamente** a internet: publícalo solo para el proxy (por ejemplo `127.0.0.1:3000:3000` en `ports`, o quita `ports` si el proxy está en la misma red de compose).

Los enlaces públicos se revocan desde la web, en el informe de venta del vehículo, y la URL del calendario se puede regenerar en Ajustes. Si un administrador desactiva una cuenta, sus enlaces públicos y su calendario dejan de servirse.

### Si `BASE_URL` es local

Con una `BASE_URL` local (`localhost`, una IP privada o de Tailscale, un nombre sin dominio o acabado en `.local`) todo funciona en tu red, pero los enlaces públicos que genera Ikrive no se pueden abrir desde fuera: la web lo avisa al compartir el informe. En ese caso, descarga el PDF y envíalo.

Si solo quieres acceder tú desde fuera de casa, una VPN como Tailscale o WireGuard es una alternativa privada que no expone nada a internet, aunque los enlaces públicos seguirán sin funcionar para terceros.

## Lanzar los jobs a mano

Los jobs `reminders` (recordatorios de mantenimiento), `odometer-nudge` (aviso semanal de kilometraje) y `recurring-expenses` (crea los gastos recurrentes que tocan y avisa de cada uno) se ejecutan cada hora. Para probar la instalación sin esperar, se pueden lanzar a mano. Aplican las mismas reglas que el planificador: solo avisan a los usuarios que ya han pasado su hora de recordatorio (y, en `odometer-nudge`, en su día elegido), y no repiten avisos ni gastos ya creados. Funcionan aunque `REMINDERS_ENABLED=false`. `recurring-expenses` se puede lanzar desde el contenedor mientras corre el servidor: no duplica gastos.

El job `backup` hace una [copia de seguridad](#copias-automáticas) en el momento, aunque `BACKUP_CRON` no esté configurada, y aplica `BACKUP_RETENTION`.

Ambas formas devuelven un resumen en JSON:

- `reminders` y `odometer-nudge`: `{"job":"reminders","evaluated":1,"created":1,"failed":0}` (entradas evaluadas, notificaciones creadas y envíos por canal que fallaron).
- `recurring-expenses`: `{"job":"recurring-expenses","evaluated":1,"created":1,"failed":0}` (gastos recurrentes evaluados, gastos creados y envíos por canal que fallaron).
- `backup`: `{"job":"backup","file":"ikrive-backup-20261214T030000000Z.zip","sizeBytes":123456,"attachments":3,"deleted":0}` (nombre del zip en `/data/backups`, su tamaño en bytes, ficheros de `uploads/` que incluye y copias antiguas borradas por la retención).

**Desde el contenedor** (sin credenciales; aplica las migraciones pendientes):

```bash
docker compose exec ikrive node dist/job.js reminders
docker compose exec ikrive node dist/job.js odometer-nudge
docker compose exec ikrive node dist/job.js recurring-expenses
docker compose exec ikrive node dist/job.js backup
```

No lances `node dist/job.js backup` mientras el servidor esté haciendo una copia programada: son procesos distintos, no se coordinan y uno puede borrar los ficheros a medias del otro y hacerlo fallar. Por HTTP no pasa: lo hace el propio servidor.

**Por HTTP**, con la sesión de la cuenta de administrador (copia la cookie `better-auth.session_token`, o `__Secure-better-auth.session_token` con HTTPS, desde las herramientas del navegador):

```bash
curl -X POST https://ikrive.example.com/api/admin/jobs/reminders/run \
  -H 'Cookie: __Secure-better-auth.session_token=<valor>'
```

Responde `401` sin sesión, `403` si la cuenta no es de administrador y `404` si el job no existe. `backup` responde `409` si el servidor ya está haciendo una copia (no se hace otra ni se avisa a nadie) y `500` si la copia falla (los administradores reciben la notificación de copia fallida).
