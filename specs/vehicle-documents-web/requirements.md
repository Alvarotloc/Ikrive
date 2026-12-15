# Requirements — vehicle-documents-web

> Feature 90 (fase 9). Interfaz de los documentos con caducidad cuya API, DataSource y avisos hizo #89.
> «Documento» = `VehicleDocument`. «Ficha» = `/vehicles/$vehicleId`. «Sección» = la tarjeta «Documentos» de la ficha. «Formulario» = diálogo de alta o edición. «Renovación» = diálogo «Renovar documento». «Archivos» = adjuntos del documento. «Con fecha» = `expiryDate` no nulo. «Modo local» = `dataSource()` en modo «En este teléfono».

## Listado y vigencia

## R1
CUANDO el usuario abre la ficha, el sistema DEBE mostrar la sección con los documentos de `dataSource().documents.list`, en el orden recibido.

## R2
El sistema DEBE mostrar en cada fila el estado del DTO (`status`, sin recalcularlo) con un `Badge` y su texto: «Vigente» (`status`), «Próximo a caducar» (`warning`) o «Caducado» (`danger`).

## R3
El sistema DEBE mostrar en cada fila el tipo con `Badge variant="stamp"`, el título y «Vence el {fecha}», «Venció el {fecha}» (si `status` es `expired`) o «Sin fecha de vencimiento» (si no tiene fecha).

## R4
MIENTRAS el vehículo no tiene documentos, el sistema DEBE mostrar en la sección «Todavía no hay documentos.».

## R5
SI la carga inicial de los documentos falla ENTONCES el sistema DEBE mostrar el error de ruta de la ficha.

## R6
El sistema DEBE mostrar «Añadir documento» solo mientras el vehículo está activo, y mantener en archivados y vendidos el resto de acciones de cada fila.

## Alta y edición

## R7
CUANDO el usuario abre el formulario de alta, el sistema DEBE proponer el tipo `insurance`, 30 días de aviso y el resto de campos vacíos, con la fecha de vencimiento opcional.

## R8
CUANDO el usuario guarda un alta válida, el sistema DEBE enviar `dataSource().documents.create` con `type`, `title`, `expiryDate` (vacía como `null`), `warnDays` y `notes` (vacías como `null`), cerrar el formulario y mostrar «Documento añadido».

## R9
SI el título está vacío o supera 120 caracteres, los días de aviso no son un entero de 0 a 365 o las notas superan 2000 caracteres ENTONCES el sistema DEBE marcar el campo con `aria-invalid="true"` y su mensaje en `role="alert"` sin llamar a la API.

## R10
CUANDO el usuario edita un documento, el sistema DEBE abrir el formulario con sus valores, enviar `dataSource().documents.update` con todos los campos (fecha y notas vaciadas como `null`), cerrar el formulario y mostrar «Documento actualizado».

## R11
SI guardar el formulario o la renovación falla en la API ENTONCES el sistema DEBE mostrar el error genérico en `role="alert"` y mantener el diálogo abierto, sin subir ningún archivo.

## Archivos

## R12
CUANDO el usuario elige archivos en el formulario de alta, el sistema DEBE listarlos como pendientes, con un botón para quitar cada uno, y subirlos uno a uno con `dataSource().documentAttachments.upload` solo después de crear el documento.

## R13
SI la subida de algún archivo falla después de guardar el alta o la renovación ENTONCES el sistema DEBE conservar el documento guardado, mostrar un aviso por archivo fallido y otro que remite a los archivos del documento, y cerrar el diálogo.

## R14
MIENTRAS se guarda o se suben archivos, el sistema DEBE deshabilitar Guardar e ignorar el cierre del formulario y de la renovación.

## R15
CUANDO el usuario abre «Archivos» de un documento, el sistema DEBE ofrecer listar, ver, abrir, descargar, subir varios y borrar (con confirmación) sus archivos con la misma interfaz que las facturas, con estados de carga, vacío y error.

## R16
SI un archivo supera `maxUploadMb` o la API responde 413 o 415 ENTONCES el sistema DEBE mostrar un aviso con el nombre del archivo y el motivo.

## R17
MIENTRAS el dispositivo permite capturar, el sistema DEBE ofrecer «Hacer foto» en el alta, en la renovación y en «Archivos», con el mismo tratamiento que un archivo elegido.

## R18
CUANDO la app nativa se recupera tras morir con la cámara abierta desde un documento, el sistema DEBE entregar la foto al mismo destino: subirla si era «Archivos», o reabrir el alta o la renovación con sus valores y la foto pendiente, sin guardar.

## R19
SI el destino de la foto recuperada ya no existe (vehículo o documento borrado, o renovación de un documento sin fecha) ENTONCES el sistema DEBE mostrar el aviso `camera.restoreFailed` sin abrir ningún diálogo.

## R20
SI la foto recuperada pertenece a un alta o renovación que tenía otros archivos pendientes ENTONCES el sistema DEBE avisar de que esos archivos se han perdido.

