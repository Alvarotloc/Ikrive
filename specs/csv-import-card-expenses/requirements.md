# Requirements — csv-import-card-expenses

«Tarjeta»: la tarjeta «Importar desde otra app» de Ajustes (`csvImport.settingsCard.description`). «Pantalla»: la cabecera de `/import` (`csvImport.description`). «Los otros gastos»: el nombre de la sección en minúsculas, igual que `expenses.title` («otros gastos» / «other expenses»). Los cuatro textos exactos están en design › Textos.

## R1
CUANDO el usuario abre Ajustes en español, el sistema DEBE mostrar en la tarjeta la descripción «Añade a un vehículo los repostajes, mantenimientos, otros gastos y lecturas de kilometraje que exportaste en CSV desde Fuelio, Drivvo, LubeLogger u otra app.».

## R2
CUANDO el usuario abre la pantalla del import CSV en español, el sistema DEBE mostrar en la cabecera la descripción «Trae los repostajes, mantenimientos, otros gastos y lecturas de kilometraje de un vehículo desde Fuelio, Drivvo, LubeLogger o cualquier CSV. Antes de guardar nada verás qué se va a importar.».

## R3
El sistema DEBE definir `csvImport.settingsCard.description` y `csvImport.description`, en `es` y en `en`, con un texto que contenga `expenses.title` del mismo idioma en minúsculas.

## R4
El sistema DEBE pasar `pnpm harness --full` en verde, con los tests de la página de Ajustes (`settings-page.test.tsx`, `local-mode.test.tsx`) y del import (`csv-import-wizard.test.tsx`) incluidos.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| Los textos de la tarjeta de Ajustes y de la pantalla del import CSV mencionan los otros gastos, en español y en inglés | R1, R2, R3 |
| Los tests de la página de ajustes y del import siguen en verde (actualizados si comprueban el texto) | R1, R2, R4 |
| pnpm harness --full pasa en verde | R4 |
