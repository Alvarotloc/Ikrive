# API e integraciones (Home Assistant)

Ikrive tiene una API HTTP: la misma que usa la web. Con un **token personal** puedes usarla desde scripts y otras aplicaciones, por ejemplo para que Home Assistant registre el kilometraje del coche cada noche.

## Crear un token

1. Entra en Ikrive con tu cuenta y abre **Ajustes › Tokens de API**. La sección solo aparece con servidor (en la web o en la app conectada a «Mi servidor»), no en el modo «En este teléfono».
2. Ponle un nombre que diga dónde lo vas a usar (`Home Assistant`) y, si quieres, una caducidad de 1 a 365 días.
3. Pulsa **Crear token** y cópialo: empieza por `ikv_` y **no se vuelve a mostrar**. Guárdalo como una contraseña.

Desde la misma sección ves cuándo se usó cada token por última vez y lo revocas en cuanto deje de hacer falta. Un token revocado, caducado o de una cuenta desactivada deja de funcionar al momento. Cambiar la contraseña, o restablecerla con el enlace del correo, **no** revoca los tokens: si crees que alguien ha entrado en tu cuenta, revócalos también.

## Usar el token

Envía el token en la cabecera `Authorization` de cada petición:

```http
Authorization: Bearer ikv_…
```

El token actúa como tu usuario: ve y cambia tus vehículos y sus datos, tus ajustes, tus notificaciones y tus canales, y puede exportar e importar tus datos. **No** sirve para:

- la administración (usuarios, lanzar jobs), aunque tu cuenta sea de administrador;
- tu cuenta (contraseña, sesiones, inicio de sesión);
- crear, listar ni revocar tokens: eso solo se hace desde Ajustes, con la sesión iniciada.

En esas rutas la API responde `403`. Un token que no existe, caducado o revocado recibe `401`. Las peticiones con token cuentan para el límite general de la API (300 por minuto y cliente).

## Referencia de la API

Cada instancia sirve su propia documentación, sin cargar nada de fuera:

- **`/api/docs`**: página de referencia navegable (Swagger UI). Con **Authorize** pegas el token (sin `Bearer`) y con **Try it out** pruebas las peticiones contra tu instancia. Se abre también desde **Ajustes › Tokens de API**, con **Ver la documentación de la API**.
- **`/api/openapi.json`**: la especificación OpenAPI 3.1, para generar un cliente o importarla en otra herramienta.

Las dos son públicas: no describen nada que no esté en el código, que es abierto. La especificación no incluye las rutas de administración, de la cuenta ni de gestión de tokens.

## Ejemplo con `curl`

Busca el `id` del vehículo:

```bash
curl -H "Authorization: Bearer ikv_…" https://ikrive.example.com/api/vehicles
```

Registra una lectura del cuentakilómetros (`date` en formato `AAAA-MM-DD`, sin fechas futuras; `value` es un entero de 0 a 9 999 999):

```bash
curl -X POST https://ikrive.example.com/api/vehicles/<id>/odometer \
  -H "Authorization: Bearer ikv_…" \
  -H "Content-Type: application/json" \
  -d '{"date": "2026-12-15", "value": 123456}'
```

Responde `201` con la lectura creada. Si ya hay una lectura mayor en una fecha anterior (el cuentakilómetros no puede ir hacia atrás) responde `409`; con datos que no valen, `400` con el detalle de cada campo.

## Home Assistant: enviar el kilometraje

Si Home Assistant conoce el kilometraje del coche (por ejemplo, con la integración del fabricante), un `rest_command` puede enviarlo a Ikrive.

En `secrets.yaml`, el token con su prefijo `Bearer`:

```yaml
ikrive_token: "Bearer ikv_…"
```

En `configuration.yaml`, el comando (cambia la URL de tu instancia y el `id` del vehículo):

```yaml
rest_command:
  ikrive_odometer:
    url: "https://ikrive.example.com/api/vehicles/<id>/odometer"
    method: post
    headers:
      Authorization: !secret ikrive_token
    content_type: "application/json"
    payload: >-
      {"date": "{{ now().strftime('%Y-%m-%d') }}", "value": {{ states('sensor.coche_kilometraje') | int }}}
```

Y una automatización que lo llama cada noche, si el sensor tiene un valor:

```yaml
automation:
  - alias: "Ikrive: kilometraje diario"
    triggers:
      - trigger: time
        at: "23:30:00"
    conditions:
      - condition: template
        value_template: "{{ states('sensor.coche_kilometraje') | is_number }}"
    actions:
      - action: rest_command.ikrive_odometer
```

Cambia `sensor.coche_kilometraje` por el sensor de tu coche. Si un día el valor no ha cambiado, Ikrive acepta la lectura repetida; si es menor que una anterior (un sensor que se reinicia), responde `409` y no guarda nada. Las lecturas aparecen en la ficha del vehículo y alimentan las estadísticas y los avisos de los planes de mantenimiento por kilómetros.