## R21
El sistema DEBE conservar sin cambios visibles el comportamiento y los textos de las facturas de mantenimiento al compartir su interfaz con los documentos.

## Renovación

## R22
El sistema DEBE mostrar «Renovar» en las filas con fecha y en ninguna otra.

## R23
CUANDO el usuario abre la renovación, el sistema DEBE mostrar el título y el vencimiento actual y pedir el nuevo vencimiento (vacío) y, opcionalmente, archivos nuevos.

## R24
SI el nuevo vencimiento está vacío o no es posterior al actual ENTONCES el sistema DEBE marcar el campo con `aria-invalid="true"` y su mensaje en `role="alert"` sin llamar a la API.

## R25
CUANDO el usuario confirma una renovación válida, el sistema DEBE enviar `dataSource().documents.update` únicamente con `expiryDate`, subir después los archivos nuevos, cerrar el diálogo y mostrar «Documento renovado».

> Ampliado por `recurring-expenses-web` (#121, R17 y R18): el `PATCH` sigue llevando solo `expiryDate`; si se indica un coste, después se crea además un gasto y el aviso es «Documento renovado y gasto añadido».

## R26
CUANDO se renueva un documento, el sistema NO DEBE borrar ni sustituir sus archivos anteriores.

## Borrado y datos

## R27
CUANDO el usuario confirma el borrado de un documento en un diálogo que avisa de que también se borran sus archivos, el sistema DEBE enviar `dataSource().documents.remove` y mostrar «Documento eliminado», y nada antes de confirmar.

## R28
SI el borrado de un documento falla ENTONCES el sistema DEBE mostrar el aviso de error genérico y dejar el documento en el listado.

## R29
CUANDO se crea, edita, renueva o borra un documento, el sistema DEBE invalidar `queryKeys.vehicles.documents(id)`, de modo que el listado y su vigencia se vuelvan a pedir.

## R30
CUANDO se sube o borra un archivo, el sistema DEBE invalidar `queryKeys.vehicles.documentAttachments(id, documentId)`.

## Calendario

## R31
El sistema DEBE construir con una función pura de `packages/shared` el evento de un documento con fecha: todo el día en `expiryDate` (sin conversión de zona horaria), UID `document-<id>@ikrive`, título «{título} · {vehículo}» y descripción «Último día de vigencia del documento» más el enlace a la ficha si hay `baseUrl`.

## R32
CUANDO el usuario pulsa «Añadir al calendario» en un documento con fecha, el sistema DEBE ofrecer Google Calendar, Outlook y, en la web, la descarga del `.ics` o, en la app nativa, el calendario del teléfono, con el evento de R31.

## R33
MIENTRAS está activo el modo local, el sistema DEBE generar el evento del documento sin `url` ni enlace a la ficha.

## R34
MIENTRAS un documento no tiene fecha, el sistema NO DEBE mostrar «Añadir al calendario» en su fila.

## R35
El sistema DEBE conservar sin cambios el comportamiento y los eventos de «Añadir al calendario» de las reglas de mantenimiento y del feed iCal.

## Avisos, modo local y presentación

## R36
CUANDO el usuario pulsa una notificación `document_expiring` o `document_expired`, el sistema DEBE abrir la ficha del vehículo (`link` de la notificación).

## R37
MIENTRAS está activo el modo local, el sistema DEBE crear, editar, renovar y borrar documentos, y subir y borrar sus archivos, en el teléfono sin ninguna petición HTTP.

## R38
El sistema DEBE dar a cada acción de la fila un nombre accesible que incluya el título del documento.

## R39
MIENTRAS el ancho es de 375 px, el sistema DEBE mostrar la sección sin desbordamiento horizontal, con las acciones en su propia línea.

## R40
MIENTRAS el ancho es `sm` o mayor, el sistema DEBE alinear los títulos de todas las filas de la sección en la misma x.

## R41
El sistema DEBE definir en `es` y en `en` todos los textos nuevos, incluida una etiqueta no vacía para cada valor de `DOCUMENT_TYPES` y `DOCUMENT_STATUSES`.

## Cobertura del acceptance

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Desde la ficha se puede crear, editar, renovar y eliminar un documento con su adjunto | R1, R4–R30, R37 |
| Cada documento muestra si está vigente, próximo a caducar o caducado | R2, R3, R38–R40 |
| «Añadir al calendario» genera un evento en la fecha de vencimiento | R31–R35 |
| Tests de componente cubren formulario y estados de vigencia | R2, R3, R7–R14, R22–R26 (tests de T14, T16 y T18) |
| Todos los textos existen en es y en | R41 |
| `pnpm harness --full` pasa en verde | última task de `tasks.md` |

R17–R20 salen de «adjunto (también con la cámara)» en la descripción y de #73/#81; R36 y R37, de `docs/PLAN.md` › Fase 9 (avisos existentes y modo «En este teléfono»).
