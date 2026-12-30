# Changelog

Todos los cambios relevantes de Ikrive se documentan en este fichero.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/).

## [Unreleased]

### Added

- **Cambiar la contraseña** (*Ajustes › Contraseña*, en la web y en la app con servidor): pide la actual y la nueva, de 8 a 128 caracteres. Al cambiarla se cierra la sesión en los demás dispositivos y se mantiene en el que la cambia. Los tokens de API siguen funcionando. La tarjeta no aparece en las cuentas que solo entran con OIDC ni en el modo «En este teléfono».
- **Avisos por correo:** con un servidor SMTP configurado con las variables `SMTP_*` ([guía](docs/self-hosting.md#correo-smtp)), *Ajustes › Canales de notificación* ofrece el tipo **Correo**, que envía cada aviso a la dirección de la cuenta, en texto plano y en el idioma del usuario. Sin SMTP no se ofrece. Una configuración incompleta o no válida impide arrancar. Solo con servidor.
- **Recuperar la contraseña:** con SMTP configurado, el login (web y app con servidor) ofrece **He olvidado mi contraseña**, que envía a la dirección de la cuenta un enlace de un solo uso que caduca en 1 hora. Al usarlo se cierran todas las sesiones; los tokens de API siguen funcionando. La respuesta es la misma exista o no la cuenta. Las cuentas desactivadas y las que solo entran con OIDC no reciben nada. Más en la [guía](docs/self-hosting.md#recuperar-la-contraseña).
- **Cargas en los híbridos enchufables (API):** cada repostaje indica en `energy` si es combustible (`fuel`) o una carga en kWh (`electricity`). Un `plugin_hybrid` admite las dos; un eléctrico, solo `electricity`, y el resto, solo `fuel`: otra combinación responde `400`. Sin el campo, un repostaje nuevo toma `electricity` en un eléctrico y `fuel` en los demás, y uno editado conserva la que tenía. Los repostajes ya guardados no cambian de cantidad ni de precio: los de los eléctricos quedan como `electricity` y el resto, incluidos los de los híbridos enchufables, como `fuel`.
- **Cargas en los híbridos enchufables (web y app):** el formulario de repostaje pregunta si es **Combustible** o **Carga eléctrica** y usa la unidad de cada uno (litros o galones, o kWh), y la lista indica qué es cada repostaje. Las estadísticas muestran por separado el consumo medio y el gráfico de consumo del combustible y de las cargas, y desglosan su coste. También en el modo «En este teléfono». Los demás vehículos no cambian.
- Las cargas de un híbrido enchufable que quedaron apuntadas como combustible se corrigen al editar el repostaje: marca **Carga eléctrica** y guarda; la cantidad y los precios se conservan.
- Las estadísticas de un híbrido enchufable separan en `byEnergy` el consumo, el gasto y el coste por distancia del combustible y de las cargas. `consumption` y `consumptionBySegment` son los del combustible, y los importes `fuel` suman ambos. En los demás vehículos `byEnergy` es `null`.
- Al importar un CSV en un híbrido enchufable, los repostajes eléctricos de Drivvo y los ficheros con `sourceUnits.quantity: "kwh"` se guardan como cargas.
- **Mantenimientos sugeridos:** al crear un vehículo, y desde **Ver sugerencias** en *Próximos mantenimientos* de su ficha, se ofrece una lista de reglas (aceite, filtros, frenos, neumáticos, ITV…) según el tipo de vehículo y el combustible. Ninguna viene marcada y el paso se puede omitir; antes de añadirlas se pueden cambiar los intervalos y la última vez que se hizo, que si se deja vacía cuenta desde hoy. Los intervalos son orientativos: manda siempre el manual del fabricante. En servidor y en el modo «En este teléfono».
- `GET /api/config` indica en `emailEnabled` si el servidor puede enviar correo, y `GET /api/public/auth-config`, en `passwordReset`, si se puede recuperar la contraseña.

### Changed

- El botón **Probar** de los canales de notificación admite como mucho 10 pruebas por minuto y usuario, sea cual sea el tipo de canal; a partir de ahí la API responde `429`.
- El export incluye los canales de correo, sin ninguna dirección. Una versión anterior rechaza un zip que tenga alguno.
- El export incluye la `energy` de cada repostaje. Una versión anterior importa las cargas como combustible, **sin ningún aviso**. Un zip antiguo se sigue importando, con la energía que corresponde a cada vehículo.
- Cambiar el tipo de combustible de un híbrido enchufable a uno que no admite la energía de alguno de sus repostajes responde `400` y no cambia nada: antes hay que corregir la `energy` de esos repostajes o borrarlos. El formulario del vehículo explica en el campo qué repostajes lo impiden.
- Dependencias con vulnerabilidades conocidas actualizadas a versiones corregidas.

## [0.5.0] - 2026-12-17

Copias de seguridad automáticas, tokens y documentación de la API, gastos recurrentes y avisos que se adelantan según tu ritmo de km. Cierra la fase de fiabilidad e integración.

### Antes de actualizar

- **Si usas la app de Android con «Mi servidor», actualiza el servidor antes que la app.** Con la app v0.5.0 y un servidor v0.4.0, la ficha de un vehículo que tenga otros gastos da error al abrirse. En el modo «En este teléfono» no te afecta.
- **Un zip exportado con v0.5.0 pierde los gastos recurrentes en una versión anterior.** Si lo importas en una instancia con v0.4.0, los gastos se conservan, pero **sin ningún aviso** dejan de ser recurrentes y no se crean los siguientes. No se soporta volver a una versión anterior: guarda la [copia del volumen](docs/self-hosting.md#copia-del-volumen-data) de antes de actualizar si quieres poder hacerlo.
- **Puedes recibir avisos de mantenimiento nuevos tras actualizar.** Algunos planes por km que estaban «Al día» pueden pasar a «Próximo» por la fecha estimada a tu ritmo actual, y avisan una vez.

### Added

#### Copias de seguridad automáticas

- Con `BACKUP_CRON` configurada, el servidor guarda en `/data/backups` un zip con la base de datos y los adjuntos sin pararse, y conserva las `BACKUP_RETENTION` más recientes (7 por defecto). Sin `BACKUP_CRON` no se hace ninguna copia automática. Solo con servidor.
- Si una copia falla, los administradores reciben un aviso en la app y por sus canales.
- También se puede lanzar a mano con el job `backup`. Cómo configurarlas y restaurarlas, en [docs/self-hosting.md](docs/self-hosting.md#copias-automáticas).

#### Gastos recurrentes

- En el formulario de *Otros gastos*, la casilla **Gasto recurrente** pide cada cuántos meses se repite (de 1 a 120) y, opcionalmente, hasta cuándo. La lista marca los gastos recurrentes con su intervalo y la siguiente fecha («Sin más repeticiones» cuando ya terminó).
- Cuando llega la fecha se crea solo un gasto igual, a tu hora de aviso, y se avisa en la app y por tus canales («Gasto recurrente registrado»). Marcar como recurrente un gasto antiguo no crea los periodos pasados; quitar la recurrencia o borrar el gasto deja de crear más y conserva los ya creados.
- **Renovar un documento con su coste**: el diálogo «Renovar documento» tiene un campo opcional para el coste. Si se rellena, se añade también a *Otros gastos* con fecha de hoy, la categoría propuesta según el tipo de documento (seguro → Seguro, permiso → Impuestos, ITV y otros → Varios), el título del documento y, si se marca, como gasto recurrente; todo se puede cambiar antes de guardar. Si un gasto recurrente anterior ya cubre ese documento, deja el coste vacío para no duplicarlo. Si el gasto no se puede añadir, la renovación se conserva y un aviso pide añadirlo desde *Otros gastos*.
- Con servidor, el job `recurring-expenses` corre cada hora con `REMINDERS_ENABLED` y se puede lanzar a mano; si el servidor estuvo parado, crea los gastos que falten (hasta 24 por gasto en cada ejecución). La API devuelve la siguiente fecha en `nextRecurrenceDate`.
- El export y el import conservan la recurrencia, y los zips de versiones anteriores se siguen importando.
- Funciona con servidor y en el modo «En este teléfono».

#### API e integraciones

- **Tokens de API personales** (*Ajustes › Tokens de API*, en la web y en la app con servidor): tokens de larga duración para scripts e integraciones, que se crean, se ven (nombre, creación, último uso y caducidad) y se revocan desde Ajustes o con `POST`, `GET` y `DELETE /api/me/api-tokens`. El valor solo se muestra al crearlo, pueden caducar entre 1 y 365 días después y dejan de funcionar si se revocan o se desactiva la cuenta.
- Se usan con `Authorization: Bearer ikv_…` y actúan como su usuario en sus datos, nunca en las rutas de administración, de la cuenta o de gestionar tokens.
- **Documentación de la API**: cada instancia sirve en `/api/openapi.json` la especificación OpenAPI 3.1 de su API y en `/api/docs` una página de referencia (Swagger UI) para probar las peticiones con un token, sin cargar nada de fuera. La tarjeta *Tokens de API* enlaza a esa página (en la app se abre en el navegador). Las dos rutas son públicas y no incluyen las de administración, de la cuenta ni de gestión de tokens.
- La guía [docs/api.md](docs/api.md) explica cómo crear un token y trae un ejemplo de Home Assistant que envía el kilometraje del coche.
- Solo con servidor.

### Changed

- Los planes de mantenimiento por km avisan como «Próximo» cuando, al ritmo de km actual (media de los últimos 90 días), vencerán dentro de sus días de aviso, aunque falten más km que el margen de aviso en km. Funciona igual en el servidor y en el modo «En este teléfono». La notificación es la misma y no se repite cuando después se alcanza el margen en km; la ficha del vehículo indica «Próximo por la fecha estimada a tu ritmo actual». Una fecha estimada ya pasada nunca marca el plan como «Vencido».
- La ficha del vehículo muestra los repostajes, mantenimientos y otros gastos de 20 en 20, con botones para ir a la primera, anterior, siguiente y última página. Con historiales largos (p. ej. 3000 repostajes importados de otra app) la ficha abre rápido y los lectores de pantalla pueden recorrerla; el orden y los totales no cambian.
- Importar un CSV en el modo «En este teléfono» es mucho más rápido: los registros se guardan por lotes en vez de uno a uno. Con 3000 repostajes de Fuelio, en un móvil Android el import pasa de unos 65 s a unos 3 s, con el mismo resultado.
- El informe de venta se genera más rápido, en el servidor y en el modo «En este teléfono»: las fuentes ya no se descomprimen otra vez por cada letra. Con un historial corto, el informe tarda en el servidor una cuarta parte que antes.
- La sección de estadísticas de la ficha abre más rápido con historiales largos: con más de 60 tramos el gráfico de consumo deja de pintar un punto por tramo, los ejes muestran menos fechas y los gráficos largos no se animan al aparecer. Las cifras y lo que muestra cada gráfico al pasar el dedo o el puntero no cambian.
- El eje de «Consumo por tramo» muestra el año en cada fecha («2 ene 2017») cuando los tramos son de más de un año; si son todos del mismo año, se ve como antes. Con historiales largos, el número de fechas de los ejes se ajusta al ancho real de las etiquetas en el idioma, la letra y el tamaño de letra del navegador, para que no se monten unas sobre otras en el móvil.
- El botón de acento (verde menta) lleva un borde sutil para que se distinga mejor sobre las tarjetas, en claro y en oscuro.
- Dependencias con vulnerabilidades conocidas actualizadas a versiones corregidas.

## [0.4.0] - 2026-12-07

Importar el historial desde otras apps, otros gastos del vehículo, documentos con caducidad e inicio de sesión con OIDC (SSO). Cierra la fase de adopción y gastos reales.

### Antes de actualizar

- **Un zip exportado con v0.4.0 no vuelve a una versión anterior.** Si lo importas en una instancia con v0.3.0 o anterior, se pierden **sin ningún aviso** los otros gastos y los documentos, con sus archivos adjuntos; el resto se importa. No se soporta volver a una versión anterior: guarda la [copia del volumen](docs/self-hosting.md#copia-del-volumen-data) de antes de actualizar si quieres poder hacerlo.
- **Si desplegaste `main` con OIDC configurado antes de esta versión:** al arrancar, una migración crea un índice único para las identidades de OIDC y, si la misma identidad del proveedor estaba vinculada a **usuarios distintos**, **borra todas esas vinculaciones** (los usuarios y sus datos se conservan, pero dejan de poder entrar con esa identidad). No se puede deshacer: **haz una [copia del volumen `/data`](docs/self-hosting.md#copia-del-volumen-data) antes de actualizar**. Si solo has usado versiones publicadas, no te afecta: el login con OIDC llega en esta versión.

### Added

#### Importar desde otras apps

- **Importar desde otra app** (tarjeta en *Ajustes*): trae a un vehículo los repostajes, mantenimientos, otros gastos y lecturas de km de un CSV de Fuelio, Drivvo o LubeLogger, que se detectan solos, o de cualquier CSV, eligiendo qué columna es cada campo. Pide el formato de fecha o el separador decimal solo si no se pueden deducir.
- Vista previa antes de guardar nada, con las filas válidas, duplicadas y con error (y el motivo de las 50 primeras). Repetir la importación no duplica nada; las filas que contradicen el kilometraje del vehículo o tienen fecha futura se omiten y se explican. Avisa si las notas o la gasolinera de los repostajes no se importan, si el fichero puede no estar en UTF-8 y si sus unidades no coinciden con las de *Ajustes*.
- Ficheros de hasta 5 MiB. Funciona con servidor y en el modo «En este teléfono».

#### Otros gastos

- Sección **Otros gastos** en la ficha del vehículo: seguro, impuestos, peajes, parking, multas y varios, con fecha, importe, título y descripción opcionales; filtro por categoría, edición y borrado.
- Las estadísticas los incluyen: en el **coste total** (con su desglose), en la métrica nueva **Otros gastos por km** y en las gráficas **Gasto por mes** y **Gasto por categoría**.

#### Documentos con caducidad

- Sección **Documentos** en la ficha del vehículo: seguro, permiso de circulación, ITV u otros, con fecha de vencimiento opcional, días de aviso (30 por defecto), notas y archivos adjuntos (varios por documento, con los mismos formatos y límites que las facturas). Cada uno muestra si está vigente, próximo a caducar o caducado.
- **Renovar** cambia solo la fecha de vencimiento y conserva los archivos anteriores; se pueden añadir los nuevos en el mismo paso.
- Aviso en la campana (y por los canales de notificación, con servidor) cuando un documento está a punto de caducar y cuando caduca; al renovarlo vuelve a avisar con la fecha nueva.
- **Añadir al calendario** crea un evento de día completo en la fecha de vencimiento (Google Calendar, Outlook, `.ics` en la web o el calendario del teléfono en la app).
- **Hacer foto** en el alta, en la renovación y en «Archivos», también con la recuperación de la foto si Android cierra la app con la cámara abierta.
- Funciona con servidor y en el modo «En este teléfono».

#### Inicio de sesión con OIDC (SSO)

- Inicio de sesión opcional con tu proveedor de identidad (Authentik, Keycloak, Authelia, Zitadel…), configurado con las variables `OIDC_*` ([guía](docs/self-hosting.md#inicio-de-sesión-con-oidc-sso)). El login de la web y el de la app de Android en «Mi servidor» muestran **Entrar con** y el nombre del proveedor; el inicio de sesión con contraseña sigue disponible.
- En la app de Android, el login se abre en el navegador del sistema y se vuelve a la app con **Abrir la app**.
- Una cuenta existente se vincula sola si el email está verificado en el proveedor y en Ikrive, o desde *Ajustes* en la web. Respeta `DISABLE_SIGNUP` y las cuentas desactivadas. Ikrive no guarda los tokens del proveedor.

#### Proyecto

- README en inglés (con la versión en español en `README.es.md`), política de seguridad (`SECURITY.md`), código de conducta y plantillas de issues y pull requests.

### Changed

- Los otros gastos y los documentos (con sus archivos) entran en el zip de «Descargar mis datos» y en su import, con servidor y en el teléfono. Un zip de una versión anterior se sigue importando igual.
- El import de un zip aplica los mismos límites que al crear cada dato: un valor fuera de rango se rechaza (`400`, con dónde está) antes de guardar nada, y un canal de notificación con la configuración no válida rechaza el import en lugar de omitirse. La matrícula y el VIN se guardan en mayúsculas, como al crearlos.
- Se cierra la ruta `/api/auth/verify-password` de Better Auth, que la app no usa y permitía probar contraseñas más deprisa que el login.
- Dependencias con vulnerabilidades conocidas actualizadas a versiones corregidas.

### Fixed

- El límite de peticiones de la API ya no se puede esquivar escribiendo la ruta de otra forma (por ejemplo `/%61pi/…`), tampoco el de 10 descargas por minuto de los informes de venta; los registros de autenticación que escribe Ikrive salen escapados y en una línea.
- El límite de 10 descargas por minuto de los informes de venta en PDF (el enlace público y la descarga con sesión) ya no se duplica con peticiones HEAD: un HEAD a esas rutas responde 405 con `Allow: GET` sin generar el PDF y cuenta en el límite general de la API.
- Una petición a `/api/auth/*` con un host o protocolo no válido responde 400 en lugar de 500.
- En los campos de números enteros (kilometraje, año del vehículo, intervalos y días de aviso de las reglas de mantenimiento…) un decimal como «1.5» se marca como error en lugar de guardarse como 15. Se siguen admitiendo los separadores de miles («12.345»).
- Un repostaje con un solo precio ya no guarda un precio calculado por encima del máximo (1 000 000 000): al crearlo o editarlo, con servidor y en el modo «En este teléfono», se rechaza con el error en el campo enviado (el otro precio, o la cantidad si solo se cambia esta), y el import CSV lo reporta como fila fuera de rango sin importarla. Así la copia de «Descargar mis datos» vuelve a importarse sin errores.
- Un repostaje con un solo precio ya no guarda un precio calculado que se redondea a 0 (por ejemplo, 10 000 litros por 0,01 €): al crearlo o editarlo, con servidor y en el modo «En este teléfono», se rechaza con el error en el campo enviado (o en la cantidad si solo se cambia esta), y el import CSV lo reporta como fila fuera de rango sin importarla. Así la copia de «Descargar mis datos» vuelve a hacer ida y vuelta sin errores.
- En escritorio, los títulos de los listados de mantenimientos, repostajes, otros gastos y lecturas de km quedan alineados aunque las etiquetas tengan distinto ancho.

## [0.3.0] - 2026-11-20

Fotos con la cámara del móvil y export del modo «En este teléfono» con mucha menos memoria. Cierra la fase de la app móvil.

### Added

#### Cámara

- **Hacer foto** en la foto del vehículo (con **Elegir de la galería** al lado) y en las facturas de un mantenimiento, también en su alta: abre la cámara y la foto se sube como una imagen elegida, con los mismos límites y avisos. Aparece en la app de Android, con servidor y en el modo «En este teléfono», y en la web desde un móvil o tableta.
- En la app de Android, la primera vez se pide permiso para la cámara; si se deniega, la app explica cómo activarlo en los ajustes de Android y la galería y la subida de archivos siguen funcionando.
- Si Android cierra la app mientras la cámara está abierta (pasa en algunos móviles con poca memoria libre), al volver la app recupera la foto y la lleva a su sitio: la foto del vehículo, las facturas del mantenimiento o el formulario de alta con los campos como estaban. En el alta se pierden las otras facturas pendientes, y la app avisa para volver a añadirlas; en la foto del vehículo, los cambios del formulario sin guardar. Si no se puede recuperar, avisa con «No se ha podido recuperar la foto de la cámara».
- Las fotos que la cámara deja en la carpeta de la app se borran la siguiente vez que arranca; mientras está abierta se conservan para poder reintentar una subida que falló.

### Changed

- El export de «Descargar mis datos» en el modo «En este teléfono» se escribe en el teléfono por partes y lee cada foto y factura a trozos, en lugar de montar el zip entero en memoria. Así, exportar cientos de MB de facturas ya no exige tener el zip ni cada factura enteros en memoria, que en un móvil con poca RAM podía dejar la app sin memoria; el zip es el mismo y se importa igual en un servidor.

### Fixed

- Las fotos del vehículo en AVIF se aceptan, con servidor y en el teléfono; antes se rechazaban aunque el aviso de formatos las incluía. HEIC sigue sin admitirse.
- En el modo «En este teléfono», los eventos de «Añadir al calendario» (Google, Outlook y calendario del teléfono) ya no incluyen un enlace a la ficha del vehículo que no abría nada fuera de la app.
- Los diálogos con nombres largos sin espacios, como el de eliminar una factura hecha con la cámara, ya no se salen de la pantalla en el móvil: el nombre se parte en varias líneas.

## [0.2.0] - 2026-11-17

App de Android con dos modos: conectada a tu servidor o con los datos solo en el teléfono.

### Added

#### App de Android

- APK para Android, la misma web empaquetada con Capacitor. Se publica firmada en [GitHub Releases](https://github.com/alvarotloc/ikrive/releases) junto a su `.sha256`, sin Play Store; las actualizaciones se instalan encima. Guía en [docs/mobile.md](docs/mobile.md). En iPhone se sigue usando la PWA.
- Pantalla de inicio para elegir entre **Mi servidor** y **En este teléfono**; la app recuerda el modo y «Cambiar de modo» vuelve a esa pantalla sin borrar datos.
- El botón atrás de Android cierra primero el diálogo o menú abierto, después vuelve a la pantalla anterior y, en el inicio o el login, minimiza la app en lugar de cerrarla.

#### Modo «Mi servidor»

- Conexión a tu instancia por su dirección: la app la comprueba con `/api/health`, distingue una dirección no válida, un servidor que no responde y uno que no es Ikrive, y avisa si es `http://` (la contraseña y el token viajan en claro).
- La API acepta, además de la cookie de la web, una sesión por token para la app y CORS solo para los orígenes de `TRUSTED_ORIGINS` (por defecto `capacitor://localhost,https://localhost`).
- «Cambiar servidor» en el login y en la pantalla «Sin conexión»; fotos, facturas, informe de venta y export funcionan con el token.

#### Modo «En este teléfono»

- Uso sin cuenta, sin servidor y sin conexión: los datos se guardan en una base SQLite dentro de la app, con las mismas reglas que el servidor (no se puede retroceder el kilometraje, fechas futuras, etc.).
- Ajustes, vehículos, lecturas de km, repostajes, mantenimientos, reglas de mantenimiento, gasto y estadísticas.
- Foto del vehículo (enderezada, reducida a 1600 px y guardada en WebP) y facturas en el almacenamiento privado de la app; se borran con su mantenimiento o vehículo.
- Export de todos los datos en el mismo zip que el servidor, que se puede importar en una instancia para pasar del teléfono a un servidor.
- Recordatorios de mantenimiento y aviso semanal de km en la campana y como notificación de Android, revisados al abrir la app, al volver a ella y cada minuto mientras está abierta, con el día y la hora del aviso de Ajustes.
- Informe de venta en PDF generado en el propio teléfono, con las facturas anexadas (hasta 25 MB de anexos). Sin enlaces públicos.
- Lo que solo tiene sentido con servidor no aparece: cuenta, usuarios, canales de notificación, feed iCal, enlaces públicos e import.

#### Ficheros, calendario y notificaciones en el teléfono

- Descargar una factura, el export o el informe de venta abre la hoja de compartir de Android; las facturas PDF se abren con el visor del sistema.
- En los dos modos, «Añadir al calendario» ofrece **Calendario del teléfono**, que abre la app de calendario con el evento de día completo ya relleno, sin pedir permisos.
- Los avisos nuevos de la campana salen también como notificaciones de Android (sin repetirse y mientras la app está abierta); tocar una abre la pantalla del aviso y lo marca como leído. Estado y permiso en *Ajustes › Notificaciones del teléfono*.

### Changed

- La PWA ya no descarga para uso sin conexión el código que solo usa la app de Android.
- El servidor comprueba al arrancar que puede escribir en `DATA_DIR`; si no, sale con un mensaje que explica cómo dar permisos a la carpeta en lugar de reiniciarse en bucle. La guía de autoalojamiento indica cómo crear `data` con el usuario 1000.

### Fixed

- Al iniciar sesión con otra cuenta (por ejemplo tras caducar la sesión) ya no se ven por un momento los vehículos ni los avisos de la cuenta anterior.
- Textos en inglés con comillas angulares españolas («») en lugar de comillas inglesas.

## [0.1.0] - 2026-11-06

Primera versión pública.

### Added

#### Vehículos y odómetro

- Alta, edición, archivo y venta de vehículos: marca, modelo, versión, año, matrícula, VIN, tipo, combustible, datos de compra, notas y foto.
- Lecturas del odómetro manuales y automáticas (desde mantenimientos y repostajes), con validación de que el kilometraje crece con la fecha y una página para actualizar los km de todos los vehículos.
- Expediente del vehículo con kilometraje, media anual, distancia desde la compra y gasto en mantenimiento.

#### Mantenimiento y facturas

- Historial de mantenimientos por categoría (aceite, neumáticos, frenos, ITV, reparaciones…) con taller, coste y kilometraje, agrupado por año y filtrable.
- Facturas adjuntas (PDF e imágenes) con previsualización en el navegador.
- Reglas de mantenimiento por meses y/o distancia con su próxima fecha y kilometraje estimados, y estado «próximo» o «vencido».

#### Recordatorios y notificaciones

- Notificaciones in-app con un job horario de recordatorios según la zona y la hora de cada usuario.
- Canales externos: ntfy, Gotify, Apprise y webhook.
- Aviso semanal para actualizar los kilómetros de los vehículos sin lecturas recientes.
- Feed iCal privado con los próximos mantenimientos, regenerable desde Ajustes.
- Lanzamiento manual de los jobs desde el contenedor (`node dist/job.js`) o por HTTP para el administrador.

#### Repostajes y estadísticas

- Registro de repostajes (cantidad, precio total o por unidad, depósito lleno, repostaje olvidado) en litros, galones o kWh.
- Estadísticas del vehículo: distancia al año, consumo medio, coste de combustible y de mantenimiento por km y coste total de propiedad, con gráficas de distancia, consumo, gasto por mes y por categoría.

#### Informe de venta

- Informe de venta en PDF con el historial del vehículo y, opcionalmente, sus facturas anexadas.
- Enlaces públicos del informe para compartirlo con un comprador, revocables, con aviso cuando `BASE_URL` es local.

#### Exportar e importar

- Export de todos los datos de un usuario en un zip (`data.json` con los ficheros de facturas y fotos).
- Import de un export en otra cuenta o instancia, sin modificar los datos existentes y rechazando un mismo export importado dos veces.

#### Interfaz

- SPA en español e inglés, con el idioma, la moneda y las unidades guardados por usuario.
- Modo claro y oscuro, diseño adaptado al móvil con menú de cabecera.
- PWA instalable, con aviso de versión nueva y pantalla sin conexión.

#### Administración de usuarios

- Varias cuentas por instancia; la primera es la de administrador.
- Gestión de usuarios para el administrador: roles, desactivar y reactivar cuentas (una cuenta desactivada deja de servir sus enlaces públicos y su calendario) y cierre de registros con `DISABLE_SIGNUP`.

#### Imagen Docker y documentación

- Imagen única (API + web) `ghcr.io/alvarotloc/ikrive` para `linux/amd64` y `linux/arm64`, basada en Alpine, sin root y por debajo de 250 MB, con migraciones automáticas al arrancar y healthcheck.
- Guía de autoalojamiento ([docs/self-hosting.md](docs/self-hosting.md)): instalación, variables de entorno, copias de seguridad y exposición a internet.
- Capturas del README generadas con Playwright (`pnpm screenshots`) y tests E2E contra el build de producción.

[Unreleased]: https://github.com/alvarotloc/ikrive/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/alvarotloc/ikrive/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/alvarotloc/ikrive/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/alvarotloc/ikrive/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/alvarotloc/ikrive/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/alvarotloc/ikrive/releases/tag/v0.1.0
