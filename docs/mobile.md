# App móvil

Ikrive tiene una app para **Android**: la misma web empaquetada con [Capacitor](https://capacitorjs.com/) en una APK. Se conecta a tu instancia («Mi servidor») con un token de sesión o guarda los datos solo en el móvil («En este teléfono»). En **iPhone** se usa la web instalada como PWA.

## Instalar la APK en Android

1. Descarga de la [página de Releases](https://github.com/alvarotloc/ikrive/releases) los dos ficheros de la versión: `ikrive-vX.Y.Z.apk` y `ikrive-vX.Y.Z.apk.sha256`.
2. Comprueba que la APK no se ha alterado (en un ordenador, con los dos ficheros en la misma carpeta):

   ```bash
   sha256sum -c ikrive-vX.Y.Z.apk.sha256
   # ikrive-vX.Y.Z.apk: OK
   ```

3. Pásala al móvil y ábrela. Android pedirá permiso para **instalar apps de orígenes desconocidos** para la app con la que la abres (Archivos, Chrome…): concédelo solo para esa instalación (*Ajustes › Aplicaciones › Acceso especial › Instalar apps desconocidas*).
4. Para actualizar, instala la APK de la versión nueva encima: se conservan el servidor y la sesión. Con «Mi servidor», actualiza antes el servidor. Todas las APK de las Releases están firmadas con la misma clave; una APK firmada con otra clave (por ejemplo, una compilada por ti) no se instala encima, hay que desinstalar antes.

## Conectar con tu servidor

Al abrir la app, elige **Mi servidor** y escribe la dirección de tu instancia, la misma que abres en el navegador (`BASE_URL`). Sin `http://` ni `https://` se prueba con `https://`. La app pide `GET /api/health` y solo guarda la dirección si responde un Ikrive; después muestra el login de esa instancia. Para cambiar de servidor, usa «Cambiar servidor» en el login (si tienes sesión, cierra sesión antes) o en la pantalla «Sin conexión».

Si tu servidor tiene configurado el inicio de sesión con OIDC (SSO), el login muestra también el botón **Entrar con** tu proveedor: se abre en el navegador del sistema y vuelves a la app con **Abrir la app**. Configuración en [Inicio de sesión con OIDC](self-hosting.md#inicio-de-sesión-con-oidc-sso).

Si tu servidor puede enviar correo, el login ofrece también **He olvidado mi contraseña**. El enlace que recibes se abre en el navegador, no en la app: elige allí la contraseña nueva y vuelve a la app para iniciar sesión con ella. Detalles en [Recuperar la contraseña](self-hosting.md#recuperar-la-contraseña).

### CORS: `TRUSTED_ORIGINS`

La app de Android se sirve desde el origen `https://localhost` y llama a tu servidor con CORS. El servidor solo le responde si ese origen está en [`TRUSTED_ORIGINS`](self-hosting.md#variables-de-entorno). El valor por defecto ya lo incluye:

```dotenv
TRUSTED_ORIGINS=capacitor://localhost,https://localhost
```

Si lo cambiaste, añade `https://localhost`. Si falta, la app dice que el servidor **no responde** aunque sea alcanzable (el navegador de la app bloquea la respuesta).

Por lo mismo, si escribes la dirección de algo que no es Ikrive (el router, otra web), normalmente verás **no responde** y no «no es un servidor de Ikrive»: esa web no envía cabeceras CORS para `https://localhost` y la app no llega a leer su respuesta.

### El servidor tiene que ser alcanzable desde el móvil

- En casa, por la IP o el nombre de la LAN (`http://192.168.1.10:3000`).
- Fuera de casa, con una VPN (WireGuard, Tailscale…) o exponiendo la instancia con un [proxy inverso con HTTPS](self-hosting.md#proxy-inverso-con-https).

### HTTP o HTTPS

La app acepta servidores `http://` porque en una LAN es habitual no tener certificado. Pero **con `http://` la contraseña y el token de sesión viajan en claro** por la red: la app lo avisa al escribir la dirección. Usa HTTPS (proxy inverso) o una VPN siempre que el tráfico salga de tu red de confianza.

## En este teléfono (sin servidor)

Al abrir la app, elige **En este teléfono**: entras directamente al panel, sin cuenta, sin login y sin conexión. Los datos se guardan en una base SQLite dentro de la app (sin cifrar) y nunca salen del móvil. La app recuerda el modo: al volver a abrirla entra directamente.

- **Qué funciona:** ajustes, vehículos (alta, edición, archivar, vender, borrar), foto del vehículo, lecturas de km, repostajes, mantenimientos con sus facturas (PDF, JPG, PNG o WebP, hasta 20 MB), reglas de mantenimiento, otros gastos (también recurrentes), documentos con caducidad y sus archivos (los mismos formatos y límites que las facturas), gasto y estadísticas, con las mismas reglas que el servidor (no se puede retroceder el kilometraje, fechas futuras, etc.).
- **Importar desde otra app:** *Ajustes › Importar desde otra app* trae a un vehículo un CSV de Fuelio, Drivvo, LubeLogger o cualquier CSV (hasta 5 MiB), con la misma vista previa y las mismas reglas que con servidor. Elige el fichero desde el gestor de archivos de Android. Un historial largo se importa en segundos (en una prueba en un móvil Android, 3000 repostajes tardaron unos 3 s).
- **Fotos, facturas y archivos de documentos:** se guardan en el almacenamiento privado de la app (no necesita permisos y ninguna otra app las ve). La foto se endereza, se reduce a 1600 px y se guarda en WebP en el propio móvil, como haría el servidor; las facturas y los archivos de los documentos se guardan tal cual. Borrar una factura o un archivo, un mantenimiento, un documento o un vehículo borra también sus ficheros. Desinstalar la app o borrar sus datos en Android los elimina.
- **Recordatorios y aviso de km:** la campana funciona igual que con servidor (listar, marcar uno o todos como leídos). Como no hay servidor que los revise cada hora, la app revisa los planes vencidos o próximos, los documentos a punto de caducar o caducados, los gastos recurrentes que toca crear y el aviso semanal de km **al abrirla, al volver a ella y cada minuto mientras está abierta**, con las mismas reglas que el servidor y tu **día del aviso de km** y **hora de los recordatorios** (*Ajustes*, en tu zona horaria). Cada aviso se guarda una sola vez. Los avisos nuevos salen también como notificación de Android (ver [Calendario y notificaciones](#calendario-y-notificaciones)); la primera vez, lo que ya estaba pendiente aparece en la campana pero no como notificación. **Con la app cerrada no se revisa nada:** si no la abres el día del aviso de km, esa semana no hay aviso; los de planes llegan cuando la abras, y los gastos recurrentes pendientes se crean entonces. No hay canales de notificación.
- **Exportar e informe de venta:** «Descargar mis datos» genera el mismo zip que el servidor, con todos los datos (también otros gastos y documentos), fotos, facturas y archivos de los documentos; se puede importar en una instancia de Ikrive para pasar del teléfono a un servidor. El **informe de venta** se genera en PDF en el propio teléfono, con las facturas anexadas (hasta 25 MB de anexos).
- **Qué no está:** importar un zip (el import de CSV sí está) y los enlaces públicos del informe de venta; no aparecen. Lo que solo tiene sentido con servidor tampoco: cuenta, administración de usuarios, canales de notificación, feed iCal, tokens de API y copias de seguridad automáticas. «Añadir al calendario» sí funciona; el evento no lleva el enlace a la ficha del vehículo, que fuera de la app no abriría nada.
- **Cambiar de modo:** el botón **Cambiar de modo** (donde estaría «Cerrar sesión») vuelve a la pantalla de inicio. Los datos del teléfono **no se borran**: al elegir otra vez «En este teléfono» siguen ahí. Conectar un servidor en «Mi servidor» apaga el modo local, pero tampoco borra esos datos.
- **Copia de seguridad:** los datos solo están en el móvil; el zip de «Descargar mis datos» sirve como copia (guárdalo fuera del teléfono desde la hoja de compartir). No se puede importar en el propio teléfono: para recuperarlo, impórtalo en un servidor. Desinstalar la app o borrar sus datos en Android los elimina.

## iPhone: la PWA

No hay app para iOS. Abre tu instancia en **Safari**, pulsa **Compartir › Añadir a pantalla de inicio** y se instala como app (PWA) con su icono, a pantalla completa y con la caché sin conexión. Usa la sesión normal de la web, sin `TRUSTED_ORIGINS`.

## Ficheros

- **Descargar** (una factura, el export en zip de «Descargar mis datos» o el informe de venta) abre la **hoja de compartir** de Android con el fichero y su nombre: desde ella lo guardas en Archivos o Drive, lo envías por correo o mensajería, etc. Si la cierras sin elegir nada, no pasa nada.
- **Abrir una factura PDF** la muestra con el **visor** de PDF del sistema, fuera de la app; al volver, la app sigue donde estaba. Hace falta tener instalada una app que lea PDF (Google Drive, el visor del fabricante…); si no hay ninguna, la app avisa con «No se ha podido abrir el archivo».
- **Cámara.** La foto del vehículo (al editarlo), las facturas de un mantenimiento y los archivos de un documento (en el alta, al renovarlo y en «Archivos») ofrecen **Hacer foto**, que abre la cámara del teléfono; la foto se sube igual que una imagen elegida, con los mismos límites y avisos, con servidor y en el modo «En este teléfono». La primera vez, Android pide permiso para usar la cámara. Si lo deniegas (o marcaste «No volver a preguntar»), la app avisa de que no tiene permiso y de que puedes activarlo en *Ajustes › Aplicaciones › Ikrive › Permisos*; mientras, **Elegir de la galería** y **Subir facturas** (**Añadir facturas** en el alta de un mantenimiento) siguen funcionando con imágenes y archivos ya guardados. Cada foto hecha así se guarda en la carpeta de la app (`Android/data/com.ikrive.app/files/Pictures`) mientras la app sigue abierta, para que puedas reintentar una subida que falló; la app las borra la siguiente vez que arranca.
- **Si Android cierra la app con la cámara abierta.** Algunos móviles (por ejemplo, los HONOR y Huawei con poca memoria libre) cierran la app en cuanto se abre la cámara. Al pulsar **Hacer foto**, la app apunta en su almacenamiento privado a dónde va la foto; si al volver arranca de nuevo, recupera la foto de la carpeta de la cámara y la lleva a su sitio, con servidor y en el modo «En este teléfono»:
  - **Foto del vehículo:** se abre la edición del vehículo y la foto se sube como siempre. Se pierden los cambios del formulario que no habías guardado.
  - **Factura de un mantenimiento:** se abre la ficha del vehículo con las facturas de ese mantenimiento y la foto se sube.
  - **Alta de un mantenimiento:** se abre el formulario con los campos como los dejaste y la foto como factura pendiente; no se guarda nada hasta que pulsas **Guardar**. Las otras facturas que ya habías añadido se pierden, y la app te avisa para que las vuelvas a añadir.
  - **Documentos:** en «Archivos», la foto se sube; en el alta o la renovación, se abre el formulario con sus valores y la foto como archivo pendiente, sin guardar nada, y con el mismo aviso si había otros archivos pendientes.

  Si la sesión con el servidor ha caducado, la foto se recupera después de entrar. Si no se puede recuperar (cancelaste la cámara, el vehículo, el mantenimiento o el documento ya no existen, o cambiaste de modo), la app avisa con «No se ha podido recuperar la foto de la cámara» y no abre nada. La foto recuperada se queda en `Pictures` hasta el siguiente arranque, que la borra como las demás.

La app no pide permisos de almacenamiento: los ficheros se preparan en su caché, que Android vacía cuando necesita espacio.

## Calendario y notificaciones

- **Calendario del teléfono.** En una regla de mantenimiento o en un documento con fecha de vencimiento, «Añadir al calendario» ofrece Google Calendar, Outlook (se abren en el navegador) y **Calendario del teléfono** en lugar de «Descargar .ics». Esta última abre la pantalla de nuevo evento de tu app de calendario con el evento de día completo ya relleno (título, descripción y, con servidor, enlace a la ficha del vehículo); eliges la cuenta y guardas. La app no pide permisos de calendario. Si no hay ninguna app de calendario, avisa con «No se ha podido abrir el calendario del teléfono».
- **Notificaciones.** La primera vez que entras con tu cuenta (o en el modo «En este teléfono»), la app pide permiso para mostrar notificaciones (Android 13 o posterior) una sola vez. Con el permiso concedido, cada aviso nuevo de la campana sale también como notificación de Android, sin repetirse; los avisos que ya tenías al instalarla no se notifican. Tocar la notificación abre la app en la pantalla del aviso (el vehículo o la página que enlaza) y lo marca como leído; si el aviso ya no existe o la sesión ha caducado, la app se abre en su pantalla de siempre.
- **Ajustes › Notificaciones del teléfono** muestra el estado del permiso. Si aún no lo has decidido, el botón «Permitir notificaciones» lo vuelve a pedir; si lo denegaste, actívalo en *Ajustes › Aplicaciones › Ikrive › Notificaciones* de Android. Sin permiso la app funciona igual y los avisos siguen en la campana.
- **Solo con la app abierta.** Las notificaciones salen de la consulta periódica de la campana (cada 60 s), así que llegan mientras la app está abierta o en la primera consulta al volver a abrirla. Para recibir los avisos con la app cerrada, añade un canal en *Ajustes › Canales de notificación* (ntfy, Gotify, Apprise, webhook o, si el servidor tiene SMTP, correo): los envía el servidor aunque el móvil no tenga la app abierta. En el modo «En este teléfono» no hay canales ni servidor: los avisos solo se revisan con la app abierta o al volver a ella.

## Limitaciones conocidas

- En el modo «En este teléfono» no hay import de un zip ni enlaces públicos del informe de venta (ver [En este teléfono](#en-este-teléfono-sin-servidor)). Sus recordatorios solo se revisan con la app abierta, y los eventos de «Añadir al calendario» no llevan el enlace a la ficha del vehículo.
- Las notificaciones del teléfono solo llegan con la app abierta (ver [Calendario y notificaciones](#calendario-y-notificaciones)); con la app cerrada, usa los canales de notificación.
- La pantalla de arranque es la de Capacitor.

## Publicar una versión (mantenedores)

El workflow `Release` (`.github/workflows/release.yml`), al empujar un tag `vX.Y.Z`, compila la APK de release, la firma con `apksigner` y sube `ikrive-vX.Y.Z.apk` y su `.sha256` a la GitHub Release del tag (la crea si no existe). `versionName` es el tag sin `v` y `versionCode` `X·10000 + Y·100 + Z` (minor y patch menores de 100). Si falta algún secreto de firma, el job falla antes de compilar.

### Notas de la release

Las notas de la GitHub Release son la sección `## [X.Y.Z]` de `CHANGELOG.md`, sin la cabecera e incluido su apartado «Antes de actualizar» si lo tiene; los enlaces relativos apuntan a los ficheros del tag en GitHub. Si la release ya existe, sus notas se sustituyen por las del CHANGELOG: para cambiarlas, edita el CHANGELOG. **Si el CHANGELOG no tiene sección para la versión del tag (o está vacía), el workflow falla antes de publicar la imagen y la APK.** Para ver en local las notas que se publicarán:

```bash
node apps/mobile/scripts/release-notes.mjs vX.Y.Z
GITHUB_REPOSITORY=alvarotloc/ikrive node apps/mobile/scripts/release-notes.mjs vX.Y.Z   # con los enlaces absolutos
```

### Clave de firma (una vez)

```bash
keytool -genkeypair -v -keystore ikrive-release.jks -alias ikrive \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 ikrive-release.jks > ikrive-release.jks.b64
```

El keystore es PKCS12: la clave usa la misma contraseña que el almacén. **Guarda el `.jks` y su contraseña fuera del repositorio y con copia de seguridad**: si se pierden, las APK nuevas no se podrán instalar encima de las antiguas. Los `*.jks` y `*.keystore` están en `.gitignore`.

### Secretos del repositorio

En *Settings › Secrets and variables › Actions*:

| Secreto | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Contenido de `ikrive-release.jks.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | Contraseña del almacén |
| `ANDROID_KEY_ALIAS` | `ikrive` (el `-alias` de `keytool`) |
| `ANDROID_KEY_PASSWORD` | Contraseña de la clave (en PKCS12, la misma que la del almacén) |

### Compilar en local

Requisitos: JDK 21 y el SDK de Android (`ANDROID_HOME`).

```bash
pnpm --filter @ikrive/mobile build:web            # build nativo de la web (sin PWA) en apps/web/dist-native
pnpm --filter @ikrive/mobile exec cap sync android
cd apps/mobile/android && ./gradlew assembleDebug  # app/build/outputs/apk/debug/app-debug.apk
```

En cada PR que toca `apps/mobile`, `apps/web`, `packages/db`, el lockfile o `ci.yml`, el CI compila esta APK debug y la deja como artefacto `ikrive-debug-apk`.

### Probar en un dispositivo

Para comprobar la recuperación de la foto cuando Android cierra la app con la cámara abierta, con el móvil conectado por USB y la depuración activada:

1. Instala la APK debug: `adb install -r app-debug.apk`.
2. En cada destino (la foto del vehículo al editarlo, las facturas de un mantenimiento y el alta de un mantenimiento con algún campo relleno), pulsa **Hacer foto**. Con la cámara delante, cierra la app con `adb shell am kill com.ikrive.app` y comprueba con `adb shell pidof com.ikrive.app` que no queda proceso (sin salida).
3. Haz la foto y acéptala. La app arranca de nuevo y la foto tiene que llegar a su sitio: subida en la foto del vehículo y en las facturas, y como factura pendiente en el alta, que se guarda con **Guardar**.
4. Mira la carpeta de la cámara con `adb shell ls /sdcard/Android/data/com.ikrive.app/files/Pictures`: la foto sigue ahí hasta el siguiente arranque, que la borra.
5. Repite los pasos con servidor y en el modo «En este teléfono».
6. Repite el paso 2 y **cancela** la cámara en lugar de hacer la foto: al volver, la app avisa con «No se ha podido recuperar la foto de la cámara».

Si la app no llega a cerrarse o se cierra por otro motivo, `adb shell dumpsys activity exit-info com.ikrive.app` muestra por qué terminó cada proceso.
