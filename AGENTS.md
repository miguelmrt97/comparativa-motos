# AGENTS.md — comparativa-motos

## Resumen del proyecto
Aplicación web estática (HTML + CSS + Vanilla JS, sin bundler ni dependencias) para comparar la postura de conducción y ergonomía de motocicletas aptas para el carnet A2 con fotos laterales oficiales recortadas y simulación biomecánica SVG.

## Estructura
- `index.html`: Shell adaptativo con 4 vistas (`Postura`, `Cara a cara`, `Tu uso`, `Tabla`).
- `styles.css`: Sistema de diseño con `color-scheme: light dark`, `light-dark()`, `@container` queries y adaptación dual-screen (bottom dock `< 700px` → left navigation rail `>= 700px`).
- `data.js`: Catálogo `window.BIKES` con especificaciones, puntuaciones de uso, imagen lateral recortada (`assets/bikes/*-cut.png`) y puntos de anclaje ergonómicos (`seatX/Y`, `pegX/Y`, `barX/Y`, `screenTopX/Y`).
- `app.js`: Motor de cinemática inversa (IK de 2 segmentos), renderizado SVG, comparador superpuesto, ranking ponderado y tabla ordenable.
- `assets/bikes/`: Fotos laterales oficiales recortadas en PNG transparente (todas orientadas hacia la derecha `→`).

## Cómo añadir una nueva moto
1. Guardar la foto lateral oficial (perfil 90° mirando a la derecha, fondo transparente, recortada al contorno) en `assets/bikes/<id>-cut.png`.
2. Añadir el objeto correspondiente en `window.BIKES` dentro de `data.js` con sus dimensiones (`imgW`, `imgH`), datos técnicos/ergonómicos y anclajes `geo` calibrados sobre el `viewBox="0 0 620 350"` (moto colocada en `x=122`, `width=376`, apoyada en suelo `y=324`).
3. Actualizar los contadores de candidatas y filtros en `index.html`.

## Reglas de desarrollo
- Mantener la sincronización Git (`git pull --rebase` antes de modificar; `git add && git commit && git push` al terminar).
- Respetar el diseño responsivo dual-screen (dock inferior en móvil `< 700px` → rail lateral izquierdo en panorámico/escritorio `>= 700px`).
- No commitear archivos temporales, `.env` ni imágenes originales sin recortar.
