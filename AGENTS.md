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

## Criterios para verificar datos (`data.js`)

### Revisión de erratas
- Comprobar primero la coherencia interna: los textos (`pros`, `cons`, `summary`, `neckNote`, `usedTips`) no pueden contradecir las cifras. Revisar en especial los superlativos ("la más ligera", "la más barata") frente a todas las motos del catálogo.
- Al cambiar una cifra, buscar dónde se repite en textos, `index.html` y `README.md` (incluidos los contadores).
- Contrastar en este orden: ficha oficial del fabricante en España → Motofichas u otra base técnica → prensa especializada. No fiarse solo del resumen de un buscador.
- Comprobar año y versión: no mezclar datos de generaciones distintas.
- `weight` es el peso en orden de marcha. Muchas fuentes dan peso en seco o sin gasolina; si hay que estimarlo, decirlo.
- `consumption` es consumo real, no el homologado.
- `rpm120` puede calcularse con las relaciones de cambio y el neumático trasero.
- Si las fuentes discrepan y no hay una oficial, no cambiar el dato y avisar.
- Al informar, separar lo comprobado, lo estimado y lo no verificado.

### Precios de segunda mano (`usedPrice`, `usedPriceRange`)
- Usar anuncios actuales en un radio aproximado de 50 km de Azuqueca de Henares (40.5646, -3.2683).
- Contrastar modelo, año y generación de cada anuncio. Descartar accidentadas, para piezas, precios solo financiados y duplicados.
- `usedPrice` es la mediana y `usedPriceRange` el mínimo y máximo de los anuncios válidos. Son precios de anuncio, no de venta.
- Con menos de 3 anuncios locales, ampliar la zona (Madrid y Guadalajara, y después España) e indicarlo. Sin anuncios suficientes, mantener el valor y marcarlo como no verificado.
- Anotar en `usedNote` los años cubiertos, el número de anuncios, la zona y el mes de la consulta.
- Excluir unidades nuevas de stock (< 100 km), reparadas tras caída y usadas en circuito.
- Usar el precio al contado: la tarjeta del anuncio puede mostrar el financiado, así que revisar la descripción.
- Fuente que funcionó (dic 2026): `motos.coches.net/segunda-mano/<marca>/<modelo>/<provincia>/`; los concesionarios publican coordenadas, los particulares solo la provincia (no cuentan para los 50 km). Milanuncios, Segundamano y la API de Wallapop rechazaron el acceso.
- Respetar los portales que rechazan el acceso automatizado; no intentar saltarse el bloqueo.

## Móvil Android (barra del navegador)
- No usar `dvh` ni `@media (max-height: …)` para dimensionar contenido: cambian al ocultarse la barra y provocan saltos. Usar `svh`; `dvh` solo en el rail lateral.
- El dock usa `env(safe-area-max-inset-bottom)` para mantener una altura fija.

## Maniobrabilidad (`wheelbase`, `barType`, `steerLock`, `turnRadius`)
- Toda moto nueva lleva `wheelbase` (mm) y `barType` (`ancho`, `elevado` o `bajo`).
- `steerLock` (grados a cada lado) y `turnRadius` (m) solo con dato publicado; si no, `null`. No estimarlos.
- El índice se calcula en `computeManeuver` (`app.js`) y es orientativo.

## Motos descatalogadas
- Motos descatalogadas: `usedOnly: true`, con `price` igual a `usedPrice` y `depreciation2yPct` igual a `usedDep2yPct`.
- Descatalogada = ya no se vende nueva en España (comprobar la gama del fabricante, no solo el año de una ficha). Revisarlo también en las motos que ya están en el catálogo.
