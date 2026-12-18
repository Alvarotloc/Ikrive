# Ikrive

[English](README.md) · **Español**

**Tus vehículos, tus datos.** Ikrive es una aplicación open source y autoalojada para gestionar tus vehículos de forma privada:

- 🚗 **Vehículos**: marca, modelo, matrícula, VIN, foto y kilometraje.
- 🔧 **Mantenimiento**: cambios de aceite, neumáticos, ITV, averías… con sus facturas adjuntas.
- ⏰ **Recordatorios** por fecha o por kilometraje, que se adelantan según tu ritmo de km, con aviso semanal para actualizar los km (in-app y vía ntfy, Gotify, Apprise, webhook o correo) y feed de calendario.
- ⛽ **Repostajes, otros gastos y estadísticas**: seguro, impuestos, peajes, parking y multas junto al combustible y el mantenimiento; km al año, consumo, coste por km y coste total de propiedad. Los gastos recurrentes se añaden solos.
- 📑 **Documentos con caducidad**: póliza, permiso de circulación, ITV… con sus archivos, aviso antes de que caduquen y evento en el calendario; al renovarlos puedes registrar también su coste.
- 📄 **Informe de venta**: un PDF (y un enlace público) con todo el historial y las facturas para vender mejor y más rápido.
- 📦 **Tus datos son tuyos**: trae tu historial desde Fuelio, Drivvo, LubeLogger o cualquier CSV, export e import en un zip, PWA instalable y varias cuentas en la misma instancia.
- 💾 **Copias de seguridad automáticas**: el servidor guarda un zip con la base de datos y los archivos con el horario que elijas y conserva las más recientes.
- 🔌 **API para tus integraciones**: tokens personales, referencia de la API en tu propia instancia y un [ejemplo de Home Assistant](docs/api.md).
- 🔑 **Inicio de sesión único (opcional)**: entra con tu proveedor de identidad OIDC (Authentik, Keycloak, Authelia…).

> Estado: **v0.5.0**, con copias de seguridad automáticas, tokens y referencia de la API, gastos recurrentes y avisos según tu ritmo de km, además de la app de Android conectada a tu servidor o con los datos solo en el teléfono ([docs/mobile.md](docs/mobile.md)). Cambios en el [CHANGELOG](CHANGELOG.md).

![Inicio con el garaje](docs/screenshots/dashboard.png)

| | |
|---|---|
| ![Lista de vehículos](docs/screenshots/vehicles.png) | ![Ajustes](docs/screenshots/settings.png) |
| ![Estadísticas de un vehículo](docs/screenshots/vehicle-stats.png) | ![Expediente en modo oscuro](docs/screenshots/vehicle-detail-dark.png) |

<details>
<summary>Expediente completo de un vehículo y vista móvil</summary>

![Expediente del vehículo con mantenimientos, repostajes y estadísticas](docs/screenshots/vehicle-detail.png)

<img src="docs/screenshots/mobile-dashboard.png" alt="Inicio en el móvil" width="320">

</details>

## Instalación con Docker

```bash
curl -O https://raw.githubusercontent.com/alvarotloc/ikrive/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/alvarotloc/ikrive/main/.env.example
# Edita .env: como mínimo BASE_URL y AUTH_SECRET (openssl rand -base64 48)
docker compose up -d
```

Abre `BASE_URL` (por defecto `http://localhost:3000`) y crea tu cuenta. **La primera cuenta es la de administrador.** Cuando hayas creado todas las que necesites, pon `DISABLE_SIGNUP=true`.

La [guía de autoalojamiento](docs/self-hosting.md) cuenta el resto:

- [Configuración: todas las variables de entorno](docs/self-hosting.md#variables-de-entorno)
- [Actualizar a una versión nueva](docs/self-hosting.md#actualizar)
- [Copias de seguridad: volumen `/data` y export por usuario](docs/self-hosting.md#copias-de-seguridad)
- [Exposición a internet para los enlaces públicos](docs/self-hosting.md#exposición-a-internet)
- [Lanzar los jobs de recordatorios a mano](docs/self-hosting.md#lanzar-los-jobs-a-mano)
- [Inicio de sesión con OIDC (SSO)](docs/self-hosting.md#inicio-de-sesión-con-oidc-sso)
- [App de Android (APK) y PWA en iPhone](docs/mobile.md)
- [Tokens de API, referencia de la API (`/api/docs`) y ejemplo de Home Assistant](docs/api.md)

## Desarrollo

Requisitos: Node 24 y pnpm (`corepack enable`).

```bash
pnpm install
pnpm dev          # API en :3000 y web en :5173 (con proxy de /api)
pnpm test         # tests
pnpm lint         # Biome
pnpm typecheck
pnpm test:e2e     # E2E con Playwright contra el build de producción
pnpm screenshots  # regenera las capturas de docs/screenshots/
pnpm --filter @ikrive/api job reminders   # lanza un job contra la BD de DATA_DIR (reminders | odometer-nudge | recurring-expenses | backup)
```

Más detalles sobre la arquitectura y cómo contribuir en [CONTRIBUTING.md](CONTRIBUTING.md). Las dudas e ideas van a [Discussions](https://github.com/Alvarotloc/Ikrive/discussions) y los fallos a [Issues](https://github.com/Alvarotloc/Ikrive/issues). Para informar de una vulnerabilidad, consulta [SECURITY.md](SECURITY.md). Quien participa sigue el [código de conducta](CODE_OF_CONDUCT.md).

## Roadmap

- [x] Fundaciones: monorepo, API, auth multiusuario, ajustes, Docker y CI
- [x] Vehículos y odómetro
- [x] Mantenimiento y facturas
- [x] Recordatorios y notificaciones (in-app, ntfy, Gotify, Apprise, webhook, correo)
- [x] Repostajes y estadísticas
- [x] Informe de venta (PDF y enlace público)
- [x] Exportar/importar, PWA y release v0.1.0
- [x] App móvil: [app de Android](docs/mobile.md) con modo «Mi servidor» y modo «En este teléfono» sin servidor (v0.2.0), y fotos con la cámara (v0.3.0)
- [x] v0.4.0: importar desde Fuelio, Drivvo, LubeLogger y CSV genéricos, otros gastos (seguro, impuestos, peajes…), documentos con caducidad y login OIDC/SSO
- [x] v0.5.0: copias de seguridad automáticas, tokens personales y referencia de la API (con un ejemplo de Home Assistant), gastos recurrentes y avisos por fecha estimada

## Licencia

[AGPL-3.0](LICENSE)
